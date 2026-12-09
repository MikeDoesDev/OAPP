package org.orgpoints.group;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import javax.sql.DataSource;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

/** Challenge formats, entry logs, removal history, standings and Leadership Officer appointments. */
class LeadershipChallengeTest {
  static EmbeddedPostgres postgres;
  static AnnotationConfigApplicationContext context;

  // Fixed "now": 2026-11-10 12:00 in America/Chicago.
  static final LocalDate TODAY = LocalDate.of(2026, 11, 10);

  @Configuration
  @EnableTransactionManagement
  static class Config {
    @Bean DataSourceTransactionManager transactionManager(DataSource source) { return new DataSourceTransactionManager(source); }
    @Bean JdbcTemplate db(DataSource source) { return new JdbcTemplate(source); }
    @Bean Clock clock() { return Clock.fixed(Instant.parse("2026-11-10T18:00:00Z"), ZoneOffset.UTC); }
    @Bean ChallengeService challenges(JdbcTemplate db, Clock clock) { return new ChallengeService(db, clock, new PhotoProcessor()); }
    @Bean LeadershipOfficers officers(JdbcTemplate db) { return new LeadershipOfficers(db); }
  }

  JdbcTemplate db;
  ChallengeService challenges;
  LeadershipOfficers officers;
  UUID semester, officer, leader, alex, blake, casey, groupA, groupB;

  @BeforeAll
  static void start() throws Exception {
    var working = java.nio.file.Path.of("target", "embedded-pg").toAbsolutePath();
    java.nio.file.Files.createDirectories(working);
    postgres = EmbeddedPostgres.builder().setOverrideWorkingDirectory(working.toFile())
        .setDataDirectory(working.resolve("data-" + UUID.randomUUID())).setPort(0).start();
    DataSource source = postgres.getPostgresDatabase();
    Flyway.configure().dataSource(source).load().migrate();
    context = new AnnotationConfigApplicationContext();
    context.registerBean(DataSource.class, () -> source);
    context.register(Config.class);
    context.refresh();
  }

  @AfterAll
  static void stop() throws Exception {
    if (context != null) context.close();
    if (postgres != null) postgres.close();
  }

  @BeforeEach
  void seed() {
    db = context.getBean(JdbcTemplate.class);
    challenges = context.getBean(ChallengeService.class);
    officers = context.getBean(LeadershipOfficers.class);
    db.execute("TRUNCATE members, semesters CASCADE");
    semester = UUID.randomUUID();
    db.update("INSERT INTO semesters(id, name) VALUES (?, ?)", semester, "Fall 2026");
    officer = member("officer@example.com", "Officer", "officer");
    leader = member("leader@example.com", "Leader", "member");
    alex = member("alex@example.com", "Alex", "member");
    blake = member("blake@example.com", "Blake", "member");
    casey = member("casey@example.com", "Casey", "member");
    groupA = UUID.randomUUID();
    groupB = UUID.randomUUID();
    db.update("INSERT INTO leadership_groups VALUES (?, ?, ?), (?, ?, ?)", groupA, semester, "Group A", groupB, semester, "Group B");
    assign(groupA, alex);
    assign(groupA, blake);
    assign(groupB, casey);
    officers.appoint(officer, semester, leader);
  }

  UUID member(String email, String name, String role) {
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO members(id, email, display_name, role) VALUES (?, ?, ?, ?)", id, email, name, role);
    return id;
  }

  void assign(UUID group, UUID member) {
    db.update("INSERT INTO group_members VALUES (?, ?, ?)", group, semester, member);
  }

  UUID publish(String format, String unit, String target, LocalDate start, LocalDate end) {
    return publish(format, unit, target, start, end, null);
  }

  UUID publish(String format, String unit, String target, LocalDate start, LocalDate end, String scoring) {
    return challenges.publish(leader, semester,
        new ChallengeService.NewChallenge("Test " + format, "Rules", format, unit, new BigDecimal(target), start, end, scoring));
  }

