package org.orgpoints;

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

/** Settings, Gladiator Dash, eligibility, late check-ins and closed semesters, against a real PostgreSQL. */
class PolicyDatabaseTest {
  static TestDatabase database;

  Settings settings;
  GladiatorDash gd;
  MemberProgress progress;
  Semesters semesters;
  EventService events;
  AttendanceService attendance;
  OfficerService officers;
  MemberEvents memberEvents;
  PointRequestService pointRequests;

  UUID semester;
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
    settings = database.bean(Settings.class);
    gd = database.bean(GladiatorDash.class);
    progress = database.bean(MemberProgress.class);
    semesters = database.bean(Semesters.class);
    events = database.bean(EventService.class);
    attendance = database.bean(AttendanceService.class);
    officers = database.bean(OfficerService.class);
    memberEvents = database.bean(MemberEvents.class);
    pointRequests = database.bean(PointRequestService.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officer = database.member("Olivia Officer", "officer");
    member = database.member("Max Member", "member");
  }

  private String code(Runnable action) {
    return assertThrows(ApiException.class, action::run).code;
  }

  private List<String> auditActions() {
    return database.db().queryForList("SELECT action FROM audit_log ORDER BY created_at", String.class);
  }

  // ---------------------------------------------------------------- settings

  @Test
  void settingsStartAtSafeDefaults() {
    assertEquals("NOT_CONFIGURED", settings.get(Settings.GD_ELIGIBILITY));
    assertEquals("FULL", settings.get(Settings.LATE_CREDIT));
    assertFalse(settings.flag(Settings.GROUP_SEES_ATTENDANCE));
    assertEquals("ANY_OFFICER", settings.get(Settings.REQUEST_REVIEWER));
    assertFalse(settings.flag(Settings.POLL_ANONYMOUS));
    assertEquals(0, settings.number(Settings.PHOTO_RETENTION_DAYS));
    assertEquals(30, settings.number(Settings.SESSION_IDLE_MINUTES));
    assertEquals(5, settings.number(Settings.GD_CALLS));
    assertEquals(3, settings.number(Settings.GD_ACTIVITIES));
    // Every definition is listed for the Settings screen with its default as the current value.
    var all = settings.all();
    assertEquals(Settings.DEFINITIONS.size(), all.size());
    assertTrue(all.stream().allMatch(s -> s.get("value").equals(s.get("defaultValue"))));
  }

  @Test
  void settingsValidateAndAuditEveryChange() {
    settings.set(officer, Settings.LATE_CREDIT, "NONE");
    assertEquals("NONE", settings.get(Settings.LATE_CREDIT));
    settings.set(officer, Settings.LATE_CREDIT, "NONE"); // unchanged: no second audit entry
    settings.set(officer, Settings.GROUP_SEES_ATTENDANCE, "true");
    settings.set(officer, Settings.GD_CALLS, " 7 ");
    assertEquals(7, settings.number(Settings.GD_CALLS));
    assertEquals(List.of("SETTING_CHANGED", "SETTING_CHANGED", "SETTING_CHANGED"), auditActions());
    String detail = database.db().queryForObject("SELECT detail FROM audit_log ORDER BY created_at LIMIT 1", String.class);
    assertEquals("Credit for late check-ins: Full points, labeled Late → No points, labeled Late", detail);

    assertEquals("INVALID_SETTING", code(() -> settings.set(officer, Settings.LATE_CREDIT, "DOUBLE")));
    assertEquals("INVALID_SETTING", code(() -> settings.set(officer, Settings.GD_CALLS, "-1")));
    assertEquals("INVALID_SETTING", code(() -> settings.set(officer, Settings.GD_CALLS, "many")));
    assertEquals("INVALID_SETTING", code(() -> settings.set(officer, Settings.GROUP_SEES_ATTENDANCE, "yes")));
    assertEquals("NOT_FOUND", code(() -> settings.set(officer, "no.such.setting", "1")));

    // A value written by hand that is no longer allowed falls back to the default instead of breaking the app.
    database.db().update("UPDATE settings SET value = 'BOGUS' WHERE key = ?", Settings.LATE_CREDIT);
    assertEquals("FULL", settings.get(Settings.LATE_CREDIT));
  }

