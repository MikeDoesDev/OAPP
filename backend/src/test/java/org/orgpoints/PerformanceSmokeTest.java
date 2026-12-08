package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;

import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.orgpoints.events.EventService;
import org.orgpoints.events.MemberEvents;
import org.orgpoints.events.PasswordGate;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.members.ProfileService;
import org.orgpoints.officer.OfficerService;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.platform.PhotoProcessor;
import org.orgpoints.points.AbsenceService;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.PointRequestService;

/**
 * Launch-scale smoke test: a full semester for ~110 members, then the busiest read paths and an event-start
 * check-in burst. Budgets are generous (the real host is slower than a dev laptop); the point is to catch
 * accidental full scans or per-row queries before launch, and to print timings for the readiness report.
 */
class PerformanceSmokeTest {
  static EmbeddedPostgres postgres;
  static AnnotationConfigApplicationContext context;
  static final int MEMBERS = 110, EVENTS = 60;
  static final Instant NOW = Instant.parse("2026-11-10T18:00:00Z");

  @Configuration
  @EnableTransactionManagement
  static class Config {
    @Bean DataSourceTransactionManager transactionManager(DataSource s) { return new DataSourceTransactionManager(s); }
    @Bean JdbcTemplate db(DataSource s) { return new JdbcTemplate(s); }
    @Bean Clock clock() { return Clock.fixed(NOW, ZoneOffset.UTC); }
    @Bean PasswordGate passwords(JdbcTemplate db, Clock c) { return new PasswordGate(db, c); }
    @Bean AttendanceService attendance(JdbcTemplate db, Clock c, PasswordGate p) { return new AttendanceService(db, c, p); }
    @Bean OfficerService officers(JdbcTemplate db, AttendanceService a) { return new OfficerService(db, a); }
    @Bean Settings settings(JdbcTemplate db) { return new Settings(db, new AuditLog(db)); }
    @Bean MemberEvents memberEvents(JdbcTemplate db, Clock c, Settings s) { return new MemberEvents(db, c, s); }
    @Bean ProfileService profiles(JdbcTemplate db) { return new ProfileService(db, new PhotoProcessor()); }
    @Bean AbsenceService absences(JdbcTemplate db, Clock c) { return new AbsenceService(db, c); }
    @Bean PointRequestService pointRequests(JdbcTemplate db, Clock c, OfficerService o, AttendanceService a) { return new PointRequestService(db, c, o, a, new PhotoProcessor()); }
    @Bean EventService events(JdbcTemplate db) { return new EventService(db); }
  }

  static JdbcTemplate db;
  static UUID semester, officerId;
  static List<UUID> members = new ArrayList<>();
  static EventService.Created openEvent;