  UUID publishScored(String format, String unit, String scoring) {
    return publish(format, unit, "5", TODAY.minusDays(3), TODAY.plusDays(3), scoring);
  }

  UUID publishThisWeek(String format, String unit, String target) {
    return publish(format, unit, target, TODAY.minusDays(3), TODAY.plusDays(3));
  }

  ChallengeService.NewLog entry(LocalDate date, String amount) {
    return new ChallengeService.NewLog(date, amount == null ? null : new BigDecimal(amount), null);
  }

  Map<String, Object> standing(UUID challenge, String group) {
    return challenges.standings(alex, challenge).stream().filter(r -> group.equals(r.get("name"))).findFirst().orElseThrow();
  }

  static int status(Runnable action) {
    try {
      action.run();
      return 200;
    } catch (ApiException e) {
      return e.status.value();
    }
  }

  @Test void leadershipHistoryIncludesPublishRemovalAndRestrictsAudit() {
    var history = new LeadershipHistory(db, challenges);
    UUID challenge = publishThisWeek("count", "reps", "10");
    UUID log = challenges.log(alex, challenge, entry(TODAY, "2"));
    challenges.remove(leader, log, "Duplicate entry");
    var actions = history.audit(leader, semester, 0).stream().map(r -> r.get("action")).toList();
    assertTrue(actions.contains("publish"));
    assertTrue(actions.contains("remove_entry"));
    assertEquals(403, status(() -> history.audit(alex, semester, 0)));
    assertEquals(403, status(() -> history.audit(officer, semester, 0)));
    assertTrue(history.audit(leader, semester, 50).isEmpty());
  }

  @Test void groupTotalsAreOptInAndNeverIncludeAnotherGroup() {
    var history = new LeadershipHistory(db, challenges);
    assertEquals(false, history.progress(alex, semester).get("visible"));
    db.update("INSERT INTO settings(key,value) VALUES (?, 'true') ON CONFLICT(key) DO UPDATE SET value='true'", Settings.GROUP_SEES_ATTENDANCE);
    try {
      var result = history.progress(alex, semester);
      assertEquals(true, result.get("visible"));
      var rows = (List<?>)result.get("members");
      assertEquals(2, rows.size());
      assertFalse(rows.toString().contains("Casey"));
      assertFalse(rows.toString().contains("email"));
      assertEquals(false, history.progress(leader, semester).get("visible"));
      db.update("UPDATE members SET active=false WHERE id=?", blake);
      assertEquals(1, ((List<?>)history.progress(alex, semester).get("members")).size());
    } finally { db.update("DELETE FROM settings WHERE key=?", Settings.GROUP_SEES_ATTENDANCE); }
  }

  @Test void challengeHistoryShowsOnlyEndedChallengesWithStandings() {
    var history = new LeadershipHistory(db, challenges);
    UUID old = publish("count", "reps", "10", TODAY.minusDays(10), TODAY.minusDays(2));
    publishThisWeek("count", "reps", "10");
    var results = history.results(alex, semester);
    assertEquals(1, results.size());
    assertEquals(old, results.getFirst().get("id"));
    assertEquals(2, ((List<?>)results.getFirst().get("standings")).size());
  }

  @Test
  void onlyLeadershipOfficerPublishesAndGroupsMustExist() {
    assertEquals(403, status(() -> challenges.publish(alex, semester,
        new ChallengeService.NewChallenge("x", "y", "count", "acts", BigDecimal.TEN, TODAY, TODAY, null))));
    assertEquals(400, status(() -> publish("juggling", "balls", "5", TODAY, TODAY)));
    assertEquals(400, status(() -> publish("daily", null, "8", TODAY, TODAY.plusDays(6))), "8 days in a 7-day window");
    assertEquals(400, status(() -> publish("rounds", null, "2.5", TODAY, TODAY)), "rounds are whole");

    db.update("DELETE FROM group_members");
    assertEquals(409, status(() -> publishThisWeek("rounds", null, "20")));
  }

