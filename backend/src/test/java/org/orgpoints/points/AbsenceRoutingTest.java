package org.orgpoints.points;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.events.EventService;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiException;

/** Phase 3, decision 16: excused absences are decided by the event's area, plus President and VP. */
class AbsenceRoutingTest {
  static TestDatabase database;
  UUID semester;
  MemberAccess.Member president, service, social, alex;
  static final Instant OPEN = Instant.parse("2026-11-20T17:00:00Z"), CLOSE = Instant.parse("2026-11-20T19:00:00Z");

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officerIn("Ada Admin", "admin");
    president = officerIn("Pres Officer", "president");
    service = officerIn("Sam Service", "service");
    social = officerIn("Sol Social", "social");
    alex = database.member("Alex Member", "member");
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private UUID absenceFor(String type) {
    UUID event = database.bean(EventService.class).create(president,
        new EventService.CreateEvent("E " + UUID.randomUUID(), semester, type, type == null || type.contains(" ") ? 0 : 1, OPEN, CLOSE, null, true, null)).id();
    return database.bean(AbsenceService.class).submit(alex.id(), new AbsenceService.NewRequest(event, "Exam that night"));
  }

  private String code(Runnable r) { return assertThrows(ApiException.class, r::run).code; }

  @Test void eachAbsenceGoesToItsArea() {
    var db = database.db();
    UUID serviceAbsence = absenceFor("Service"), meeting = absenceFor(null), dash = absenceFor("Gladiator Dash"), brotherhood = absenceFor("Brotherhood");
    Positions.requireAbsence(db, service, serviceAbsence);
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireAbsence(db, service, meeting)), "no type: President and VP");
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireAbsence(db, service, brotherhood)));
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireAbsence(db, service, dash)));
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireAbsence(db, social, serviceAbsence)), "Social decides nothing");
    for (UUID a : new UUID[] {serviceAbsence, meeting, dash, brotherhood}) Positions.requireAbsence(db, president, a);
  }

  @Test void theQueueSaysWhichAreaEachAbsenceBelongsTo() {
    absenceFor("Service");
    assertEquals("Service", database.bean(AbsenceService.class).queue(semester).getFirst().get("category"));
  }
}
