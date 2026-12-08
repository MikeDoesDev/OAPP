package org.orgpoints.points;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;

class PacePolicyTest {
  // A 112-day semester (16 weeks): Aug 24 - Dec 13, 2026.
  static final LocalDate START = LocalDate.of(2026, 8, 24);
  static final LocalDate END = LocalDate.of(2026, 12, 13);

  static PacePolicy.Pace pace(int earned, int required, LocalDate today) {
    return PacePolicy.pace(earned, required, START, END, today);
  }

  @Test
  void halfwayWithHalfThePointsIsOnTrack() {
    LocalDate halfway = START.plusDays(55); // day 56 of 112
    var p = pace(3, 6, halfway);
    assertEquals("ON_TRACK", p.status());
    assertEquals(3.0, p.expectedByToday(), 0.05);
    assertEquals(END, p.dueOn());
    assertEquals(56, p.daysLeft());
  }

  @Test
  void slightlyBehindIsBehindNotAtRisk() {
    var p = pace(2, 6, START.plusDays(55)); // needs 4 in 8 weeks = 0.5/wk; normal 0.375/wk -> 1.33x
    assertEquals("BEHIND", p.status());
    assertEquals(0.5, p.perWeekToCatchUp(), 0.05);
  }

  @Test
  void needingMoreThanOneAndAHalfTimesTheNormalRateIsAtRisk() {
    var p = pace(1, 6, START.plusDays(55)); // needs 5 in 8 weeks = 0.625/wk -> 1.67x
    assertEquals("AT_RISK", p.status());
  }

  @Test
  void behindInTheFinalTwoWeeksIsAtRisk() {
    var p = pace(5, 6, END.minusDays(10)); // only 1 short, but 10 days left
    assertEquals("AT_RISK", p.status());
    assertEquals(10, p.daysLeft());
  }

  @Test
  void requirementMetIsCompleteEvenEarly() {
    assertEquals("COMPLETE", pace(6, 6, START.plusDays(3)).status());
    assertEquals("COMPLETE", pace(9, 6, END.plusDays(5)).status());
  }

  @Test
  void beforeAndAfterTheSemester() {
    var before = pace(0, 6, START.minusDays(5));
    assertEquals("NOT_STARTED", before.status());
    assertEquals(0.0, before.expectedByToday());
    var after = pace(4, 6, END.plusDays(1));
    assertEquals("ENDED_SHORT", after.status());
    assertEquals(0, after.daysLeft());
  }

  @Test
  void dueTodayStillCountsTodayAsTimeToEarnPoints() {
    var p = pace(5, 6, END);
    assertEquals(0, p.daysLeft());
    assertEquals("AT_RISK", p.status());
    assertEquals(7.0, p.perWeekToCatchUp(), 0.05, "one point in one remaining day");
  }

  @Test
  void missingDatesMeansNoPace() {
    var p = PacePolicy.pace(2, 6, null, END, START);
    assertEquals("NO_DATES", p.status());
    assertNull(p.dueOn());
    assertEquals("NO_DATES", PacePolicy.pace(2, 6, START, null, START).status());
  }

  @Test
  void requirementsAreListedInDisplayOrder() {
    assertEquals(java.util.List.of("Service", "Brotherhood", "Leadership"), java.util.List.copyOf(PacePolicy.REQUIREMENTS.keySet()));
  }
}