  // --- Totals and per member (T28) ---

  static BigDecimal number(Map<String, Object> row, String key) {
    return new BigDecimal(row.get(key).toString());
  }

  @Test
  void newChallengesRankByTotalByDefaultAndCompletionKeepsTheCappedAverage() {
    UUID count = publishScored("count", "lb", null);
    UUID completion = publishScored("completion", null, null);
    assertEquals("TOTAL", db.queryForObject("SELECT scoring FROM leadership_challenges WHERE id = ?", String.class, count));
    assertEquals("CAPPED_AVERAGE", db.queryForObject("SELECT scoring FROM leadership_challenges WHERE id = ?", String.class, completion));
    assertEquals("PER_MEMBER", db.queryForObject("SELECT scoring FROM leadership_challenges WHERE id = ?", String.class,
        publishScored("distance", "miles", "per_member")));
  }

  @Test
  void invalidScoringAndFormatPairsAreRejected() {
    assertEquals(400, status(() -> publishScored("completion", null, "TOTAL")), "a total of done is a head count");
    assertEquals(400, status(() -> publishScored("completion", null, "PER_MEMBER")));
    assertEquals(400, status(() -> publishScored("count", "lb", "CAPPED_AVERAGE")), "new adding-up challenges use totals");
    assertEquals(400, status(() -> publishScored("rounds", null, "FASTEST")));
    publishScored("completion", null, "CAPPED_AVERAGE");
  }

  @Test
  void unitLabelIsOptionalAndShort() {
    UUID bare = publishScored("count", null, null);
    assertEquals("", db.queryForObject("SELECT unit FROM leadership_challenges WHERE id = ?", String.class, bare),
        "without a label the number stands alone");
    UUID pushups = publishScored("count", "  push-ups  ", null);
    assertEquals("push-ups", db.queryForObject("SELECT unit FROM leadership_challenges WHERE id = ?", String.class, pushups));
    assertEquals(400, status(() -> publishScored("count", "pounds lifted", null)), "13 characters");
    publishScored("count", "123456789012", null);
    UUID daily = publishScored("daily", "lb", null);
    assertEquals("days", db.queryForObject("SELECT unit FROM leadership_challenges WHERE id = ?", String.class, daily));
  }

  @Test
  void totalsAddUpEveryEntryAndRankGroups() {
    UUID c = publishScored("count", "lb", "TOTAL");
    challenges.log(alex, c, entry(TODAY, "4000"));
    challenges.log(alex, c, entry(TODAY.minusDays(1), "8000"));
    challenges.log(blake, c, entry(TODAY, "3000"));
    challenges.log(casey, c, entry(TODAY, "9000"));
    UUID removed = challenges.log(casey, c, entry(TODAY, "9000"));
    challenges.remove(casey, removed, null);

    var rows = challenges.standings(alex, c);
    assertEquals(List.of("Group A", "Group B"), rows.stream().map(r -> r.get("name")).toList(), "15,000 beats 9,000");
    var a = rows.getFirst();
    assertEquals(0, new BigDecimal("15000").compareTo(number(a, "total")));
    assertEquals(0, new BigDecimal("7500").compareTo(number(a, "per_member")));
    var b = standing(c, "Group B");
    assertEquals(0, new BigDecimal("9000").compareTo(number(b, "total")), "removed entries don't count");
  }

  @Test
  void perMemberDividesByFrozenParticipantsAndRanksByIt() {
    UUID c = publishScored("count", "lb", "PER_MEMBER");
    UUID late = member("late@example.com", "Late", "member");
    assign(groupB, late); // joined after publication: not a participant, so Group B still has one
    challenges.log(alex, c, entry(TODAY, "10000")); // Blake stays quiet: Group A is 10,000 / 2
    challenges.log(casey, c, entry(TODAY, "6000"));

    var rows = challenges.standings(alex, c);
    assertEquals(List.of("Group B", "Group A"), rows.stream().map(r -> r.get("name")).toList(), "6,000 per member beats 5,000");
    assertEquals(0, new BigDecimal("5000").compareTo(number(standing(c, "Group A"), "per_member")));
    assertEquals(0, new BigDecimal("10000").compareTo(number(standing(c, "Group A"), "total")), "both numbers show");
    assertEquals(1L, ((Number) standing(c, "Group B").get("participants")).longValue());
  }

