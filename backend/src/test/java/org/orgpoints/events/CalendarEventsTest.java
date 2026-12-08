package org.orgpoints.events;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.OfficerService;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.PointRequestService;

/** Calendar-only events and the calendar import, against a real PostgreSQL. */
class CalendarEventsTest {
  static TestDatabase database;

  CalendarImport importer;
  EventService events;
  AttendanceService attendance;
  OfficerService officers;
  MemberEvents memberEvents;
  PointRequestService pointRequests;
  Semesters semesters;

  UUID fall;
  MemberAccess.Member officer;
  MemberAccess.Member member;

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
    importer = database.bean(CalendarImport.class);
    events = database.bean(EventService.class);
    attendance = database.bean(AttendanceService.class);
    officers = database.bean(OfficerService.class);
    memberEvents = database.bean(MemberEvents.class);
    pointRequests = database.bean(PointRequestService.class);
    semesters = database.bean(Semesters.class);
    fall = database.semester("Fall 2026", "2026-08-15", "2026-12-11");
    officer = database.member("Olivia Officer", "officer");
    member = database.member("Max Member", "member");
    database.clock().set("2026-11-10T18:00:00Z");
  }

  private static CalendarImport.Item item(String uid, String title, String start, String end) {
    return new CalendarImport.Item(uid, title, Instant.parse(start), Instant.parse(end), false, "Wehner 190");
  }

  private UUID eventId(String uid) {
    return database.db().queryForObject("SELECT id FROM events WHERE external_uid = ?", UUID.class, uid);
  }

  private String code(Runnable action) {
    return assertThrows(ApiException.class, action::run).code;
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> listed(MemberAccess.Member m, UUID semester, String title) {
    var list = (List<Map<String, Object>>) memberEvents.list(m.id(), semester).get("events");
    return list.stream().filter(e -> title.equals(e.get("title"))).findFirst().orElseThrow();
  }

  @Test
  void importAddsCalendarOnlyEventsAndCreatesTheNextSemester() {
    var result = importer.run(officer, "One Army Google Calendar", List.of(
        item("gm-1", "General Meeting", "2026-11-11T02:00:00Z", "2026-11-11T04:00:00Z"),
        new CalendarImport.Item("break", "Thanksgiving Break", Instant.parse("2026-11-25T06:00:00Z"), Instant.parse("2026-11-30T06:00:00Z"), true, null),
        item("ski", "Ski Trip - Angel Fire", "2027-01-10T18:00:00Z", "2027-01-10T19:00:00Z"),
        item("", "No ID is skipped", "2026-11-12T18:00:00Z", "2026-11-12T19:00:00Z")));
    assertEquals(3, result.added());
    assertEquals(List.of("Spring 2027"), result.semestersCreated());

    var spring = database.db().queryForMap("SELECT id, starts_on, academic_year FROM semesters WHERE name = 'Spring 2027'");
    assertNull(spring.get("starts_on")); // officers set the dates
    assertEquals("2026–2027", spring.get("academic_year"));
    assertEquals(spring.get("id"), database.db().queryForObject("SELECT semester_id FROM events WHERE external_uid = 'ski'", UUID.class));

    var row = database.db().queryForMap("SELECT kind, category, points, mandatory, all_day FROM events WHERE external_uid = 'break'");
    assertEquals(Map.of("kind", "CALENDAR", "points", 0, "mandatory", false, "all_day", true), Map.of("kind", row.get("kind"), "points", row.get("points"),
        "mandatory", row.get("mandatory"), "all_day", row.get("all_day")));
    assertNull(row.get("category"));
    assertTrue(database.db().queryForList("SELECT action FROM audit_log", String.class).containsAll(List.of("SEMESTER_CREATED", "CALENDAR_IMPORTED")));
  }

  @Test
  void importingAgainUpdatesInsteadOfDuplicatingAndNeverTouchesPointsEvents() {
    importer.run(officer, null, List.of(item("gm-1", "General Meeting", "2026-11-11T02:00:00Z", "2026-11-11T04:00:00Z"),
        item("semi", "Semi", "2026-12-04T01:00:00Z", "2026-12-04T05:30:00Z")));
    events.makePoints(officer, eventId("semi"), new EventService.MakePoints("Brotherhood", 2, false), database.bean(AuditLog.class));

    var again = importer.run(officer, null, List.of(
        item("gm-1", "General Meeting (moved to Rudder 301)", "2026-11-11T02:30:00Z", "2026-11-11T04:30:00Z"),
        item("semi", "Semi - renamed in Google", "2026-12-04T02:00:00Z", "2026-12-04T05:30:00Z"),
        item("gm-2", "General Meeting", "2026-11-18T02:00:00Z", "2026-11-18T04:00:00Z")));
    assertEquals(1, again.added());
    assertEquals(1, again.updated());
    assertEquals(1, again.keptByOfficers());
    assertEquals(3, database.db().queryForObject("SELECT count(*) FROM events", Integer.class));
    assertEquals("General Meeting (moved to Rudder 301)", database.db().queryForObject("SELECT title FROM events WHERE external_uid = 'gm-1'", String.class));
    assertEquals("Semi", database.db().queryForObject("SELECT title FROM events WHERE external_uid = 'semi'", String.class));

    var third = importer.run(officer, null, List.of(item("gm-2", "General Meeting", "2026-11-18T02:00:00Z", "2026-11-18T04:00:00Z")));
    assertEquals(1, third.unchanged());
  }

  @Test
  void calendarOnlyEventsHaveNoCheckInPointsOrAbsences() {
    importer.run(officer, null, List.of(item("tailgate", "Home - Tennessee Tailgate", "2026-11-09T17:00:00Z", "2026-11-09T23:30:00Z"),
        item("social", "Thomas Park Social", "2026-11-10T17:00:00Z", "2026-11-10T19:30:00Z"),
        item("later", "Theta Mixer", "2026-11-20T02:00:00Z", "2026-11-20T04:00:00Z")));

    // Before, during and after: never attended or missed.
    assertEquals("ENDED", listed(member, fall, "Home - Tennessee Tailgate").get("status"));
    assertEquals("HAPPENING", listed(member, fall, "Thomas Park Social").get("status"));
    assertEquals("UPCOMING", listed(member, fall, "Theta Mixer").get("status"));
    assertEquals(false, listed(member, fall, "Theta Mixer").get("can_request_absence"));
    @SuppressWarnings("unchecked")
    var summary = (Map<String, Object>) memberEvents.list(member.id(), fall).get("summary");
    assertEquals(0, summary.get("mandatoryHeld"));

    UUID social = eventId("social");
    String token = events.share(social).get("token").toString();
    assertEquals("CALENDAR_ONLY", code(() -> attendance.checkIn(member.id(), token)));
    assertEquals("CALENDAR_ONLY", code(() -> officers.addAttendance(officer, social, new OfficerService.Correction(UUID.randomUUID(), member.id(), fall, "was there"))));
    assertEquals("POINT_REQUEST", code(() -> pointRequests.submit(member.id(),
        new PointRequestService.NewRequest(fall, "EVENT", eventId("tailgate"), null, null, null, "I was there", null))));
    assertEquals("CALENDAR_ONLY", code(() -> memberEvents.updateDetails(social, new MemberEvents.Details(true, "Thomas Park"))));
    memberEvents.updateDetails(social, new MemberEvents.Details(false, "Thomas Park")); // the place can still change
  }

  @Test
  void officersCanTurnOneIntoAPointsEvent() {
    importer.run(officer, null, List.of(item("cleanup", "Kyle Field Clean-Up", "2026-11-10T17:30:00Z", "2026-11-10T22:00:00Z")));
    UUID cleanup = eventId("cleanup");
    events.makePoints(officer, cleanup, new EventService.MakePoints("Service", 2, true), database.bean(AuditLog.class));

    var row = database.db().queryForMap("SELECT kind, category, points, mandatory FROM events WHERE id = ?", cleanup);
    assertEquals(Map.of("kind", "POINTS", "category", "Service", "points", 2, "mandatory", true), row);
    String token = events.share(cleanup).get("token").toString();
    assertEquals("ACCEPTED", attendance.checkIn(member.id(), token).status());
    assertEquals("ATTENDED", listed(member, fall, "Kyle Field Clean-Up").get("status"));
    assertEquals("EVENT_MADE_POINTS", database.db().queryForObject("SELECT action FROM audit_log WHERE action = 'EVENT_MADE_POINTS'", String.class));

    assertEquals("ALREADY_POINTS", code(() -> events.makePoints(officer, cleanup, new EventService.MakePoints("Service", 2, true), database.bean(AuditLog.class))));
    semesters.setClosed(officer, fall, true);
    importer.run(officer, null, List.of(item("late", "Late addition", "2026-11-30T17:00:00Z", "2026-11-30T18:00:00Z")));
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM events WHERE external_uid = 'late'", Integer.class)); // closed semester: skipped
  }

  @Test
  void parsesTheImportFileAndTheSemesterRule() {
    var items = CalendarImport.parseTsv(List.of(
        "# uid\tstart\tend\tallDay\ttitle\tlocation",
        "abc_20260826T010000Z\t2026-08-26T01:00:00Z\t2026-08-26T03:00:00Z\tfalse\tGeneral Meeting\tWehner 190",
        "day1\t2026-08-24T05:00:00Z\t2026-08-25T05:00:00Z\ttrue\tFirst Day of Classes\t"));
    assertEquals(2, items.size());
    assertEquals("Wehner 190", items.getFirst().location());
    assertTrue(items.get(1).allDay());
    // Central Time decides the semester: 11 PM on June 30 Central is still spring.
    assertEquals("Spring 2027", CalendarImport.semesterNameFor(Instant.parse("2027-07-01T04:00:00Z")));
    assertEquals("Fall 2027", CalendarImport.semesterNameFor(Instant.parse("2027-07-01T05:00:00Z")));
    assertThrows(IllegalArgumentException.class, () -> CalendarImport.parseTsv(List.of("too\tfew")));
    assertEquals("FORBIDDEN", code(() -> importer.officerByEmail("max.member@example.com")));
    assertEquals(officer.id(), importer.officerByEmail(" Olivia.Officer@Example.com ").id());
    assertNotNull(LocalDate.now());
  }

  @Test
  void membersCalendarFeedShowsAllDayEntriesAsDates() {
    importer.run(officer, "One Army Google Calendar", List.of(
        new CalendarImport.Item("break", "Thanksgiving Break", Instant.parse("2026-11-25T06:00:00Z"), Instant.parse("2026-11-30T06:00:00Z"), true, null),
        item("gm-1", "General Meeting", "2026-11-11T02:00:00Z", "2026-11-11T04:00:00Z")));
    var feeds = database.bean(CalendarFeedService.class);
    String path = feeds.rotate(member.id(), fall).path();
    String ics = feeds.calendar(path.substring("/api/calendar/feeds/".length()).replace(".ics", ""));
    assertTrue(ics.contains("DTSTART;VALUE=DATE:20261125\r\nDTEND;VALUE=DATE:20261130\r\nSUMMARY:Thanksgiving Break"), ics);
    assertTrue(ics.contains("DTSTART:20261111T020000Z\r\nDTEND:20261111T040000Z\r\nSUMMARY:General Meeting"), ics);
  }

  private static EventService.EditEvent edit(String title, String opens, String closes, boolean earns, String category, Integer points, boolean mandatory, String late) {
    return new EventService.EditEvent(title, Instant.parse(opens), Instant.parse(closes), false, "Rudder 301", earns, category, points, mandatory,
        late == null ? null : Instant.parse(late));
  }

  @Test
  void officersEditAnEventInFullAndTheImportLeavesItAlone() {
    var auditLog = database.bean(AuditLog.class);
    importer.run(officer, null, List.of(item("gm-1", "General Meeting", "2026-11-11T02:00:00Z", "2026-11-11T04:00:00Z")));
    UUID gm = eventId("gm-1");

    var saved = events.edit(officer, gm, edit("Chapter Meeting", "2026-11-11T02:30:00Z", "2026-11-11T04:30:00Z", true, "Leadership", 2, true,
        "2026-11-11T02:45:00Z"), auditLog);
    assertEquals(0, saved.get("checkIns"));
    var row = database.db().queryForMap("SELECT title, kind, category, points, mandatory, location, edited_by FROM events WHERE id = ?", gm);
    assertEquals("Chapter Meeting", row.get("title"));
    assertEquals("POINTS", row.get("kind"));
    assertEquals("Leadership", row.get("category"));
    assertEquals(2, row.get("points"));
    assertEquals(true, row.get("mandatory"));
    assertEquals("Rudder 301", row.get("location"));
    assertEquals(officer.id(), row.get("edited_by"));
    String detail = database.db().queryForObject("SELECT detail FROM audit_log WHERE action = 'EVENT_EDITED'", String.class);
    assertTrue(detail.startsWith("Chapter Meeting edited: name was \"General Meeting\"; time; place; now has check-in; Leadership, 2 points; mandatory; late time"), detail);

    // A calendar-only event an officer edited (place only) is also theirs: re-importing changes neither.
    importer.run(officer, null, List.of(item("social", "Social", "2026-11-12T23:00:00Z", "2026-11-13T01:00:00Z")));
    events.edit(officer, eventId("social"), edit("Social", "2026-11-12T23:00:00Z", "2026-11-13T01:00:00Z", false, null, null, false, null), auditLog);
    var again = importer.run(officer, null, List.of(
        item("gm-1", "General Meeting", "2026-11-11T02:00:00Z", "2026-11-11T04:00:00Z"),
        item("social", "Social (Google)", "2026-11-12T22:00:00Z", "2026-11-13T01:00:00Z")));
    assertEquals(2, again.keptByOfficers());
    assertEquals("Social", database.db().queryForObject("SELECT title FROM events WHERE external_uid = 'social'", String.class));
    assertEquals("Rudder 301", database.db().queryForObject("SELECT location FROM events WHERE external_uid = 'social'", String.class));
  }

  @Test
  void editingKeepsRecordedCreditAndRefusesUnsafeChanges() {
    var auditLog = database.bean(AuditLog.class);
    importer.run(officer, null, List.of(item("cleanup", "Clean-Up", "2026-11-10T17:30:00Z", "2026-11-10T22:00:00Z")));
    UUID cleanup = eventId("cleanup");
    events.edit(officer, cleanup, edit("Clean-Up", "2026-11-10T17:30:00Z", "2026-11-10T22:00:00Z", true, "Service", 2, false, null), auditLog);
    String token = events.share(cleanup).get("token").toString();
    assertEquals("ACCEPTED", attendance.checkIn(member.id(), token).status());

    // Points change: the member who already checked in keeps the 2 points they got.
    var saved = events.edit(officer, cleanup, edit("Clean-Up", "2026-11-10T17:30:00Z", "2026-11-10T22:00:00Z", true, "Service", 5, false, null), auditLog);
    assertEquals(1, saved.get("checkIns"));
    assertEquals(2, database.db().queryForObject("SELECT awarded_points FROM attendance WHERE event_id = ?", Integer.class, cleanup));

    assertEquals("HAS_ATTENDANCE", code(() -> events.edit(officer, cleanup,
        edit("Clean-Up", "2026-11-10T17:30:00Z", "2026-11-10T22:00:00Z", false, null, null, false, null), auditLog)));
    assertEquals("INVALID_WINDOW", code(() -> events.edit(officer, cleanup,
        edit("Clean-Up", "2026-11-10T22:00:00Z", "2026-11-10T17:30:00Z", true, "Service", 5, false, null), auditLog)));
    assertEquals("POINTS_REQUIRED", code(() -> events.edit(officer, cleanup,
        edit("Clean-Up", "2026-11-10T17:30:00Z", "2026-11-10T22:00:00Z", true, null, null, false, null), auditLog)));
    assertEquals("INVALID_LATE_TIME", code(() -> events.edit(officer, cleanup,
        edit("Clean-Up", "2026-11-10T17:30:00Z", "2026-11-10T22:00:00Z", true, "Service", 5, false, "2026-11-11T01:00:00Z"), auditLog)));

    semesters.setClosed(officer, fall, true);
    assertEquals("SEMESTER_CLOSED", code(() -> events.edit(officer, cleanup,
        edit("Clean-Up", "2026-11-10T17:30:00Z", "2026-11-10T22:00:00Z", true, "Service", 5, false, null), auditLog)));
  }
}