  // ---------------------------------------------------------------- Gladiator Dash and eligibility

  @Test
  void gladiatorDashIsOfficerRecordedCountedOncePerActivityAndAudited() {
    UUID blood = gd.addActivity(officer, semester, new GladiatorDash.NewActivity("Blood drive"));
    UUID tailgate = gd.addActivity(officer, semester, new GladiatorDash.NewActivity("Tailgate setup"));
    UUID mentor = gd.addActivity(officer, semester, new GladiatorDash.NewActivity("Mentor a new member"));
    assertEquals("DUPLICATE_ACTIVITY", code(() -> gd.addActivity(officer, semester, new GladiatorDash.NewActivity("  blood DRIVE "))));

    var fresh = gd.status(member.id(), semester);
    assertEquals(0, fresh.get("calls"));
    assertEquals(false, fresh.get("complete"));
    assertEquals(3, ((List<?>) fresh.get("activities")).size());

    var partial = gd.update(officer, member.id(), semester, new GladiatorDash.Update(5, true, List.of(blood, tailgate), "Fall kickoff weekend"));
    assertEquals(2L, partial.get("activitiesDone"));
    assertEquals(false, partial.get("complete")); // two of three activities

    var done = gd.update(officer, member.id(), semester, new GladiatorDash.Update(5, true, List.of(blood, tailgate, mentor, blood), "Mentoring confirmed"));
    assertEquals(3L, done.get("activitiesDone")); // a repeated id counts once
    assertEquals(true, done.get("complete"));
    assertEquals(Boolean.TRUE, gd.completeByMember(semester).get(member.id()));
    assertEquals(Boolean.FALSE, gd.completeByMember(semester).get(officer.id()));

    // Officers can correct a record downward; the change and reason are in the audit log.
    var corrected = gd.update(officer, member.id(), semester, new GladiatorDash.Update(4, true, List.of(blood, tailgate, mentor), "Miscounted calls"));
    assertEquals(false, corrected.get("complete"));
    String last = database.db().queryForObject("SELECT detail FROM audit_log WHERE action = 'GD_UPDATED' ORDER BY created_at DESC LIMIT 1", String.class);
    assertEquals("Gladiator Dash: calls 5 → 4. Reason: Miscounted calls", last);
    // Saving the same record again writes no audit entry.
    int before = auditActions().size();
    gd.update(officer, member.id(), semester, new GladiatorDash.Update(4, true, List.of(blood, tailgate, mentor), "No change"));
    assertEquals(before, auditActions().size());

    // A retired activity keeps existing completions but cannot be newly recorded; other semesters' activities are refused.
    gd.setActivityActive(officer, mentor, false);
    assertEquals(3L, gd.status(member.id(), semester).get("activitiesDone"));
    assertEquals("RETIRED_ACTIVITY", code(() -> gd.update(officer, officer.id(), semester, new GladiatorDash.Update(0, false, List.of(mentor), "x"))));
    UUID spring = database.semester("Spring 2027", "2027-01-19", "2027-05-05");
    UUID other = gd.addActivity(officer, spring, new GladiatorDash.NewActivity("Spring cleanup"));
    assertEquals("INVALID_ACTIVITY", code(() -> gd.update(officer, member.id(), semester, new GladiatorDash.Update(4, true, List.of(other), "x"))));
    // Records are per semester.
    assertEquals(0, gd.status(member.id(), spring).get("calls"));
  }

