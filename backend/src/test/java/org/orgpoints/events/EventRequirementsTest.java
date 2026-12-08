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
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.GladiatorDash;

/** Point requirements on restricted events, against a real PostgreSQL. */
class EventRequirementsTest {
  static TestDatabase database;

  EventRequirements requirements;
  EventService events;
  AttendanceService attendance;
  OfficerService officers;
  GladiatorDash gd;
  MemberEvents memberEvents;
  Semesters semesters;

  UUID semester;
  MemberAccess.Member officer;
  MemberAccess.Member ready;   // meets every category
  MemberAccess.Member close;   // 2 Service short
  EventService.Created semi;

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
    requirements = database.bean(EventRequirements.class);
    events = database.bean(EventService.class);
    attendance = database.bean(AttendanceService.class);
    officers = database.bean(OfficerService.class);
    gd = database.bean(GladiatorDash.class);
    memberEvents = database.bean(MemberEvents.class);
    semesters = database.bean(Semesters.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officer = database.member("Olivia Officer", "officer");
    ready = database.member("Rex Ready", "member");
    close = database.member("Carl Close", "member");
    database.clock().set("2026-11-10T18:00:00Z");

    credit(ready, "Service", 6);
    credit(ready, "Brotherhood", 3);
    credit(ready, "Leadership", 4);
    credit(close, "Service", 4);
    credit(close, "Brotherhood", 3);
    credit(close, "Leadership", 4);

    // Semi Formal on Dec 5, 8 PM Central.
    semi = events.create(officer, new EventService.CreateEvent("Semi Formal", semester, "Brotherhood", 0,
        Instant.parse("2026-12-06T02:00:00Z"), Instant.parse("2026-12-06T05:00:00Z")));
  }

  private void credit(MemberAccess.Member m, String category, int points) {
    officers.adjust(officer, new OfficerService.Adjustment(UUID.randomUUID(), m.id(), semester, category, points, "Earlier in the semester"));
  }

  private EventRequirements.Requirement semiRule(boolean gdRequired, boolean block) {
    return new EventRequirements.Requirement(6, 3, 4, gdRequired, LocalDate.parse("2026-12-01"), block, "Required to buy a Semi ticket");
  }

