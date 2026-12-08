package org.orgpoints.points;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.platform.ApiException;

/** T15: a member's own semester recap, on a known semester of events, goals and challenge logs. */
class SemesterRecapTest {
  static TestDatabase database;
  SemesterRecap recap;
  UUID semester, member, other;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    recap = database.bean(SemesterRecap.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    member = database.member("Jordan Avery Lee", "member").id();
    other = database.member("Sam Other", "member").id();
    database.clock().set("2026-12-01T18:00:00Z");
  }

  UUID event(String title, String start, boolean mandatory, String category, int points) {
    UUID id = UUID.randomUUID();
    database.db().update("""
        INSERT INTO events(id, semester_id, title, category, points, opens_at, closes_at, token_hash, created_by, mandatory)
        VALUES (?, ?, ?, ?, ?, ?::timestamptz, ?::timestamptz, ?, ?, ?)""",
        id, semester, title, category, points, start, Instant.parse(start).plusSeconds(3600).toString(), "hash-" + id, other, mandatory);
    return id;
  }

  void attend(UUID who, UUID event, boolean late) {
    database.db().update("""
        INSERT INTO attendance(id, member_id, event_id, semester_id, category, awarded_points, late)
        SELECT ?, ?, id, semester_id, category, points, ? FROM events WHERE id = ?""", UUID.randomUUID(), who, late, event);
  }

  Map<String, Object> fullSemester() {
    // Mandatory meetings: A A M A E A A M A(late). Longest run is 3 (an excused week neither breaks nor extends it).
    String[] starts = {"2026-09-03", "2026-09-10", "2026-09-17", "2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22", "2026-11-05", "2026-11-12"};
    String[] marks = {"A", "A", "M", "A", "E", "A", "A", "M", "L"};
    for (int i = 0; i < starts.length; i++) {
      UUID e = event(i == 0 ? "Welcome back meeting" : "Chapter meeting " + (i + 1), starts[i] + "T23:00:00Z", true, "Service", 1);
      switch (marks[i]) {
        case "A" -> attend(member, e, false);
        case "L" -> attend(member, e, true);
        case "E" -> database.db().update("INSERT INTO absence_requests(id, member_id, event_id, reason, status) VALUES (?, ?, ?, 'Exam', 'APPROVED')",
            UUID.randomUUID(), member, e);
        default -> attend(other, e, false); // someone else's attendance never counts for this member
      }
    }
    attend(member, event("Tailgate", "2026-10-20T23:00:00Z", false, "Brotherhood", 3), false);
    event("Leadership summit", "2026-11-01T15:00:00Z", false, "Leadership", 4); // not attended

    var db = database.db();
    UUID group = UUID.randomUUID(), challenge = UUID.randomUUID();
    db.update("INSERT INTO leadership_groups VALUES (?, ?, 'Group A')", group, semester);
    db.update("INSERT INTO group_members VALUES (?, ?, ?)", group, semester, member);
    for (boolean done : new boolean[] {true, true, false}) {
      db.update("INSERT INTO personal_goals (id, group_id, member_id, title, kind, completed_at) VALUES (?, ?, ?, 'Goal', 'DONE', ?)",
          UUID.randomUUID(), group, member, done ? java.sql.Timestamp.from(Instant.parse("2026-11-01T12:00:00Z")) : null);
    }
    db.update("INSERT INTO leadership_challenges (id, semester_id, title, instructions, unit, target, starts_on, ends_on, format) VALUES (?, ?, 'Push-ups', 'x', 'rounds', 10, ?, ?, 'rounds')",
        challenge, semester, LocalDate.parse("2026-10-01"), LocalDate.parse("2026-10-31"));
    db.update("INSERT INTO challenge_participants VALUES (?, ?, ?)", challenge, group, member);
    for (int i = 0; i < 3; i++) {
      db.update("INSERT INTO challenge_logs (id, challenge_id, member_id, entry_date, amount, voided_at) VALUES (?, ?, ?, ?, 1, ?)",
          UUID.randomUUID(), challenge, member, LocalDate.parse("2026-10-0" + (i + 1)), i == 2 ? java.sql.Timestamp.from(Instant.now()) : null);
    }
    return recap.of(member, semester);
  }

