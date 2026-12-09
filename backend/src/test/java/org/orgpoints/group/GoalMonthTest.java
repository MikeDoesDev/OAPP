package org.orgpoints.group;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.*;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;

/** docs/product-plan.md §7: the fixtures written before the chart, with their expected results. */
class GoalMonthTest {
  static TestDatabase database;
  GoalService goals;
  GoalMonth months;
  UUID semester;
  MemberAccess.Member alex;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    goals = database.bean(GoalService.class);
    months = database.bean(GoalMonth.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    alex = database.member("Alex Member", "member");
    UUID group = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, 'A')", group, semester);
    database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", group, semester, alex.id());
  }

  /** Log an amount as if on a given Central day (noon), using the real logging path. */
  private void logOn(UUID goal, String day, int amount) {
    database.clock().set(day + "T18:00:00Z");
    goals.log(alex.id(), goal, new GoalService.Log(amount, null));
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> goal(Map<String, Object> month, UUID id) {
    return ((List<Map<String, Object>>) month.get("goals")).stream().filter(g -> g.get("id").equals(id)).findFirst().orElseThrow();
  }

  @Test void weeksBelongToTheMonthHoldingTheirThursday() {
    // November 2026: Mondays Oct 26 (Thu Oct 29: October), Nov 2, 9, 16, 23, 30 (Thu Dec 3: December).
    assertEquals(List.of("2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"),
        GoalMonth.weekStarts(YearMonth.of(2026, 11)).stream().map(LocalDate::toString).toList());
    // October 2026 includes the week of Oct 26, which crosses into November (and the DST change on Nov 1).
    assertTrue(GoalMonth.weekStarts(YearMonth.of(2026, 10)).contains(LocalDate.parse("2026-10-26")));
  }

  @SuppressWarnings("unchecked")
  @Test void aHabitOfFourWithTwoLogsIsTwoOfFourNotFiveMissedDays() {
    database.clock().set("2026-11-02T18:00:00Z");
    UUID habit = goals.create(alex.id(), semester, GoalServiceTest.newGoal("Work out", "HABIT", 4, null));
    logOn(habit, "2026-11-03", 1);
    logOn(habit, "2026-11-05", 1);
    database.clock().set("2026-11-20T18:00:00Z"); // a Friday: weeks of Nov 2 and 9 are over, Nov 16 in progress
    var m = months.month(alex.id(), YearMonth.of(2026, 11));
    var g = goal(m, habit);
    var weeks = (List<Map<String, Object>>) g.get("weeks");
    assertEquals(3, weeks.size(), "Nov 23's week hasn't started");
    assertEquals(2, weeks.getFirst().get("logged"));
    assertEquals(4, weeks.getFirst().get("target"));
    assertEquals(false, weeks.getFirst().get("onTarget"));
    assertEquals(0, weeks.get(1).get("logged"), "nothing logged is zero, not a failure count of days");
    assertEquals(true, weeks.get(2).get("inProgress"));
    assertEquals(0, g.get("weeksOnTarget"));
    assertEquals(2, g.get("weeksCounted"), "the week in progress isn't a miss yet");
    assertEquals(true, m.get("partial"));
    assertEquals(20, m.get("daysSoFar"));
  }

  @SuppressWarnings("unchecked")
  @Test void aTargetChangedMidMonthDoesNotRewriteEarlierWeeks() {
    database.clock().set("2026-11-02T18:00:00Z");
    UUID habit = goals.create(alex.id(), semester, GoalServiceTest.newGoal("Read", "HABIT", 3, null));
    for (String d : List.of("2026-11-03", "2026-11-04", "2026-11-05")) logOn(habit, d, 1);
    // Target raised to 5 on Nov 11; the trigger dates it by the database clock, so set it explicitly for the fixture.
    database.db().update("INSERT INTO goal_targets (goal_id, kind, target, effective_from) VALUES (?, 'HABIT', 5, '2026-11-09')", habit);
    for (String d : List.of("2026-11-10", "2026-11-11", "2026-11-12")) logOn(habit, d, 1);
    database.clock().set("2026-11-30T18:00:00Z");
    var weeks = (List<Map<String, Object>>) goal(months.month(alex.id(), YearMonth.of(2026, 11)), habit).get("weeks");
    assertEquals(3, weeks.get(0).get("target"));
    assertEquals(true, weeks.get(0).get("onTarget"), "3 of 3 under the old target");
    assertEquals(5, weeks.get(1).get("target"));
    assertEquals(false, weeks.get(1).get("onTarget"), "3 of 5 under the new one");
  }

  @Test void countsAddUpWithCorrectionsAndOnlyTheOwnerHasAMonth() {
    database.clock().set("2026-10-20T18:00:00Z");
    UUID books = goals.create(alex.id(), semester, GoalServiceTest.newGoal("Pages", "COUNT", 300, null));
    logOn(books, "2026-10-25", 40);
    logOn(books, "2026-11-04", 60);
    logOn(books, "2026-11-06", -10); // a correction counts on the day it was made
    database.clock().set("2026-11-30T18:00:00Z");
    var g = goal(months.month(alex.id(), YearMonth.of(2026, 11)), books);
    assertEquals(50, g.get("logged"));
    assertEquals(90, g.get("cumulative"));
    assertEquals(300, g.get("target"));
    // Someone else asking gets their own (empty) month; the API only ever takes the signed-in member.
    var other = database.member("Ben Other", "member");
    assertEquals(List.of(), months.month(other.id(), YearMonth.of(2026, 11)).get("goals"));
    assertEquals("INVALID_MONTH", assertThrows(ApiException.class, () -> months.month(alex.id(), YearMonth.of(2027, 1))).code);
  }
}