  @Test
  void distanceTotalsKeepDecimalsAndDailyCountsDistinctDays() {
    UUID miles = publishScored("distance", "miles", "PER_MEMBER");
    challenges.log(alex, miles, entry(TODAY, "3.1"));
    challenges.log(blake, miles, entry(TODAY, "2.25"));
    var a = standing(miles, "Group A");
    assertEquals(0, new BigDecimal("5.35").compareTo(number(a, "total")));
    assertEquals(0, new BigDecimal("2.68").compareTo(number(a, "per_member")), "5.35 / 2, rounded to two places");

    UUID daily = publishScored("daily", null, "TOTAL");
    challenges.log(alex, daily, entry(TODAY, null));
    challenges.log(alex, daily, entry(TODAY.minusDays(1), null));
    challenges.log(blake, daily, entry(TODAY, null));
    assertEquals(0, new BigDecimal("3").compareTo(number(standing(daily, "Group A"), "total")));
  }

  @Test
  void onlyYourOwnGroupIsMarkedAndCarriesYourContribution() {
    UUID c = publishScored("count", "lb", "TOTAL");
    challenges.log(alex, c, entry(TODAY, "12000"));
    challenges.log(blake, c, entry(TODAY, "500"));
    challenges.log(casey, c, entry(TODAY, "700"));

    var rows = challenges.standings(alex, c);
    var mine = rows.stream().filter(r -> Boolean.TRUE.equals(r.get("mine"))).toList();
    assertEquals(1, mine.size());
    assertEquals("Group A", mine.getFirst().get("name"));
    assertEquals(0, new BigDecimal("12000").compareTo(number(mine.getFirst(), "you")));
    assertNull(standing(c, "Group B").get("you"), "no one's contribution shows on another group's bar");
    assertFalse(rows.toString().contains("Blake") || rows.toString().contains("Casey"), "no member list");

    var leaderView = challenges.standings(leader, c);
    assertTrue(leaderView.stream().noneMatch(r -> Boolean.TRUE.equals(r.get("mine")) || r.get("you") != null),
        "a Leadership Officer outside the challenge sees groups only");
  }

  @Test
  void oldChallengesKeepTheCappedAverage() {
    UUID c = publishScored("count", "reps", "TOTAL");
    db.update("UPDATE leadership_challenges SET scoring = DEFAULT WHERE id = ?", c); // as V47 leaves existing rows
    challenges.log(alex, c, entry(TODAY, "10"));   // 100%
    challenges.log(casey, c, entry(TODAY, "9"));   // 90%
    challenges.log(casey, c, entry(TODAY, "9"));   // capped: still 100%
    var rows = challenges.standings(alex, c);
    // Group B 100% beats Group A (Alex 100%, Blake 0%) 50%, though Group A's total is lower anyway.
    assertEquals(List.of("Group B", "Group A"), rows.stream().map(r -> r.get("name")).toList());
    assertEquals(0, new BigDecimal("50.0").compareTo(number(standing(c, "Group A"), "score")));
    assertEquals("CAPPED_AVERAGE", challenges.list(alex, semester).getFirst().get("scoring"));
  }