  @BeforeAll
  static void seed() throws Exception {
    var working = java.nio.file.Path.of("target", "embedded-pg").toAbsolutePath();
    java.nio.file.Files.createDirectories(working);
    postgres = EmbeddedPostgres.builder().setOverrideWorkingDirectory(working.toFile())
        .setDataDirectory(working.resolve("data-" + UUID.randomUUID())).setPort(0).start();
    // Pooled like production (Spring Boot uses HikariCP); an unpooled source would measure connection setup, not queries.
    var pool = new com.zaxxer.hikari.HikariDataSource();
    pool.setJdbcUrl(postgres.getJdbcUrl("postgres", "postgres"));
    pool.setUsername("postgres");
    pool.setMaximumPoolSize(10);
    DataSource source = pool;
    Flyway.configure().dataSource(source).load().migrate();
    context = new AnnotationConfigApplicationContext();
    context.registerBean(DataSource.class, () -> source);
    context.register(Config.class);
    context.refresh();
    db = context.getBean(JdbcTemplate.class);

    semester = UUID.randomUUID();
    db.update("INSERT INTO semesters(id, name, starts_on, ends_on) VALUES (?, 'Fall 2026', ?, ?)", semester, LocalDate.of(2026, 8, 24), LocalDate.of(2026, 12, 13));
    officerId = UUID.randomUUID();
    db.update("INSERT INTO members(id, email, display_name, role) VALUES (?, 'officer@example.com', 'Officer', 'officer')", officerId);
    var random = new Random(42);
    for (int i = 0; i < MEMBERS; i++) {
      UUID m = UUID.randomUUID();
      members.add(m);
      db.update("INSERT INTO members(id, email, display_name) VALUES (?, ?, ?)", m, "m" + i + "@example.com", "Member " + i);
      db.update("INSERT INTO member_profiles(member_id, major, cc_year, grad_month, grad_year) VALUES (?, 'Engineering', ?, 5, 2028)", m, 22 + random.nextInt(6));
    }
    var officer = new MemberAccess.Member(officerId, "Officer", "officer");
    var events = context.getBean(EventService.class);
    String[] categories = {"Service", "Brotherhood", "Leadership"};
    Instant start = Instant.parse("2026-08-25T23:00:00Z");
    var attendanceRows = new ArrayList<Object[]>();
    for (int e = 0; e < EVENTS - 1; e++) {
      Instant opens = start.plus(Duration.ofHours(30L * e));
      var created = events.create(officer, new EventService.CreateEvent("Event " + e, semester, categories[e % 3], 1 + e % 3,
          opens, opens.plus(Duration.ofHours(2)), null, e % 3 == 0, "MSC"));
      int points = 1 + e % 3;
      for (UUID m : members) {
        if (random.nextDouble() < 0.7) {
          attendanceRows.add(new Object[]{UUID.randomUUID(), m, created.id(), semester, categories[e % 3], points});
        }
      }
    }
    db.batchUpdate("INSERT INTO attendance(id, member_id, event_id, semester_id, category, awarded_points) VALUES (?, ?, ?, ?, ?, ?)", attendanceRows);
    openEvent = events.create(officer, new EventService.CreateEvent("Tonight", semester, "Service", 2,
        NOW.minus(Duration.ofMinutes(30)), NOW.plus(Duration.ofMinutes(90)), null, true, "Kyle Field"));
    for (int i = 0; i < 40; i++) {
      db.update("INSERT INTO absence_requests(id, member_id, event_id, reason) SELECT ?, ?, id, 'Exam' FROM events WHERE semester_id = ? AND mandatory LIMIT 1 OFFSET ?",
          UUID.randomUUID(), members.get(i), semester, i % 10);
      db.update("INSERT INTO point_requests(id, member_id, semester_id, kind, category, points, activity_date, description) VALUES (?, ?, ?, 'OTHER', 'Service', 2, ?, 'Food bank')",
          UUID.randomUUID(), members.get(i), semester, LocalDate.of(2026, 11, 1));
    }
    db.execute("ANALYZE");
    System.out.printf("Seeded %d members, %d events, %d attendance rows%n", MEMBERS + 1, EVENTS,
        db.queryForObject("SELECT count(*) FROM attendance", Integer.class));
  }

  @AfterAll
  static void stop() throws Exception {
    if (context != null) context.close();
    if (postgres != null) postgres.close();
  }

  static long p95Millis(Runnable action) {
    for (int i = 0; i < 3; i++) action.run(); // warm up
    long[] times = new long[25];
    for (int i = 0; i < times.length; i++) {
      long t = System.nanoTime();
      action.run();
      times[i] = (System.nanoTime() - t) / 1_000_000;
    }
    Arrays.sort(times);
    return times[(int) Math.ceil(times.length * 0.95) - 1];
  }