  @Test
  void requiredCountsComeFromSettings() {
    UUID a = gd.addActivity(officer, semester, new GladiatorDash.NewActivity("Blood drive"));
    gd.update(officer, member.id(), semester, new GladiatorDash.Update(2, true, List.of(a), "Start"));
    assertEquals(false, gd.status(member.id(), semester).get("complete"));
    settings.set(officer, Settings.GD_CALLS, "2");
    settings.set(officer, Settings.GD_ACTIVITIES, "1");
    assertEquals(true, gd.status(member.id(), semester).get("complete"));
    assertEquals(2, gd.status(member.id(), semester).get("callsRequired"));
  }

  @Test
  void eligibilityIsNeverInferredUntilOfficersSetThePolicy() {
    // Complete every category with audited adjustments.
    officers.adjust(officer, new OfficerService.Adjustment(UUID.randomUUID(), member.id(), semester, "Service", 6, "test"));
    officers.adjust(officer, new OfficerService.Adjustment(UUID.randomUUID(), member.id(), semester, "Brotherhood", 3, "test"));
    officers.adjust(officer, new OfficerService.Adjustment(UUID.randomUUID(), member.id(), semester, "Leadership", 4, "test"));

    assertEquals("POLICY_NOT_CONFIGURED", progress.of(member.id(), semester).get("eligibility"));

    settings.set(officer, Settings.GD_ELIGIBILITY, "NOT_REQUIRED");
    assertEquals("ELIGIBLE", progress.of(member.id(), semester).get("eligibility"));

    settings.set(officer, Settings.GD_ELIGIBILITY, "REQUIRED");
    assertEquals("NOT_YET", progress.of(member.id(), semester).get("eligibility"));
    settings.set(officer, Settings.GD_ACTIVITIES, "0");
    gd.update(officer, member.id(), semester, new GladiatorDash.Update(5, true, List.of(), "Calls and blitz done"));
    var standing = progress.of(member.id(), semester);
    assertEquals("ELIGIBLE", standing.get("eligibility"));
    assertEquals(true, ((Map<?, ?>) standing.get("gd")).get("complete"));

    // Someone short on a category is never eligible, whatever the GD policy.
    assertEquals("NOT_YET", progress.of(officer.id(), semester).get("eligibility"));
    assertEquals("NOT_YET", MemberProgress.eligibility("NOT_REQUIRED", false, true));
    assertEquals("POLICY_NOT_CONFIGURED", MemberProgress.eligibility("NOT_CONFIGURED", true, true));
  }

  // ---------------------------------------------------------------- late check-ins

  private EventService.Created eventWithLateCutoff(String title) {
    return events.create(officer, new EventService.CreateEvent(title, semester, "Service", 2,
        Instant.parse("2026-11-10T17:00:00Z"), Instant.parse("2026-11-10T19:00:00Z"), null, true, "MSC", Instant.parse("2026-11-10T17:15:00Z")));
  }

  @Test
  void lateCheckInsGetFullCreditAndALateLabelByDefault() {
    var event = eventWithLateCutoff("Chapter meeting");
    database.clock().set("2026-11-10T17:10:00Z");
    assertEquals("ACCEPTED", attendance.checkIn(officer.id(), event.token()).status());
    database.clock().set("2026-11-10T17:40:00Z");
    assertEquals("ACCEPTED_LATE", attendance.checkIn(member.id(), event.token()).status());
    assertEquals("ALREADY_RECORDED", attendance.checkIn(member.id(), event.token()).status());

    database.clock().set("2026-11-10T20:00:00Z");
    @SuppressWarnings("unchecked")
    var mine = (List<Map<String, Object>>) memberEvents.list(member.id(), semester).get("events");
    assertEquals("LATE", mine.getFirst().get("status"));
    assertEquals(2, mine.getFirst().get("awarded_points"));
    @SuppressWarnings("unchecked")
    var onTime = (List<Map<String, Object>>) memberEvents.list(officer.id(), semester).get("events");
    assertEquals("ATTENDED", onTime.getFirst().get("status"));
    // Late still counts as attending a mandatory event.
    @SuppressWarnings("unchecked")
    var summary = (Map<String, Object>) memberEvents.list(member.id(), semester).get("summary");
    assertEquals(1, summary.get("mandatoryAttended"));
    assertEquals(0, summary.get("unexcused"));
    assertEquals(2, ((PacePolicy.Standing) ((Map<?, ?>) attendance.progress(member.id(), semester).get("categories")).get("Service")).earned());
  }