  @Test
  void onlyParticipantsLogAndOtherSemestersGroupsCannot() {
    UUID c = publishScored("count", "lb", "TOTAL");
    UUID otherSemester = UUID.randomUUID();
    db.update("INSERT INTO semesters(id, name) VALUES (?, ?)", otherSemester, "Spring 2027");
    UUID otherGroup = UUID.randomUUID();
    db.update("INSERT INTO leadership_groups VALUES (?, ?, ?)", otherGroup, otherSemester, "Group C");
    UUID outsider = member("dana@example.com", "Dana", "member");
    db.update("INSERT INTO group_members VALUES (?, ?, ?)", otherGroup, otherSemester, outsider);
    assertEquals(403, status(() -> challenges.log(outsider, c, entry(TODAY, "100"))));
    assertEquals(403, status(() -> challenges.log(leader, c, entry(TODAY, "100"))), "Leadership Officer is not in a group");
    assertEquals(0, BigDecimal.ZERO.compareTo(number(standing(c, "Group A"), "total")));
  }

  @Test
  void resultsHistoryCarriesTheScoringAndUnit() {
    var history = new LeadershipHistory(db, challenges);
    UUID old = publish("count", "lb", "10", TODAY.minusDays(10), TODAY.minusDays(2), "PER_MEMBER");
    var result = history.results(alex, semester).getFirst();
    assertEquals(old, result.get("id"));
    assertEquals("PER_MEMBER", result.get("scoring"));
    assertEquals("lb", result.get("unit"));
    assertEquals("count", result.get("format"));
  }

  @Test
  void completionForcesTargetOneAndParticipantsAreFrozen() {
    UUID c = publishThisWeek("completion", "ignored", "99");
    assertEquals(0, new BigDecimal("1").compareTo(
        db.queryForObject("SELECT target FROM leadership_challenges WHERE id = ?", BigDecimal.class, c)));
    UUID late = member("late@example.com", "Late", "member");
    assign(groupB, late);
    assertEquals(403, status(() -> challenges.log(late, c, entry(TODAY, null))), "joined after publication");

    challenges.log(alex, c, entry(TODAY, null));
    assertEquals(409, status(() -> challenges.log(alex, c, entry(TODAY, null))), "only one completion");
    assertEquals(0, new BigDecimal("50.0").compareTo((BigDecimal) standing(c, "Group A").get("score")));
  }

  @Test
  void dailyHabitCountsDistinctDaysOnly() {
    UUID c = publishThisWeek("daily", null, "4");
    challenges.log(alex, c, entry(TODAY, null));
    challenges.log(alex, c, entry(TODAY.minusDays(1), null));
    assertEquals(409, status(() -> challenges.log(alex, c, entry(TODAY, null))), "same day twice");
    assertEquals(400, status(() -> challenges.log(alex, c, entry(TODAY.plusDays(1), null))), "future day");
    assertEquals(400, status(() -> challenges.log(alex, c, entry(TODAY.minusDays(4), null))), "before start");

    var mine = challenges.list(alex, semester).getFirst();
    assertEquals(0, new BigDecimal("2").compareTo((BigDecimal) mine.get("my_progress")));
    assertEquals("active", mine.get("status"));
    // Alex 2/4 = 50%, Blake 0% -> group average 25%.
    assertEquals(0, new BigDecimal("25.0").compareTo((BigDecimal) standing(c, "Group A").get("score")));
  }

  @Test
  void roundsAndDistanceAddUpAndCapAtTarget() {
    UUID rounds = publishThisWeek("rounds", null, "20");
    challenges.log(alex, rounds, entry(TODAY, "15"));
    challenges.log(alex, rounds, entry(TODAY, "12"));
    challenges.log(blake, rounds, entry(TODAY, "10"));
    assertEquals(400, status(() -> challenges.log(alex, rounds, entry(TODAY, "1.5"))), "whole rounds only");
    // Alex 27/20 caps at 100%, Blake 50% -> 75%. Group B has no entries -> 0%.
    var a = standing(rounds, "Group A");
    assertEquals(0, new BigDecimal("75.0").compareTo((BigDecimal) a.get("score")));
    assertEquals(1L, ((Number) a.get("completed")).longValue());
    assertEquals(0, BigDecimal.ZERO.compareTo((BigDecimal) standing(rounds, "Group B").get("score")));

    UUID miles = publishThisWeek("distance", "miles", "10.5");
    challenges.log(casey, miles, entry(TODAY, "3.25"));
    challenges.log(casey, miles, entry(TODAY.minusDays(1), "2"));
    assertEquals(400, status(() -> challenges.log(casey, miles, entry(TODAY, "1.234"))));
    assertEquals(0, new BigDecimal("50.0").compareTo((BigDecimal) standing(miles, "Group B").get("score")));
  }