  @Test
  void busiestReadPathsStayFast() {
    UUID member = members.get(7);
    var results = new LinkedHashMap<String, Long>();
    results.put("member progress", p95Millis(() -> context.getBean(AttendanceService.class).progress(member, semester)));
    results.put("member events page", p95Millis(() -> context.getBean(MemberEvents.class).list(member, semester)));
    results.put("member attendance history", p95Millis(() -> context.getBean(AttendanceService.class).history(member, semester)));
    results.put("officer member list (110 + pace)", p95Millis(() -> context.getBean(OfficerService.class).members(semester)));
    results.put("officer event list", p95Millis(() -> context.getBean(OfficerService.class).events(semester)));
    results.put("officer event attendance", p95Millis(() -> context.getBean(OfficerService.class).event(openEvent.id())));
    results.put("member directory", p95Millis(() -> context.getBean(ProfileService.class).directory()));
    results.put("absence queue", p95Millis(() -> context.getBean(AbsenceService.class).queue(semester)));
    results.put("point request queue", p95Millis(() -> context.getBean(PointRequestService.class).queue(semester)));
    results.forEach((k, v) -> System.out.printf("PERF p95 %-36s %4d ms%n", k, v));
    results.forEach((k, v) -> assertTrue(v < 250, k + " took " + v + " ms at p95"));
  }

  @Test
  void eventStartCheckInBurstCreditsEveryoneOnce() throws Exception {
    var attendance = context.getBean(AttendanceService.class);
    var pool = Executors.newFixedThreadPool(16);
    var start = new CountDownLatch(1);
    var futures = new ArrayList<Future<?>>();
    long t = System.nanoTime();
    for (UUID m : members) {
      futures.add(pool.submit(() -> { start.await(); attendance.checkIn(m, openEvent.token(), null); attendance.checkIn(m, openEvent.token(), null); return null; }));
    }
    start.countDown();
    for (var f : futures) f.get(60, TimeUnit.SECONDS);
    long ms = (System.nanoTime() - t) / 1_000_000;
    pool.shutdown();
    System.out.printf("PERF burst: %d members x 2 check-ins in %d ms (%.1f ms each)%n", members.size(), ms, ms / (members.size() * 2.0));
    assertEquals(MEMBERS, db.queryForObject("SELECT count(*) FROM attendance WHERE event_id = ?", Integer.class, openEvent.id()), "each member credited exactly once");
    assertTrue(ms < 20_000, "burst took " + ms + " ms");
  }

  @Test
  void passwordProtectedBurstDoesNotStarveConnections() throws Exception {
    var officer = new MemberAccess.Member(officerId, "Officer", "officer");
    var protectedEvent = context.getBean(EventService.class).create(officer, new EventService.CreateEvent("Protected", semester, "Leadership", 1,
        NOW.minus(Duration.ofMinutes(10)), NOW.plus(Duration.ofMinutes(50)), "gigem", true, null));
    var attendance = context.getBean(AttendanceService.class);
    var pool = Executors.newFixedThreadPool(16);
    var start = new CountDownLatch(1);
    var futures = new ArrayList<Future<String>>();
    long t = System.nanoTime();
    for (int i = 0; i < members.size(); i++) {
      UUID m = members.get(i);
      boolean wrongFirst = i % 3 == 0;
      futures.add(pool.submit(() -> {
        start.await();
        if (wrongFirst) {
          try { attendance.checkIn(m, protectedEvent.token(), "nope"); } catch (ApiException e) { if (!e.code.equals("INCORRECT_PASSWORD")) throw e; }
        }
        return attendance.checkIn(m, protectedEvent.token(), "gigem").status();
      }));
    }
    start.countDown();
    for (var f : futures) assertEquals("ACCEPTED", f.get(60, TimeUnit.SECONDS));
    long ms = (System.nanoTime() - t) / 1_000_000;
    pool.shutdown();
    System.out.printf("PERF password burst: %d members (1/3 mistype first) in %d ms%n", members.size(), ms);
    assertEquals(MEMBERS, db.queryForObject("SELECT count(*) FROM attendance WHERE event_id = ?", Integer.class, protectedEvent.id()));
    assertEquals(0, db.queryForObject("SELECT count(*) FROM password_attempts WHERE event_id = ? AND failures > 0", Integer.class, protectedEvent.id()),
        "a correct password resets the failure count");
  }
}