  @Test void recapAddsUpTheMembersOwnSemester() {
    var r = fullSemester();
    assertEquals("Jordan", r.get("firstName"));
    assertEquals("Fall 2026", ((Map<?, ?>) r.get("semester")).get("name"));
    assertEquals(List.of(
        Map.of("name", "Service", "earned", 6, "required", 6, "complete", true),
        Map.of("name", "Brotherhood", "earned", 3, "required", 3, "complete", true),
        Map.of("name", "Leadership", "earned", 0, "required", 4, "complete", false)), r.get("categories"));
    assertEquals(2L, r.get("categoriesCompleted"));
    assertEquals(7, r.get("eventsAttended"), "six mandatory (one late) and the tailgate");
    assertEquals(Map.of("title", "Welcome back meeting", "on", LocalDate.parse("2026-09-03")), r.get("firstEvent"));
    assertEquals(Map.of("month", "2026-10", "events", 4), r.get("busiestMonth"));
    assertEquals(9, r.get("mandatoryHeld"));
    assertEquals(6, r.get("mandatoryAttended"));
    assertEquals(75, r.get("mandatoryPercent"), "6 of 8: the excused meeting is left out");
    assertEquals(3, r.get("longestStreak"));
    assertEquals(false, r.get("gdComplete"));
    assertEquals(2, r.get("goalsCompleted"));
    assertEquals(2, r.get("challengeRounds"), "a removed log doesn't count");
  }

  @Test void anotherMembersRecapHoldsOnlyTheirOwnRecords() {
    fullSemester();
    var theirs = recap.of(other, semester);
    assertEquals("Sam", theirs.get("firstName"));
    assertEquals(2, theirs.get("eventsAttended"), "the two meetings they attended, nothing of Jordan's");
    assertEquals(0, theirs.get("goalsCompleted"));
    assertEquals(0, theirs.get("challengeRounds"));
    assertFalse(theirs.containsKey("rank"), "no comparisons (D14)");
  }

  @Test void emptySemesterHasNoFirstEventOrBusiestMonth() {
    var r = recap.of(member, semester);
    assertEquals(0, r.get("eventsAttended"));
    assertNull(r.get("firstEvent"));
    assertNull(r.get("busiestMonth"));
    assertNull(r.get("mandatoryPercent"));
    assertEquals(0, r.get("longestStreak"));
  }

  @Test void opensTwoWeeksBeforeTheLastDayAndStaysOpenForPastSemesters() {
    database.clock().set("2026-11-29T03:00:00Z"); // still 28 November in Central Time
    var early = assertThrows(ApiException.class, () -> recap.of(member, semester));
    assertEquals("RECAP_NOT_READY", early.code);
    assertTrue(early.getMessage().contains("2026-11-29"));
    database.clock().set("2026-11-29T18:00:00Z");
    assertNotNull(recap.of(member, semester));
    database.clock().set("2027-03-01T18:00:00Z");
    assertNotNull(recap.of(member, semester), "past semesters stay available");

    UUID undated = database.semester("Summer", null, null);
    assertEquals("RECAP_NOT_READY", assertThrows(ApiException.class, () -> recap.of(member, undated)).code);
    database.db().update("UPDATE semesters SET closed_at = now() WHERE id = ?", undated);
    assertNotNull(recap.of(member, undated), "a closed semester without dates has ended");
    assertEquals("NOT_FOUND", assertThrows(ApiException.class, () -> recap.of(member, UUID.randomUUID())).code);
  }

  @Test void alumniGetNothing() {
    fullSemester();
    database.db().update("UPDATE members SET active = FALSE, alumni_since = DATE '2026-12-01' WHERE id = ?", member);
    var refused = assertThrows(ApiException.class, () -> recap.of(member, semester));
    assertEquals(404, refused.status.value());
    assertEquals("NOT_FOUND", refused.code, "the alumni gate also refuses the path before it gets here (AlumniTest)");
  }

  @Test void longestStreakIsTheBestRunAnywhere() {
    String A = "ATTENDED", M = "MISSED", E = "EXCUSED", W = "WAITING", R = "CREDIT_REMOVED";
    assertEquals(4, AttendanceStats.of(List.of(A, A, A, E, A, M, A, A)).longestStreak());
    assertEquals(2, AttendanceStats.of(List.of(A, R, A, W, A)).longestStreak());
    assertEquals(0, AttendanceStats.of(List.of(M, M)).longestStreak());
  }

  @Test void busiestMonthPrefersTheEarlierOnATie() {
    var days = List.of(LocalDate.parse("2026-09-01"), LocalDate.parse("2026-10-01"), LocalDate.parse("2026-10-02"), LocalDate.parse("2026-09-30"));
    assertEquals(Map.of("month", "2026-09", "events", 2), SemesterRecap.busiestMonth(days));
  }
}
