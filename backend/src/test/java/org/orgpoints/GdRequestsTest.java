package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;

/** Phase 3: Gladiator Dash requests (calls, Blitz, activities) and how activities are counted. */
class GdRequestsTest {
  static TestDatabase database;
  UUID semester;
  MemberAccess.Member president, alex;
  static final Instant OPEN = Instant.parse("2026-11-03T17:00:00Z"), CLOSE = Instant.parse("2026-11-03T19:00:00Z");
  static final String BLITZ_NOTES = "We visited six shops on Northgate and two agreed to sponsor a water station. ".repeat(3);

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officerIn("Ada Admin", "admin"); // position switches only apply once an Admin exists
    president = officerIn("Pres Officer", "president");
    alex = database.member("Alex Member", "member");
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private String code(Runnable r) { return assertThrows(ApiException.class, r::run).code; }

  @Test void theTableRefusesRequestsThatDontMatchTheirKind() {
    var db = database.db();
    String insert = "INSERT INTO gd_requests (id, member_id, semester_id, kind, happened_on, contact_name, event_id, other_name, details) VALUES (?, ?, ?, ?, DATE '2026-11-05', ?, NULL, ?, ?)";
    db.update(insert, UUID.randomUUID(), alex.id(), semester, "CALL", "Jane Doe", null, "Talked for ten minutes about a table.");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update(insert, UUID.randomUUID(), alex.id(), semester, "CALL", null, null, "Talked for ten minutes about a table."), "a call names who");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update(insert, UUID.randomUUID(), alex.id(), semester, "BLITZ", null, "Downtown", "too short"), "Blitz notes are 150+");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update(insert, UUID.randomUUID(), alex.id(), semester, "ACTIVITY", null, null, null), "an activity names an event or a place");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update(insert, UUID.randomUUID(), alex.id(), semester, "PARTY", "x", null, "Talked for ten minutes about a table."));
  }
}
