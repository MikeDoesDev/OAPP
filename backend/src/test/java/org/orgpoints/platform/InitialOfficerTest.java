package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.orgpoints.TestDatabase;

/** INITIAL_OFFICER_EMAIL adds the first officer to an empty roster, and never does anything once an officer exists. */
class InitialOfficerTest {
  static TestDatabase database;

  @BeforeAll
  static void start() throws Exception {
    database = TestDatabase.start();
  }

  @AfterAll
  static void stop() throws Exception {
    database.close();
  }

  @BeforeEach
  void seed() {
    database.reset();
  }

  private void startWith(String email) {
    new InitialOfficer(database.db(), database.bean(AuditLog.class), email).run(null);
  }

  private int count(String sql) {
    return database.db().queryForObject(sql, Integer.class);
  }

  @Test
  void anEmptyDatabaseGetsItsFirstOfficerOnceAndTheSessionTablesExist() {
    startWith("  Lead.Officer@Example.com ");
    var row = database.db().queryForMap("SELECT email, display_name, role, active FROM members");
    assertEquals("lead.officer@example.com", row.get("email"));
    assertEquals("lead.officer", row.get("display_name"));
    assertEquals("officer", row.get("role"));
    assertEquals(true, row.get("active"));
    assertEquals(1, count("SELECT count(*) FROM audit_log WHERE action = 'INITIAL_OFFICER'"));

    startWith("lead.officer@example.com"); // every later start: nothing happens
    startWith("someone.else@example.com"); // and a changed setting can't add a second officer
    assertEquals(1, count("SELECT count(*) FROM members"));
    assertEquals(1, count("SELECT count(*) FROM audit_log WHERE action = 'INITIAL_OFFICER'"));

    // V28: sign-ins are stored in Postgres.
    assertEquals(0, count("SELECT count(*) FROM spring_session"));
    assertEquals(0, count("SELECT count(*) FROM spring_session_attributes"));
  }

  @Test
  void anExistingRosterIsNeverChanged() {
    database.member("Andrew Admin", "officer");
    var member = database.member("Max Member", "member");
    String email = database.db().queryForObject("SELECT email FROM members WHERE id = ?", String.class, member.id());
    startWith(email);
    assertEquals("member", database.db().queryForObject("SELECT role FROM members WHERE id = ?", String.class, member.id()));
    assertEquals(0, count("SELECT count(*) FROM audit_log WHERE action = 'INITIAL_OFFICER'"));
  }

  @Test
  void aMemberAlreadyOnTheRosterBecomesTheFirstOfficerWhenThereIsNoOfficer() {
    var member = database.member("Max Member", "member");
    String email = database.db().queryForObject("SELECT email FROM members WHERE id = ?", String.class, member.id());
    startWith(email.toUpperCase());
    assertEquals("officer", database.db().queryForObject("SELECT role FROM members WHERE id = ?", String.class, member.id()));
    assertEquals(1, count("SELECT count(*) FROM members"));
  }

  @Test
  void blankOrInvalidSettingsDoNothing() {
    startWith("");
    startWith(null);
    startWith("not an email");
    assertEquals(0, count("SELECT count(*) FROM members"));
  }
}
