package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;

class AttendanceStatsTest {
  static final String A = "ATTENDED", E = "EXCUSED", M = "MISSED", R = "CREDIT_REMOVED";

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
  void rateUsesTheLastTenAndIgnoresExcused() {
    var history = new ArrayList<String>(Collections.nCopies(5, M)); // old misses fall outside the window
    history.addAll(List.of(A, A, A, A, A, A, A, A, E, M));
    var s = AttendanceStats.of(history);
    assertEquals(10, s.lastTen().size());
    assertEquals(List.of(A, A, A, A, A, A, A, A, E, M), s.lastTen());
    assertEquals(89, s.ratePercent(), "8 of 9 countable");
    assertEquals(6, s.unexcused(), "all-time unexcused still counts every miss");
  }

  @Test
  void noHistoryOrOnlyExcusedHasNoRate() {
    assertNull(AttendanceStats.of(List.of()).ratePercent());
    assertEquals(0, AttendanceStats.of(List.of()).streak());
    assertNull(AttendanceStats.of(List.of(E, E)).ratePercent());
  }
}
