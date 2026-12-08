package org.orgpoints.points;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.orgpoints.TestDatabase;
import org.orgpoints.events.EventService;
import org.orgpoints.events.Semesters;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.OfficerService;
import org.orgpoints.platform.ApiException;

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

  private UUID event(String type) {
    return database.bean(EventService.class).create(president,
        new EventService.CreateEvent("E " + UUID.randomUUID(), semester, type, 0, OPEN, CLOSE, null, false, null)).id();
  }

  private void checkIn(UUID event) {
    database.bean(OfficerService.class).addAttendance(president, event,
        new OfficerService.Correction(UUID.randomUUID(), alex.id(), semester, "Checked in"));
  }

  private Map<String, Object> status() { return database.bean(GladiatorDash.class).status(alex.id(), semester); }

  @Test void activitiesCountCheckInsAtGladiatorDashEventsAndTheOldList() {
    var db = database.db();
    UUID tabling = event("Gladiator Dash"), carWash = event("Gladiator Dash"), service = event("Service");
    checkIn(tabling);
    checkIn(carWash);
    checkIn(service);
    UUID legacy = UUID.randomUUID();
    db.update("INSERT INTO gd_activities (id, semester_id, name, created_by) VALUES (?, ?, 'Old list item', ?)", legacy, semester, president.id());
    db.update("INSERT INTO gd_completions (member_id, activity_id, recorded_by) VALUES (?, ?, ?)", alex.id(), legacy, president.id());

    var s = status();
    assertEquals(3L, ((Number) s.get("activitiesDone")).longValue(), "two GD check-ins and one old completion; Service doesn't count");
    var sources = ((List<?>) s.get("activities")).stream().map(a -> ((Map<?, ?>) a).get("source")).toList();
    assertEquals(List.of("EVENT", "EVENT", "LIST"), sources.stream().sorted().toList());
    assertEquals(1, ((List<?>) s.get("legacyActivities")).size());

    UUID attendance = db.queryForObject("SELECT id FROM attendance WHERE event_id = ?", UUID.class, carWash);
    database.bean(OfficerService.class).setRevoked(president, attendance, new OfficerService.StateChange(UUID.randomUUID(), true, "Left early"));
    assertEquals(2L, ((Number) status().get("activitiesDone")).longValue(), "a revoked check-in doesn't count");

    db.update("INSERT INTO gd_status (member_id, semester_id, calls, blitz, updated_by) VALUES (?, ?, 5, TRUE, ?)", alex.id(), semester, president.id());
    checkIn(event("Gladiator Dash"));
    assertEquals(true, status().get("complete"));
    assertEquals(true, database.bean(GladiatorDash.class).completeByMember(semester).get(alex.id()), "the member list agrees");
  }

  private GdRequests requests() { return database.bean(GdRequests.class); }
  private static final GdRequests.Decision APPROVE = new GdRequests.Decision(true, null);

  private GdRequests.NewRequest call(String who) {
    return new GdRequests.NewRequest(semester, "CALL", LocalDate.parse("2026-11-05"), who, "Acme", null, null, "Talked for ten minutes about a table.");
  }

  private GdRequests.NewRequest activity(UUID event, String otherName, String on) {
    return new GdRequests.NewRequest(semester, "ACTIVITY", on == null ? null : LocalDate.parse(on), null, null, event, otherName, null);
  }

  @Test void approvingACallAddsOneAndDenyingNeedsANote() {
    UUID a = requests().submit(alex.id(), call("Jane Doe")), b = requests().submit(alex.id(), call("John Roe"));
    requests().decide(president, a, APPROVE);
    assertEquals(1, status().get("calls"));
    assertEquals("GD_REQUEST", code(() -> requests().decide(president, b, new GdRequests.Decision(false, " "))));
    requests().decide(president, b, new GdRequests.Decision(false, "Please add who you spoke to."));
    assertEquals(1, status().get("calls"));
    assertEquals("GD_REQUEST", code(() -> requests().decide(president, a, APPROVE)), "a request is decided once");
    assertEquals(2, database.db().queryForObject(
        "SELECT count(*) FROM audit_log WHERE action IN ('GD_REQUEST_APPROVED', 'GD_REQUEST_DENIED')", Integer.class));
  }

  @Test void eachKindChecksItsOwnFields() {
    var today = LocalDate.parse("2026-11-10"); // TestDatabase's clock
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(),
        new GdRequests.NewRequest(semester, "CALL", today.plusDays(1), "Jane", null, null, null, "Talked for ten minutes about a table."))), "not in the future");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(),
        new GdRequests.NewRequest(semester, "CALL", today, "Jane", null, null, null, "Short."))), "20 characters at least");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(),
        new GdRequests.NewRequest(semester, "BLITZ", today, null, null, null, "Downtown", "x".repeat(149)))), "150 characters at least");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(),
        new GdRequests.NewRequest(semester, "BLITZ", today, null, null, null, null, BLITZ_NOTES))), "which run");
    UUID tabling = event("Gladiator Dash"), service = event("Service");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(tabling, "Also this", "2026-11-05"))), "one or the other");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(service, null, null))), "only Gladiator Dash events");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(null, "Car wash", null))), "off-calendar needs a date");
  }

  @Test void blitzApprovalMarksItDoneAndStopsNewBlitzRequests() {
    UUID run = event("Sponsorship Blitz");
    UUID r = requests().submit(alex.id(), new GdRequests.NewRequest(semester, "BLITZ", LocalDate.parse("2026-11-03"), null, null, run, null, BLITZ_NOTES));
    var other = new GdRequests.NewRequest(semester, "BLITZ", LocalDate.parse("2026-11-04"), null, null, null, "Downtown shops", BLITZ_NOTES);
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), other)), "one waiting at a time");
    requests().decide(president, r, APPROVE);
    assertEquals(true, status().get("blitz"));
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), other)), "already recorded");
  }

  @Test void activityRequestsCoverMissedCheckInsAndOffCalendarEvents() {
    var db = database.db();
    UUID tabling = event("Gladiator Dash"), cleanup = event("Gladiator Dash");
    checkIn(tabling);
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(tabling, null, null))), "already checked in");
    UUID missed = requests().submit(alex.id(), activity(cleanup, null, null));
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(cleanup, null, null))), "one waiting per event");
    requests().decide(president, missed, APPROVE);
    assertEquals(1, db.queryForObject("SELECT count(*) FROM attendance WHERE member_id = ? AND event_id = ? AND NOT revoked",
        Integer.class, alex.id(), cleanup), "approval records the check-in");
    UUID other = requests().submit(alex.id(), activity(null, "Car wash at Kyle Field", "2026-11-06"));
    requests().decide(president, other, APPROVE);
    assertEquals(3L, ((Number) status().get("activitiesDone")).longValue());
  }

  @Test void approvingAfterTheMemberCheckedInAnywayStillSucceeds() {
    UUID cleanup = event("Gladiator Dash");
    UUID r = requests().submit(alex.id(), activity(cleanup, null, null));
    checkIn(cleanup);
    requests().decide(president, r, APPROVE);
    assertEquals(1L, ((Number) status().get("activitiesDone")).longValue(), "counted once");
  }

  @Test void withdrawTheWaitingLimitAndTheQueue() {
    UUID r = requests().submit(alex.id(), call("Jane Doe"));
    requests().withdraw(alex.id(), r);
    assertEquals("GD_REQUEST", code(() -> requests().withdraw(alex.id(), r)), "only waiting requests");
    for (int i = 0; i < 10; i++) requests().submit(alex.id(), call("Person " + i));
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), call("One more"))), "10 waiting at most");
    assertEquals(11, requests().mine(alex.id(), semester).size(), "the member sees withdrawn ones too");
    assertEquals(10, requests().queue(semester).size(), "withdrawn requests leave the queue");
    assertEquals("Alex Member", requests().queue(semester).getFirst().get("member_name"));
  }

  @Test void pointRequestsSendGladiatorDashEventsToTheGdCard() {
    UUID tabling = event("Gladiator Dash");
    var pr = database.bean(PointRequestService.class);
    var ex = assertThrows(ApiException.class, () -> pr.submit(alex.id(),
        new PointRequestService.NewRequest(semester, "EVENT", tabling, null, null, null, "I was at the table", null)));
    assertEquals("POINT_REQUEST", ex.code);
    assertTrue(ex.getMessage().contains("Gladiator Dash card"));
  }

  @Test void closingThePreviousSemesterNoLongerNeedsTheActivityCopy() {
    database.bean(Semesters.class).rollover(president, new Semesters.Rollover("Spring 2027", "2026–2027",
        LocalDate.parse("2027-01-19"), LocalDate.parse("2027-05-10"), null, true, semester));
    assertEquals(true, database.db().queryForObject("SELECT closed_at IS NOT NULL FROM semesters WHERE id = ?", Boolean.class, semester));
  }
}