  @Test
  void lateCreditCanBeTurnedOffAndOfficersCanCorrectTheLabel() {
    settings.set(officer, Settings.LATE_CREDIT, "NONE");
    var event = eventWithLateCutoff("Chapter meeting");
    database.clock().set("2026-11-10T17:40:00Z");
    var result = attendance.checkIn(member.id(), event.token());
    assertEquals("ACCEPTED_LATE", result.status());
    assertEquals(0, database.db().queryForObject("SELECT awarded_points FROM attendance WHERE id = ?", Integer.class, result.attendanceId()));

    // The label can be corrected with a reason; it is audited, idempotent, and never changes points.
    var change = new OfficerService.LateChange(UUID.randomUUID(), false, "Was setting up chairs");
    assertEquals("APPLIED", officers.setLate(officer, result.attendanceId(), change).get("status"));
    assertEquals("ALREADY_APPLIED", officers.setLate(officer, result.attendanceId(), change).get("status"));
    assertEquals(false, database.db().queryForObject("SELECT late FROM attendance WHERE id = ?", Boolean.class, result.attendanceId()));
    assertEquals(0, database.db().queryForObject("SELECT awarded_points FROM attendance WHERE id = ?", Integer.class, result.attendanceId()));
    assertEquals("ATTENDANCE_MARKED_ON_TIME", database.db().queryForObject("SELECT action FROM point_audit WHERE attendance_id = ?", String.class, result.attendanceId()));
    assertEquals("STATE_UNCHANGED", code(() -> officers.setLate(officer, result.attendanceId(), new OfficerService.LateChange(UUID.randomUUID(), false, "again"))));
    assertEquals("FORBIDDEN", code(() -> officers.setLate(member, result.attendanceId(), new OfficerService.LateChange(UUID.randomUUID(), true, "nope"))));
  }

  @Test
  void theLateCutoffMustFallInsideTheCheckInWindow() {
    var opens = Instant.parse("2026-11-10T17:00:00Z");
    var closes = Instant.parse("2026-11-10T19:00:00Z");
    for (String bad : new String[] {"2026-11-10T17:00:00Z", "2026-11-10T16:00:00Z", "2026-11-10T19:00:00Z", "2026-11-11T00:00:00Z"}) {
      assertEquals("INVALID_LATE_TIME", code(() -> events.create(officer,
          new EventService.CreateEvent("Bad", semester, "Service", 1, opens, closes, null, false, null, Instant.parse(bad)))));
    }
    var event = events.create(officer, new EventService.CreateEvent("No cutoff", semester, "Service", 1, opens, closes));
    database.clock().set("2026-11-10T18:59:00Z");
    assertEquals("ACCEPTED", attendance.checkIn(member.id(), event.token()).status()); // no cutoff: never late
    events.setLateAfter(event.id(), Instant.parse("2026-11-10T17:30:00Z"));
    assertEquals("ACCEPTED_LATE", attendance.checkIn(officer.id(), event.token()).status());
    assertEquals("INVALID_LATE_TIME", code(() -> events.setLateAfter(event.id(), closes)));
    events.setLateAfter(event.id(), null);
    assertNull(events.preview(event.token()).get("late_after"));
  }

  // ---------------------------------------------------------------- closed semesters and rollover