  @Test
  void entriesOnlyWhileChallengeIsOpen() {
    UUID past = publish("count", "acts", "5", TODAY.minusDays(10), TODAY.minusDays(4));
    UUID future = publish("count", "acts", "5", TODAY.plusDays(1), TODAY.plusDays(7));
    assertEquals(409, status(() -> challenges.log(alex, past, entry(TODAY.minusDays(5), "1"))));
    assertEquals(409, status(() -> challenges.log(alex, future, entry(TODAY, "1"))));
    var statuses = challenges.list(alex, semester).stream().map(r -> r.get("status")).toList();
    assertTrue(statuses.containsAll(List.of("past", "upcoming")));
  }

  @Test
  void removalKeepsHistoryAndFollowsPermissions() {
    UUID c = publishThisWeek("count", "acts", "4");
    UUID mine = challenges.log(alex, c, entry(TODAY, "4"));
    UUID other = challenges.log(blake, c, entry(TODAY, "2"));

    assertEquals(403, status(() -> challenges.remove(blake, mine, "not yours")), "teammate cannot remove");
    assertEquals(400, status(() -> challenges.remove(leader, other, " ")), "officer needs a reason");
    challenges.remove(leader, other, "Duplicate of an earlier entry");
    challenges.remove(alex, mine, null);
    assertEquals(409, status(() -> challenges.remove(alex, mine, null)), "already removed");

    assertEquals(0, BigDecimal.ZERO.compareTo((BigDecimal) standing(c, "Group A").get("score")));
    var history = challenges.groupLogs(alex, c);
    assertEquals(2, history.size(), "removed rows stay visible");
    assertTrue(history.stream().allMatch(r -> r.get("voided_at") != null));
    assertTrue(history.stream().anyMatch(r -> "Duplicate of an earlier entry".equals(r.get("void_reason"))));
    assertTrue(history.stream().anyMatch(r -> "Removed by the member".equals(r.get("void_reason"))));
  }

  @Test
  void membersCannotRemoveAfterEndButLeadershipOfficerCan() {
    UUID c = publish("count", "acts", "4", TODAY.minusDays(6), TODAY);
    UUID id = challenges.log(alex, c, entry(TODAY, "1"));
    db.update("UPDATE leadership_challenges SET ends_on = ? WHERE id = ?", TODAY.minusDays(1), c);
    assertEquals(409, status(() -> challenges.remove(alex, id, null)));
    challenges.remove(leader, id, "Logged after the deadline");
  }

  @Test
  void groupFeedIsGroupOnlyAndReviewIsLeadershipOnly() {
    UUID c = publishThisWeek("rounds", null, "20");
    challenges.log(alex, c, entry(TODAY, "5"));
    challenges.log(casey, c, entry(TODAY, "7"));

    var groupA = challenges.groupLogs(blake, c);
    assertEquals(1, groupA.size());
    assertEquals("Alex", groupA.getFirst().get("display_name"));
    assertEquals(403, status(() -> challenges.groupLogs(leader, c)), "leader is not a participant");

    assertEquals(403, status(() -> challenges.review(alex, c)));
    assertEquals(2, challenges.review(leader, c).size());
  }

