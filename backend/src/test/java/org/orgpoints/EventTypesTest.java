package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;

/** Phase 2: one type per event, mandatory without points, bulk type, and who may do it. */
class EventTypesTest {
  static TestDatabase database;
  EventService events;
  UUID semester;
  MemberAccess.Member president, service, fundraising, social;
  static final Instant OPEN = Instant.parse("2026-11-20T17:00:00Z"), CLOSE = Instant.parse("2026-11-20T19:00:00Z");

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    events = database.bean(EventService.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officerIn("Ada Admin", "admin"); // position switches only apply once an Admin exists
    president = officerIn("Pres Officer", "president");
    service = officerIn("Sam Service", "service");
    fundraising = officerIn("Fran Funds", "fundraising");
    social = officerIn("Sol Social", "social");
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private UUID event(String category, int points, boolean mandatory) {
    return events.create(president, new EventService.CreateEvent("E " + UUID.randomUUID(), semester, category, points, OPEN, CLOSE, null, mandatory, null)).id();
  }

  private String code(Runnable r) { return assertThrows(ApiException.class, r::run).code; }

  @Test void theDatabaseAcceptsTheNewTypesAndKeepsThemPointless() {
    var db = database.db();
    UUID gd = event("Gladiator Dash", 5, false);
    assertEquals("Gladiator Dash", db.queryForObject("SELECT category FROM events WHERE id = ?", String.class, gd));
    assertEquals(0, db.queryForObject("SELECT points FROM events WHERE id = ?", Integer.class, gd), "the service stores 0 for a pointless type");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update("UPDATE events SET points = 2 WHERE id = ?", gd), "only point types carry points");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update("UPDATE events SET category = 'Social' WHERE id = ?", gd), "unknown types are refused");
    UUID meeting = event(null, 0, true);
    assertEquals("POINTS", db.queryForObject("SELECT kind FROM events WHERE id = ?", String.class, meeting), "a mandatory event has check-in");
  }

  @Test void defaultsNoLongerGiveSocialAllEventsOrFundraisingGladiatorDash() {
    var db = database.db();
    assertEquals(0, db.queryForObject("SELECT count(*) FROM position_permissions WHERE position_key='social' AND permission='events_all'", Integer.class));
    assertEquals(0, db.queryForObject("SELECT count(*) FROM position_permissions WHERE position_key='fundraising' AND permission='gd'", Integer.class));
    assertEquals(1, db.queryForObject("SELECT count(*) FROM position_permissions WHERE position_key='president' AND permission='gd'", Integer.class));
  }

  @Test void aTypelessMeetingTakesCheckInsAndOfficerCorrectionsWithoutPoints() {
    var db = database.db();
    UUID meeting = event(null, 0, true);
    var member = database.member("Alex Member", "member");
    var officers = database.bean(OfficerService.class);
    officers.addAttendance(president, meeting, new OfficerService.Correction(UUID.randomUUID(), member.id(), semester, "Signed the sheet"));
    var row = db.queryForMap("SELECT category, awarded_points FROM attendance WHERE event_id = ?", meeting);
    assertNull(row.get("category"));
    assertEquals(0, row.get("awarded_points"));
    UUID attendance = db.queryForObject("SELECT id FROM attendance WHERE event_id = ?", UUID.class, meeting);
    officers.setRevoked(president, attendance, new OfficerService.StateChange(UUID.randomUUID(), true, "Left early"));
    var progress = database.bean(AttendanceService.class).progress(member.id(), semester);
    assertEquals(Set.of("Service", "Brotherhood", "Leadership"), ((Map<?, ?>) progress.get("categories")).keySet(), "totals still list only the point types");
  }

  @Test void editMakesAMeetingMandatoryWithoutPointsAndTypedEventsCarryTheirRules() {
    var audit = new AuditLog(database.db());
    UUID e = event("Service", 2, false);
    events.edit(president, e, new EventService.EditEvent("Chapter meeting", OPEN, CLOSE, false, null, false, null, null, true, null), audit);
    var row = database.db().queryForMap("SELECT kind, category, points, mandatory FROM events WHERE id = ?", e);
    assertEquals("POINTS", row.get("kind"), "mandatory keeps check-in");
    assertNull(row.get("category"));
    assertEquals(0, row.get("points"));
    assertEquals(true, row.get("mandatory"));

    events.edit(president, e, new EventService.EditEvent("GD tabling", OPEN, CLOSE, false, null, true, "Gladiator Dash", 5, false, null), audit);
    assertEquals(0, database.db().queryForObject("SELECT points FROM events WHERE id = ?", Integer.class, e), "Gladiator Dash never carries points");

    events.edit(president, e, new EventService.EditEvent("Chapter social", OPEN, CLOSE, false, null, false, null, null, false, null), audit);
    assertEquals("CALENDAR", database.db().queryForObject("SELECT kind FROM events WHERE id = ?", String.class, e), "no type and not mandatory: calendar only");
    assertEquals("POINTS_REQUIRED", code(() -> events.edit(president, e, new EventService.EditEvent("x", OPEN, CLOSE, false, null, true, "Service", null, false, null), audit)));
  }

  @Test void bulkTypeUpdatesEveryChosenEventAndCountsThoseWithCheckIns() {
    var audit = new AuditLog(database.db());
    UUID a = event(null, 0, true), b = event("Brotherhood", 1, false);
    var member = database.member("Alex Member", "member");
    database.bean(OfficerService.class).addAttendance(president, b, new OfficerService.Correction(UUID.randomUUID(), member.id(), semester, "Was there"));
    var result = events.bulkType(president, new EventService.BulkType(List.of(a, b, a), "Service", 1), audit);
    assertEquals(2, result.get("updated"), "a repeated id counts once");
    assertEquals(1, result.get("withCheckIns"));
    for (UUID id : List.of(a, b)) {
      assertEquals("Service", database.db().queryForObject("SELECT category FROM events WHERE id = ?", String.class, id));
      assertEquals(1, database.db().queryForObject("SELECT points FROM events WHERE id = ?", Integer.class, id));
    }
    assertEquals(true, database.db().queryForObject("SELECT mandatory FROM events WHERE id = ?", Boolean.class, a), "bulk edit leaves mandatory alone");
    assertEquals("Brotherhood", database.db().queryForObject("SELECT category FROM attendance WHERE event_id = ?", String.class, b), "past check-ins keep what they got");
    assertEquals(2, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'EVENT_TYPE_SET'", Integer.class));
  }

  @Test void chairsOnlyTouchTheirAreaAndGladiatorDashNeedsTheGdSwitch() {
    var audit = new AuditLog(database.db());
    UUID serviceEvent = event("Service", 1, false), meeting = event(null, 0, true);
    events.bulkType(service, new EventService.BulkType(List.of(serviceEvent), "Service", 2), audit);
    assertEquals("POSITION_LIMIT", code(() -> events.bulkType(service, new EventService.BulkType(List.of(serviceEvent), "Leadership", 1), audit)));
    assertEquals("POSITION_LIMIT", code(() -> events.bulkType(service, new EventService.BulkType(List.of(meeting), "Service", 1), audit)), "typeless meetings are President/VP only");
    assertEquals("POSITION_LIMIT", code(() -> events.bulkType(fundraising, new EventService.BulkType(List.of(serviceEvent), "Gladiator Dash", null), audit)));
    assertEquals("POSITION_LIMIT", code(() -> events.bulkType(social, new EventService.BulkType(List.of(serviceEvent), "Service", 1), audit)));
    events.bulkType(president, new EventService.BulkType(List.of(serviceEvent), "Gladiator Dash", null), audit);
    assertEquals("POINTS_REQUIRED", code(() -> events.bulkType(president, new EventService.BulkType(List.of(serviceEvent), "Service", null), audit)));
  }
}