  @Test
  void aClosedSemesterIsReadOnlyUntilReopened() {
    var event = events.create(officer, new EventService.CreateEvent("Service day", semester, "Service", 2,
        Instant.parse("2026-11-10T17:00:00Z"), Instant.parse("2026-11-10T19:00:00Z")));
    var first = attendance.checkIn(officer.id(), event.token());
    UUID activity = gd.addActivity(officer, semester, new GladiatorDash.NewActivity("Blood drive"));

    semesters.setClosed(officer, semester, true);
    semesters.setClosed(officer, semester, true); // already closed: no second audit entry
    assertEquals(true, semesters.list().getFirst().get("closed"));

    assertEquals("SEMESTER_CLOSED", code(() -> attendance.checkIn(member.id(), event.token())));
    assertEquals("SEMESTER_CLOSED", code(() -> events.create(officer, new EventService.CreateEvent("New", semester, "Service", 1,
        Instant.parse("2026-11-12T17:00:00Z"), Instant.parse("2026-11-12T19:00:00Z")))));
    assertEquals("SEMESTER_CLOSED", code(() -> officers.adjust(officer, new OfficerService.Adjustment(UUID.randomUUID(), member.id(), semester, "Service", 1, "late fix"))));
    assertEquals("SEMESTER_CLOSED", code(() -> officers.addAttendance(officer, event.id(), new OfficerService.Correction(UUID.randomUUID(), member.id(), semester, "was there"))));
    assertEquals("SEMESTER_CLOSED", code(() -> officers.setRevoked(officer, first.attendanceId(), new OfficerService.StateChange(UUID.randomUUID(), true, "oops"))));
    assertEquals("SEMESTER_CLOSED", code(() -> gd.update(officer, member.id(), semester, new GladiatorDash.Update(1, false, List.of(activity), "x"))));
    assertEquals("SEMESTER_CLOSED", code(() -> gd.addActivity(officer, semester, new GladiatorDash.NewActivity("Another"))));
    assertEquals("SEMESTER_CLOSED", code(() -> pointRequests.submit(member.id(),
        new PointRequestService.NewRequest(semester, "OTHER", null, "Service", 1, LocalDate.parse("2026-11-01"), "Helped", null))));
    // Reading still works.
    assertEquals(2, ((PacePolicy.Standing) ((Map<?, ?>) attendance.progress(officer.id(), semester).get("categories")).get("Service")).earned());

    semesters.setClosed(officer, semester, false);
    assertEquals("ACCEPTED", attendance.checkIn(member.id(), event.token()).status());
    assertEquals(List.of("GD_ACTIVITY_ADDED", "SEMESTER_CLOSED", "SEMESTER_REOPENED"), auditActions());
  }

  @Test
  void rolloverStartsTheNextSemesterCopiesTheActivityListAndCanCloseTheOldOne() {
    gd.addActivity(officer, semester, new GladiatorDash.NewActivity("Blood drive"));
    UUID retired = gd.addActivity(officer, semester, new GladiatorDash.NewActivity("Old activity"));
    gd.setActivityActive(officer, retired, false);
    officers.adjust(officer, new OfficerService.Adjustment(UUID.randomUUID(), member.id(), semester, "Service", 4, "fall work"));

    var result = semesters.rollover(officer, new Semesters.Rollover(" Spring 2027 ", "2026–2027",
        LocalDate.parse("2027-01-19"), LocalDate.parse("2027-05-05"), semester, true));
    UUID spring = (UUID) result.get("id");
    assertEquals(1, result.get("copiedActivities")); // only active activities carry over

    // Everyone starts at zero; the roster is unchanged; the old semester is closed but still readable.
    assertEquals(0, ((PacePolicy.Standing) ((Map<?, ?>) attendance.progress(member.id(), spring).get("categories")).get("Service")).earned());
    assertEquals(4, ((PacePolicy.Standing) ((Map<?, ?>) attendance.progress(member.id(), semester).get("categories")).get("Service")).earned());
    assertEquals(2, database.db().queryForObject("SELECT count(*) FROM members WHERE active", Integer.class));
    assertEquals("Blood drive", gd.activities(spring).getFirst().get("name"));
    var list = semesters.list();
    assertEquals("Spring 2027", list.getFirst().get("name"));
    assertEquals(false, list.getFirst().get("closed"));
    assertEquals(true, list.get(1).get("closed"));

    assertEquals("DUPLICATE_SEMESTER", code(() -> semesters.rollover(officer, new Semesters.Rollover("spring 2027", "x",
        LocalDate.parse("2027-01-19"), LocalDate.parse("2027-05-05"), null, false))));
    assertEquals("INVALID_DATES", code(() -> semesters.rollover(officer, new Semesters.Rollover("Fall 2027", "x",
        LocalDate.parse("2027-12-01"), LocalDate.parse("2027-08-01"), null, false))));
  }

