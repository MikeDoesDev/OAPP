package org.orgpoints.points;

import static org.junit.jupiter.api.Assertions.*;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class AttendanceStatsTest {
  static final String A = "ATTENDED", E = "EXCUSED", M = "MISSED", R = "CREDIT_REMOVED", W = "WAITING", N = "NOT_ATTENDED";

  @Test
  void streakCountsBackFromTheMostRecentAndExcusedDoesNotBreakIt() {
    var s = AttendanceStats.of(List.of(A, M, A, E, A, A));
    assertEquals(3, s.streak());
    assertEquals(4, s.attended());
    assertEquals(1, s.excused());
    assertEquals(1, s.unexcused());
    assertEquals(6, s.held());
  }

  @Test
  void aMissOrRemovedCreditEndsTheStreak() {
    assertEquals(0, AttendanceStats.of(List.of(A, A, M)).streak());
    assertEquals(1, AttendanceStats.of(List.of(A, R, A)).streak());
  }

  @Test
  void rateUsesTheLastEightAndIgnoresExcusedAndWaiting() {
    var history = new ArrayList<String>(Collections.nCopies(5, M)); // old misses fall outside the window
    history.addAll(List.of(A, A, A, A, A, E, W, M));
    var s = AttendanceStats.of(history);
    assertEquals(8, s.recent().size());
    assertEquals(List.of(A, A, A, A, A, E, W, M), s.recent());
    assertEquals(83, s.ratePercent(), "5 of 6 countable");
    assertEquals(6, s.unexcused(), "all-time unexcused still counts every miss");
  }

  @Test
  void waitingNeitherBreaksNorExtendsTheStreak() {
    assertEquals(2, AttendanceStats.of(List.of(A, A, W)).streak());
    assertEquals(0, AttendanceStats.of(List.of(A, M, W)).streak());
  }

  @Test
  void semesterPercentCountsEveryHeldEventAndSkipsExcusedAndWaiting() {
    var s = AttendanceStats.semester(List.of(A, A, N, M, E, W, "LATE", R), 80);
    assertEquals(6, s.counted(), "8 held minus 1 excused minus 1 waiting");
    assertEquals(3, s.attended(), "late counts as attended");
    assertEquals(50, s.percent());
    assertFalse(s.high());
    assertTrue(AttendanceStats.semester(List.of(A, A, A, A, M), 80).high(), "80% meets an 80% bar");
  }

  @Test
  void anEmptySemesterHasNoPercentAndIsNotHigh() {
    var s = AttendanceStats.semester(List.of(), 80);
    assertNull(s.percent());
    assertFalse(s.high());
    assertNull(AttendanceStats.semester(List.of(E, W), 80).percent());
  }

  @Test
  void noHistoryOrOnlyExcusedHasNoRate() {
    assertNull(AttendanceStats.of(List.of()).ratePercent());
    assertEquals(0, AttendanceStats.of(List.of()).streak());
    assertNull(AttendanceStats.of(List.of(E, E)).ratePercent());
  }
}