  @Test
  void appointmentsAreListedRevokedAndAudited() {
    assertFalse(officers.appoint(officer, semester, leader), "already appointed");
    var list = officers.list(semester);
    assertEquals(1, list.size());
    assertEquals("Officer", list.getFirst().get("appointed_by_name"));

    officers.revoke(officer, semester, leader);
    assertEquals(403, status(() -> publishThisWeek("rounds", null, "20")));
    assertEquals(404, status(() -> officers.revoke(officer, semester, leader)));
    assertEquals(List.of("appoint", "revoke"), db.queryForList(
        "SELECT action FROM leadership_audit ORDER BY created_at, action", String.class));

    UUID inactive = member("gone@example.com", "Gone", "member");
    db.update("UPDATE members SET active = false WHERE id = ?", inactive);
    assertEquals(400, status(() -> officers.appoint(officer, semester, inactive)));
  }

  @Test
  void v6MigrationCarriesRunningTotalsForward() throws Exception {
    new JdbcTemplate(postgres.getPostgresDatabase()).execute("CREATE DATABASE migration_check");
    DataSource source = postgres.getDatabase("postgres", "migration_check");
    Flyway.configure().dataSource(source).target("5").load().migrate();
    var old = new JdbcTemplate(source);
    UUID s = UUID.randomUUID(), m = UUID.randomUUID(), g = UUID.randomUUID(), c = UUID.randomUUID();
    old.update("INSERT INTO semesters(id, name) VALUES (?, ?)", s, "Old");
    old.update("INSERT INTO members(id, email, display_name) VALUES (?, ?, ?)", m, "old@example.com", "Old");
    old.update("INSERT INTO leadership_groups VALUES (?, ?, ?)", g, s, "G");
    old.update("INSERT INTO leadership_challenges VALUES (?, ?, ?, ?, ?, ?, ?, ?)", c, s, "Old", "Rules", "rounds", 20,
        LocalDate.of(2026, 11, 2), LocalDate.of(2026, 11, 8));
    old.update("INSERT INTO challenge_participants VALUES (?, ?, ?)", c, g, m);
    old.update("INSERT INTO challenge_entries VALUES (?, ?, ?)", c, m, 13);

    Flyway.configure().dataSource(source).load().migrate();
    assertEquals("count", old.queryForObject("SELECT format FROM leadership_challenges WHERE id = ?", String.class, c));
    var carried = old.queryForMap("SELECT amount, entry_date FROM challenge_logs WHERE challenge_id = ?", c);
    assertEquals(0, new BigDecimal("13").compareTo((BigDecimal) carried.get("amount")));
    LocalDate date = ((java.sql.Date) carried.get("entry_date")).toLocalDate();
    assertFalse(date.isBefore(LocalDate.of(2026, 11, 2)) || date.isAfter(LocalDate.of(2026, 11, 8)));
  }

  @Test
  void v47MigrationKeepsExistingChallengesOnTheCappedAverage() throws Exception {
    new JdbcTemplate(postgres.getPostgresDatabase()).execute("CREATE DATABASE v47_check");
    DataSource source = postgres.getDatabase("postgres", "v47_check");
    Flyway.configure().dataSource(source).target("46").load().migrate();
    var old = new JdbcTemplate(source);
    UUID s = UUID.randomUUID(), c = UUID.randomUUID();
    old.update("INSERT INTO semesters(id, name) VALUES (?, ?)", s, "Old");
    old.update("INSERT INTO leadership_challenges(id, semester_id, title, instructions, unit, target, starts_on, ends_on, format) "
        + "VALUES (?, ?, 'Old', 'Rules', 'kind acts', 5, ?, ?, 'count')", c, s, TODAY, TODAY);

    Flyway.configure().dataSource(source).load().migrate();
    assertEquals("CAPPED_AVERAGE", old.queryForObject("SELECT scoring FROM leadership_challenges WHERE id = ?", String.class, c));
    assertEquals("kind acts", old.queryForObject("SELECT unit FROM leadership_challenges WHERE id = ?", String.class, c));
  }

  // --- Photos on challenge entries ---