  // ---------------------------------------------------------------- photo retention and storage

  @Test
  void photosAreKeptUnlessOfficersSetARetentionPeriod() {
    var retention = database.bean(PhotoRetention.class);
    UUID old = database.semester("Spring 2026", "2026-01-12", "2026-05-05");
    UUID oldRequest = UUID.randomUUID();
    UUID currentRequest = UUID.randomUUID();
    for (var entry : Map.of(oldRequest, old, currentRequest, semester).entrySet()) {
      database.db().update("""
          INSERT INTO point_requests (id, member_id, semester_id, kind, category, points, activity_date, description)
          VALUES (?, ?, ?, 'OTHER', 'Service', 1, DATE '2026-03-01', 'Proof test')""", entry.getKey(), member.id(), entry.getValue());
      database.db().update("INSERT INTO point_request_photos (request_id, image) VALUES (?, ?)", entry.getKey(), new byte[2048]);
    }

    assertEquals(0, retention.sweep()); // default: keep
    var storage = retention.storage();
    assertEquals(4096L, storage.get("photoBytes"));
    assertEquals(1024L * 1024 * 1024, storage.get("limitBytes"));
    assertTrue((long) storage.get("databaseBytes") > 0);

    settings.set(officer, Settings.PHOTO_RETENTION_DAYS, "90");
    // "Today" is Nov 10, 2026: Spring 2026 ended more than 90 days ago, Fall 2026 has not ended.
    assertEquals(1, retention.sweep());
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM point_request_photos WHERE request_id = ?", Integer.class, oldRequest));
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM point_request_photos WHERE request_id = ?", Integer.class, currentRequest));
    // The request itself is untouched, and the deletion is in the audit log.
    assertEquals(2, database.db().queryForObject("SELECT count(*) FROM point_requests", Integer.class));
    assertTrue(auditActions().contains("PHOTOS_DELETED_BY_POLICY"));
    assertEquals(0, retention.sweep());
  }

  // ---------------------------------------------------------------- who may decide point requests

  @Test
  void namedOfficerSettingRestrictsWhoDecidesARequest() {
    var named = database.member("Nate Named", "officer");
    UUID request = pointRequests.submit(member.id(),
        new PointRequestService.NewRequest(semester, "OTHER", null, "Service", 2, LocalDate.parse("2026-11-01"), "Food bank shift", named.id()));

    settings.set(officer, Settings.REQUEST_REVIEWER, "NAMED_OFFICER");
    assertEquals("NOT_THE_NAMED_OFFICER", code(() -> pointRequests.decide(officer, request, new PointRequestService.Decision(true, 2, null))));
    assertEquals("NOT_THE_NAMED_OFFICER", code(() -> pointRequests.decide(officer, request, new PointRequestService.Decision(false, null, "no"))));
    pointRequests.decide(named, request, new PointRequestService.Decision(true, 2, null));

    // With no officer named, any officer still decides.
    UUID open = pointRequests.submit(member.id(),
        new PointRequestService.NewRequest(semester, "OTHER", null, "Service", 1, LocalDate.parse("2026-11-02"), "Cleanup", null));
    pointRequests.decide(officer, open, new PointRequestService.Decision(true, 1, null));
    assertEquals(3, ((PacePolicy.Standing) ((Map<?, ?>) attendance.progress(member.id(), semester).get("categories")).get("Service")).earned());
  }
}