  private String code(Runnable action) {
    return assertThrows(ApiException.class, action::run).code;
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> standing(MemberAccess.Member m) {
    var mine = requirements.mine(m.id(), semester);
    assertEquals(1, mine.size());
    return (Map<String, Object>) mine.getFirst().get("standing");
  }

  @Test
  void membersSeeExactlyWhatTheyAreShort() {
    requirements.set(officer, semi.id(), semiRule(false, false));

    assertEquals(true, standing(ready).get("qualifies"));
    var carl = standing(close);
    assertEquals(false, carl.get("qualifies"));
    @SuppressWarnings("unchecked")
    var service = ((List<Map<String, Object>>) carl.get("categories")).getFirst();
    assertEquals(Map.of("category", "Service", "required", 6, "earned", 4, "short", 2), service);

    var item = requirements.mine(close.id(), semester).getFirst();
    assertEquals("Semi Formal", item.get("title"));
    assertEquals(LocalDate.parse("2026-12-01"), item.get("deadline"));
    assertEquals(false, item.get("deadlinePassed"));
    assertEquals("Required to buy a Semi ticket", item.get("note"));

    // Two more Service points and Carl qualifies.
    credit(close, "Service", 2);
    assertEquals(true, standing(close).get("qualifies"));

    // The event list marks it restricted for everyone.
    @SuppressWarnings("unchecked")
    var list = (List<Map<String, Object>>) memberEvents.list(close.id(), semester).get("events");
    assertEquals(true, list.getFirst().get("restricted"));
  }

  @Test
  void onlyCreditEarnedByTheDeadlineCounts() {
    requirements.set(officer, semi.id(), semiRule(false, false));

    // A Service event on Nov 20 counts, even when an officer records the attendance after the deadline.
    var beforeDeadline = events.create(officer, new EventService.CreateEvent("Food bank", semester, "Service", 2,
        Instant.parse("2026-11-20T15:00:00Z"), Instant.parse("2026-11-20T18:00:00Z")));
    database.clock().set("2026-12-03T15:00:00Z");
    officers.addAttendance(officer, beforeDeadline.id(), new OfficerService.Correction(UUID.randomUUID(), close.id(), semester, "Phone died"));
    assertEquals(true, standing(close).get("qualifies"));
  }

  @Test
  void creditAfterTheDeadlineDoesNotCountUnlessOfficersMoveTheDeadline() {
    requirements.set(officer, semi.id(), semiRule(false, false));

    // An event on Dec 2 is after the Dec 1 deadline; so is an adjustment made on Dec 3.
    var lateEvent = events.create(officer, new EventService.CreateEvent("Toy drive", semester, "Service", 1,
        Instant.parse("2026-12-02T15:00:00Z"), Instant.parse("2026-12-02T18:00:00Z")));
    database.clock().set("2026-12-02T16:00:00Z");
    attendance.checkIn(close.id(), lateEvent.token());
    database.clock().set("2026-12-03T15:00:00Z");
    credit(close, "Service", 1);
    var carl = standing(close);
    assertEquals(false, carl.get("qualifies"));
    assertEquals(true, requirements.mine(close.id(), semester).getFirst().get("deadlinePassed"));

    // The end of the deadline day still counts: 11:59 PM Central on Dec 1 is before the cutoff.
    assertEquals(Instant.parse("2026-12-02T06:00:00Z"), EventRequirements.cutoff(LocalDate.parse("2026-12-01")));

    // Moving the deadline is the officers' way to count later credit, and it is audited.
    requirements.set(officer, semi.id(), new EventRequirements.Requirement(6, 3, 4, false, LocalDate.parse("2026-12-04"), false, null));
    assertEquals(true, standing(close).get("qualifies"));
    assertEquals(List.of("REQUIREMENT_SET", "REQUIREMENT_CHANGED"),
        database.db().queryForList("SELECT action FROM audit_log WHERE action LIKE 'REQUIREMENT%' ORDER BY created_at", String.class));
  }

  @Test
  void gladiatorDashCanBePartOfTheBar() {
    requirements.set(officer, semi.id(), semiRule(true, false));
    var rex = standing(ready);
    assertEquals(false, rex.get("qualifies"));
    assertEquals(true, rex.get("gdRequired"));
    assertEquals(false, rex.get("gdComplete"));

    database.bean(Settings.class).set(officer, Settings.GD_ACTIVITIES, "0");
    gd.update(officer, ready.id(), semester, new GladiatorDash.Update(5, true, List.of(), "All done"));
    assertEquals(true, standing(ready).get("qualifies"));
  }

  @Test
  void checkInIsBlockedOnlyWhenOfficersChooseIt() {
    var token = semi.token();
    database.clock().set("2026-12-06T03:00:00Z"); // during Semi

    // Default: not blocked. Carl can check in; he only shows as not qualifying on the officers' list.
    requirements.set(officer, semi.id(), semiRule(false, false));
    requirements.requireAllowed(close.id(), token);

    requirements.set(officer, semi.id(), semiRule(false, true));
    requirements.requireAllowed(ready.id(), token);
    var refused = assertThrows(ApiException.class, () -> requirements.requireAllowed(close.id(), token));
    assertEquals("NOT_QUALIFIED", refused.code);
    assertTrue(refused.getMessage().contains("2 more Service"), refused.getMessage());
    assertTrue(refused.getMessage().contains("2026-12-01"), refused.getMessage());

    // Someone who already checked in (say, before the block was turned on) is never refused.
    requirements.set(officer, semi.id(), semiRule(false, false));
    attendance.checkIn(close.id(), token);
    requirements.set(officer, semi.id(), semiRule(false, true));
    requirements.requireAllowed(close.id(), token);

    // Events without a requirement and unknown links are untouched.
    requirements.requireAllowed(close.id(), "no-such-token");
  }

  @Test
  void officersGetTheQualifyingListClosestFirst() {
    requirements.set(officer, semi.id(), semiRule(false, false));
    var list = requirements.qualifying(semi.id());
    assertEquals(1, list.get("qualifyingCount"));
    assertEquals(3, list.get("memberCount"));
    @SuppressWarnings("unchecked")
    var members = (List<Map<String, Object>>) list.get("members");
    assertEquals(List.of("Rex Ready", "Carl Close", "Olivia Officer"), members.stream().map(m -> m.get("display_name")).toList());
    assertEquals(0, members.getFirst().get("totalShort"));
    assertEquals(2, members.get(1).get("totalShort"));
    assertEquals(13, members.get(2).get("totalShort"));

    assertEquals("NO_REQUIREMENT", code(() -> requirements.qualifying(UUID.randomUUID())));
  }

  @Test
  void requirementsAreValidatedRemovableAndRespectClosedSemesters() {
    assertEquals("EMPTY_REQUIREMENT", code(() -> requirements.set(officer, semi.id(),
        new EventRequirements.Requirement(0, 0, 0, false, LocalDate.parse("2026-12-01"), false, null))));
    assertEquals("DEADLINE_AFTER_EVENT", code(() -> requirements.set(officer, semi.id(),
        new EventRequirements.Requirement(6, 0, 0, false, LocalDate.parse("2026-12-07"), false, null))));
    // The deadline may be the day of the event itself (Dec 5 in Central Time, though Dec 6 in UTC).
    requirements.set(officer, semi.id(), new EventRequirements.Requirement(6, 0, 0, false, LocalDate.parse("2026-12-05"), false, null));
    assertEquals("NOT_FOUND", code(() -> requirements.set(officer, UUID.randomUUID(), semiRule(false, false))));

    requirements.remove(officer, semi.id());
    assertNull(requirements.of(semi.id()));
    assertTrue(requirements.mine(close.id(), semester).isEmpty());
    requirements.remove(officer, semi.id()); // removing twice is harmless and writes no second audit entry
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'REQUIREMENT_REMOVED'", Integer.class));

    semesters.setClosed(officer, semester, true);
    assertEquals("SEMESTER_CLOSED", code(() -> requirements.set(officer, semi.id(), semiRule(false, false))));
  }
}