  static byte[] image(String format) {
    try {
      var img = new java.awt.image.BufferedImage(40, 30, java.awt.image.BufferedImage.TYPE_INT_RGB);
      img.setRGB(5, 5, 0xff0000);
      var out = new java.io.ByteArrayOutputStream();
      javax.imageio.ImageIO.write(img, format, out);
      return out.toByteArray();
    } catch (java.io.IOException e) {
      throw new RuntimeException(e);
    }
  }

  /** A JPEG with an APP1 "Exif" segment carrying a marker string, standing in for GPS metadata. */
  static byte[] jpegWithMetadata(String marker) {
    byte[] jpeg = image("jpg");
    byte[] payload = ("Exif\0\0" + marker).getBytes(java.nio.charset.StandardCharsets.ISO_8859_1);
    var out = new java.io.ByteArrayOutputStream();
    out.write(jpeg, 0, 2); // SOI
    out.write(0xFF); out.write(0xE1);
    int length = payload.length + 2;
    out.write(length >> 8); out.write(length & 0xFF);
    out.write(payload, 0, payload.length);
    out.write(jpeg, 2, jpeg.length - 2);
    return out.toByteArray();
  }

  static boolean contains(byte[] haystack, String needle) {
    return new String(haystack, java.nio.charset.StandardCharsets.ISO_8859_1).contains(needle);
  }

  @Test
  void entryPhotosAreGroupPrivateAndOwnerControlled() {
    UUID c = publishThisWeek("rounds", null, "20");
    UUID entry = challenges.log(alex, c, entry(TODAY, "5"));
    UUID caseyEntry = challenges.log(casey, c, entry(TODAY, "5"));

    assertEquals(403, status(() -> challenges.attachPhoto(blake, entry, image("png"))), "teammate cannot attach to my entry");
    UUID photo = challenges.attachPhoto(alex, entry, jpegWithMetadata("secret-location"));
    assertEquals(409, status(() -> challenges.attachPhoto(alex, entry, image("png"))), "one photo per entry");

    assertFalse(contains(challenges.photo(blake, photo), "secret-location"), "teammate sees the stripped copy");
    assertNotNull(challenges.photo(alex, photo));
    assertEquals(403, status(() -> challenges.photo(casey, photo)), "other group");
    assertEquals(403, status(() -> challenges.photo(leader, photo)), "Leadership Officer status does not unlock photos");

    assertEquals(photo, challenges.groupLogs(blake, c).stream()
        .filter(r -> entry.equals(r.get("id"))).findFirst().orElseThrow().get("photo_id"));
    assertFalse(challenges.review(leader, c).getFirst().containsKey("photo_id"), "review never lists photos");

    assertEquals(403, status(() -> challenges.deletePhoto(blake, photo)));
    challenges.deletePhoto(alex, photo);
    assertEquals(403, status(() -> challenges.photo(alex, photo)));

    UUID caseyPhoto = challenges.attachPhoto(casey, caseyEntry, image("png"));
    challenges.remove(leader, caseyEntry, "Wrong challenge");
    assertEquals(0, db.queryForObject("SELECT count(*) FROM challenge_log_photos WHERE id = ?", Integer.class, caseyPhoto),
        "removing an entry deletes its photo");
    assertEquals(409, status(() -> challenges.attachPhoto(casey, caseyEntry, image("png"))), "removed entry");
  }

  @Test
  void entryPhotosStopAfterChallengeEndsButCanStillBeDeleted() {
    UUID c = publishThisWeek("count", "acts", "3");
    UUID entry = challenges.log(alex, c, entry(TODAY, "1"));
    UUID photo = challenges.attachPhoto(alex, entry, image("png"));
    UUID second = challenges.log(alex, c, entry(TODAY, "1"));
    db.update("UPDATE leadership_challenges SET ends_on = ? WHERE id = ?", TODAY.minusDays(1), c);
    assertEquals(409, status(() -> challenges.attachPhoto(alex, second, image("png"))));
    challenges.deletePhoto(alex, photo);
  }
}
