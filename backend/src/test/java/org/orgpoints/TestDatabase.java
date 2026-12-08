package org.orgpoints;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;
import javax.sql.DataSource;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.PhotoProcessor;

/**
 * A real PostgreSQL (embedded, throwaway) with every migration applied, plus the application's services wired the
 * way production wires them. Shared by the database tests written after the November 2026 overhaul.
 *
 * <p>Usage: {@code static TestDatabase database = TestDatabase.start();} then {@code database.bean(Settings.class)}.
 * Call {@link #reset()} before each test and {@link #close()} after all.
 */
public final class TestDatabase implements AutoCloseable {

  /** A clock tests can move, so "late", "closed" and "upcoming" can be exercised without sleeping. */
  public static final class MovableClock extends Clock {
    private volatile Instant now = Instant.parse("2026-11-10T18:00:00Z");

    public void set(String instant) {
      now = Instant.parse(instant);
    }

    public void set(Instant instant) {
      now = instant;
    }

    @Override
    public Instant instant() {
      return now;
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return Clock.fixed(now, zone);
    }
  }

  @Configuration
  @EnableTransactionManagement
  @org.springframework.context.annotation.ComponentScan(
      basePackageClasses = OrgPointsApplication.class,
      useDefaultFilters = false,
      includeFilters = @org.springframework.context.annotation.ComponentScan.Filter(org.springframework.stereotype.Service.class))
  static class Config {
    @Bean DataSourceTransactionManager transactionManager(DataSource source) { return new DataSourceTransactionManager(source); }
    @Bean JdbcTemplate db(DataSource source) { return new JdbcTemplate(source); }
    @Bean MovableClock clock() { return new MovableClock(); }
    @Bean PhotoProcessor photoProcessor() { return new PhotoProcessor(); }
  }

  private final EmbeddedPostgres postgres;
  private final AnnotationConfigApplicationContext context;

  private TestDatabase(EmbeddedPostgres postgres, AnnotationConfigApplicationContext context) {
    this.postgres = postgres;
    this.context = context;
  }

  public static TestDatabase start() throws Exception {
    Path working = Path.of("target", "embedded-pg").toAbsolutePath();
    Files.createDirectories(working);
    EmbeddedPostgres postgres = EmbeddedPostgres.builder()
        .setOverrideWorkingDirectory(working.toFile())
        .setDataDirectory(working.resolve("data-" + UUID.randomUUID()))
        .setPort(0)
        .start();
    DataSource source = postgres.getPostgresDatabase();
    Flyway.configure().dataSource(source).load().migrate();
    var context = new AnnotationConfigApplicationContext();
    context.registerBean(DataSource.class, () -> source);
    context.register(Config.class);
    context.refresh();
    return new TestDatabase(postgres, context);
  }

  public <T> T bean(Class<T> type) {
    return context.getBean(type);
  }

  org.springframework.context.ApplicationContext services() {
    return context;
  }

  public JdbcTemplate db() {
    return bean(JdbcTemplate.class);
  }

  public MovableClock clock() {
    return bean(MovableClock.class);
  }

  /** Empties every table (except Flyway's own) and puts the clock back. */
  public void reset() {
    // Reference data from migrations: positions (V21) and metros (V34) are never changed; the position switches (V22) are put back to
    // their migrated defaults, since a test may turn some on or off.
    if (defaultSwitches == null) defaultSwitches = db().queryForList("SELECT position_key, permission FROM position_permissions");
    var tables = db().queryForList(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('flyway_schema_history', 'positions', 'metros')", String.class);
    db().execute("TRUNCATE " + String.join(", ", tables) + " CASCADE");
    for (var s : defaultSwitches) db().update("INSERT INTO position_permissions (position_key, permission) VALUES (?, ?)", s.get("position_key"), s.get("permission"));
    clock().set("2026-11-10T18:00:00Z");
  }

  private java.util.List<java.util.Map<String, Object>> defaultSwitches;

  public UUID semester(String name, String startsOn, String endsOn) {
    UUID id = UUID.randomUUID();
    db().update("INSERT INTO semesters (id, name, starts_on, ends_on) VALUES (?, ?, ?::date, ?::date)", id, name, startsOn, endsOn);
    return id;
  }

  public MemberAccess.Member member(String name, String role) {
    UUID id = UUID.randomUUID();
    String email = name.toLowerCase().replace(' ', '.') + "@example.com";
    db().update("INSERT INTO members (id, email, display_name, role) VALUES (?, ?, ?, ?)", id, email, name, role);
    return new MemberAccess.Member(id, name, role);
  }

  @Override
  public void close() throws Exception {
    context.close();
    postgres.close();
  }
}
