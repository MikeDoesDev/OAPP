package org.orgpoints.group;

import static org.junit.jupiter.api.Assertions.*;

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
import org.orgpoints.platform.ApiException;

/** The goal tracker (T32): per-day amounts, shading, weeks and streaks, and who may see it, against a real PostgreSQL. */
class GoalTrackerTest {
  static TestDatabase database;

  GoalService goals;
  GoalTracker tracker;
  UUID semester;
  MemberAccess.Member alex;
  MemberAccess.Member ben;
  MemberAccess.Member outsider;
  MemberAccess.Member officer;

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
    goals = database.bean(GoalService.class);
    tracker = database.bean(GoalTracker.class);
    // Monday 24 August to Sunday 13 December: 16 weeks.
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    alex = database.member("Alex Member", "member");
    ben = database.member("Ben Hardy", "member");
    outsider = database.member("Omar Other", "member");
    officer = database.member("Olivia Officer", "officer");
    group("Group A", alex, ben);
    group("Group B", outsider);
  }

  private void group(String name, MemberAccess.Member... members) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, ?)", id, semester, name);
    for (var m : members) {
      database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", id, semester, m.id());
    }
  }

  private UUID create(String day, GoalService.NewGoal goal) {
    database.clock().set(day + "T18:00:00Z");
    return goals.create(alex.id(), semester, goal);
  }

  private static GoalService.NewGoal goal(String title, String kind, String unit, Integer target, LocalDate due) {
    return new GoalService.NewGoal(title, kind, target, due, unit, null, null, null);
  }

  /** Logs an amount as if at noon Central on a day, through the real logging path. */
  private void logOn(UUID goal, String day, int... amounts) {
    database.clock().set(day + "T18:00:00Z");
    for (int amount : amounts) goals.log(alex.id(), goal, new GoalService.Log(amount, null));
  }

  /** Sets a target from a given Monday (the trigger dates changes by the database clock, so fixtures write it). */
  private void targetFrom(UUID goal, String monday, int target) {
    database.db().update("INSERT INTO goal_targets (goal_id, kind, target, effective_from) VALUES (?, 'HABIT', ?, ?)", goal, target, LocalDate.parse(monday));
  }

  private Map<String, Object> view(UUID viewer, String today) {
    database.clock().set(today + "T18:00:00Z");
    return tracker.tracker(viewer, semester, alex.id());
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Object> goalIn(Map<String, Object> view, UUID id) {
    return ((List<Map<String, Object>>) view.get("goals")).stream().filter(g -> g.get("id").equals(id)).findFirst().orElseThrow();
  }

  @SuppressWarnings("unchecked")
  private static Map<String, Map<String, Object>> days(Map<String, Object> goal) {
    return (Map<String, Map<String, Object>>) goal.get("days");
  }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> weeks(Map<String, Object> goal) {
    return (List<Map<String, Object>>) goal.get("weeks");
  }

  private static Map<String, Object> day(int amount, int shade) {
    return Map.of("amount", amount, "shade", shade);
  }

  private String code(Runnable action) {
    return assertThrows(ApiException.class, action::run).code;
  }

  @Test
  void eachDayHasItsAmountAndAShadeByKind() {
    // Weekly habit in times: a day is filled when logged; two check-ins are one dot with a count of 2.
    UUID workout = create("2026-11-02", goal("Work out", "HABIT", "TIMES", 3, null));
    logOn(workout, "2026-11-03", 1, 1);
    logOn(workout, "2026-11-05", 1);
    // Minutes: three steps by the share of the week's 150 (a quarter or more is "a lot"). A correction to zero clears the day.
    UUID pray = create("2026-11-02", goal("Pray", "HABIT", "MINUTES", 150, null));
    logOn(pray, "2026-11-03", 15);
    logOn(pray, "2026-11-04", 45);
    logOn(pray, "2026-11-06", 15, -15);
    // A number in pages: 300 over the four weeks to its deadline is 75 a week.
    UUID read = create("2026-11-02", goal("Read", "COUNT", "PAGES", 300, LocalDate.parse("2026-11-29")));
    logOn(read, "2026-11-03", 10);
    logOn(read, "2026-11-04", 20);
    // Do it once: one dot, on the day it was done.
    UUID call = create("2026-11-02", goal("Call grandpa", "DONE", null, null, null));
    logOn(call, "2026-11-06", 1);

    var view = view(alex.id(), "2026-11-10");
    assertEquals(Map.of("2026-11-03", day(2, GoalTracker.FULL), "2026-11-05", day(1, GoalTracker.FULL)), days(goalIn(view, workout)));
    assertEquals(Map.of("2026-11-03", day(15, GoalTracker.SOME), "2026-11-04", day(45, GoalTracker.FULL)), days(goalIn(view, pray)));
    assertEquals(Map.of("2026-11-03", day(10, GoalTracker.SOME), "2026-11-04", day(20, GoalTracker.FULL)), days(goalIn(view, read)));
    assertEquals(Map.of("2026-11-06", day(1, GoalTracker.FULL)), days(goalIn(view, call)));
    assertEquals(List.of(), weeks(goalIn(view, call)), "a one-time goal has no weeks");

    var week = weeks(goalIn(view, pray)).getFirst();
    assertEquals("2026-11-02", week.get("weekOf"));
    assertEquals(60, week.get("logged"));
    assertEquals(150, week.get("target"));
    assertEquals(false, week.get("kept"));
    assertEquals(75, weeks(goalIn(view, read)).getFirst().get("target"), "a count goal's share of the week");

    // The semester's dates come along, so the grid covers it whole.
    assertEquals("2026-08-24", view.get("startsOn"));
    assertEquals("2026-12-13", view.get("endsOn"));
    assertEquals("2026-11-10", view.get("today"));
    assertEquals(true, view.get("mine"));
  }

  @Test
  void shadeStepsAndCountShares() {
    assertEquals(GoalTracker.NONE, GoalTracker.shade(GoalUnit.MINUTES, 0, 150));
    assertEquals(GoalTracker.NONE, GoalTracker.shade(GoalUnit.TIMES, -1, 3));
    assertEquals(GoalTracker.FULL, GoalTracker.shade(GoalUnit.TIMES, 1, 7));
    assertEquals(GoalTracker.SOME, GoalTracker.shade(GoalUnit.MILES, 9, 40));
    assertEquals(GoalTracker.FULL, GoalTracker.shade(GoalUnit.MILES, 10, 40));
    assertEquals(GoalTracker.FULL, GoalTracker.shade(GoalUnit.PAGES, 3, null), "a running count fills any day with a log");
    assertEquals(75, GoalTracker.weeklyShare(300, LocalDate.parse("2026-11-04"), LocalDate.parse("2026-11-29")));
    assertEquals(300, GoalTracker.weeklyShare(300, LocalDate.parse("2026-11-04"), LocalDate.parse("2026-11-01")), "already past due: one week");
    assertNull(GoalTracker.weeklyShare(null, LocalDate.parse("2026-11-04"), LocalDate.parse("2026-11-29")));
  }

  @Test
  void streaksCountWeeksAndOnlyAFullMissedWeekBreaksThem() {
    // Set on a Wednesday with one of two logged: the part week isn't a miss.
    UUID habit = create("2026-10-14", goal("Work out", "HABIT", "TIMES", 2, null));
    logOn(habit, "2026-10-15", 1);
    logOn(habit, "2026-10-19", 1, 1);
    logOn(habit, "2026-10-27", 1, 1);
    // Monday of a new week, nothing logged yet: the week in progress doesn't break it either.
    assertEquals(2, goalIn(view(alex.id(), "2026-11-02"), habit).get("streak"));
    logOn(habit, "2026-11-03", 1, 1);
    assertEquals(3, goalIn(view(alex.id(), "2026-11-04"), habit).get("streak"), "on target this week: it counts now");

    // A full week with nothing logged breaks it; the next week on target starts again from one.
    logOn(habit, "2026-11-17", 1, 1);
    var view = view(alex.id(), "2026-11-18");
    assertEquals(1, goalIn(view, habit).get("streak"));
    assertEquals(4, goalIn(view, habit).get("weeksOnTarget"));
    assertEquals(5, goalIn(view, habit).get("weeksCounted"), "Oct 19, Oct 26, Nov 2 and Nov 16 on target, Nov 9 missed; the part week isn't a miss");

    // The part week counts once it's on target.
    UUID early = create("2026-11-11", goal("Stretch", "HABIT", "TIMES", 1, null));
    logOn(early, "2026-11-12", 1);
    logOn(early, "2026-11-16", 1);
    assertEquals(2, goalIn(view(alex.id(), "2026-11-20"), early).get("streak"));

    // A count goal's streak is weeks with something logged.
    UUID pages = create("2026-11-02", goal("Read", "COUNT", "PAGES", null, null));
    logOn(pages, "2026-11-04", 10);
    logOn(pages, "2026-11-12", 10);
    assertEquals(2, goalIn(view(alex.id(), "2026-11-17"), pages).get("streak"));
  }

  @Test
  void aTargetChangedMidSemesterAppliesFromItsWeekOn() {
    UUID habit = create("2026-11-02", goal("Read", "HABIT", "TIMES", 2, null));
    logOn(habit, "2026-11-03", 1, 1);
    logOn(habit, "2026-11-10", 1, 1);
    targetFrom(habit, "2026-11-16", 4);
    logOn(habit, "2026-11-17", 1, 1, 1);
    var goal = goalIn(view(alex.id(), "2026-11-24"), habit);
    var weeks = weeks(goal);
    assertEquals(List.of(2, 2, 4, 4), weeks.stream().map(w -> w.get("target")).toList());
    assertEquals(List.of(true, true, false, false), weeks.stream().map(w -> w.get("kept")).toList(), "3 of 4 under the new target is not on target");
    assertEquals(0, goal.get("streak"), "the week of Nov 16 ended under target");
  }

  @Test
  void onlyTheMemberAndTheirGroupSeeItAndOnlyMeGoalsStayWithTheOwner() {
    UUID shared = create("2026-11-02", goal("Work out", "HABIT", "TIMES", 3, null));
    UUID personal = create("2026-11-03", new GoalService.NewGoal("Therapy homework", "HABIT", 2, null, "TIMES", "ONLY_ME", "green", "🧠"));
    logOn(personal, "2026-11-03", 1);
    UUID archived = create("2026-11-02", goal("Old", "DONE", null, null, null));
    goals.setArchived(alex.id(), archived, true);

    var own = view(alex.id(), "2026-11-04");
    assertEquals(List.of(personal, shared), ids(own), "newest first; archived goals stay out");
    assertEquals("green", goalIn(own, personal).get("color"));
    assertEquals("🧠", goalIn(own, personal).get("emoji"));

    var teammate = view(ben.id(), "2026-11-04");
    assertEquals(List.of(shared), ids(teammate), "a teammate never sees an Only me goal");
    assertEquals(false, teammate.get("mine"));

    database.clock().set("2026-11-04T18:00:00Z");
    // As for a teammate's week (T31): no group is 403, anyone outside yours is 404, as if they didn't exist.
    assertEquals("MEMBER_NOT_FOUND", code(() -> tracker.tracker(outsider.id(), semester, alex.id())), "another group");
    assertEquals("GROUP_ACCESS", code(() -> tracker.tracker(officer.id(), semester, alex.id())), "no access through a role");
    assertEquals("MEMBER_NOT_FOUND", code(() -> tracker.tracker(ben.id(), semester, outsider.id())), "only your own group's members");
    assertEquals("MEMBER_NOT_FOUND", code(() -> tracker.tracker(ben.id(), semester, UUID.randomUUID())), "a stranger's id");
    assertEquals(List.of(), tracker.tracker(outsider.id(), semester, outsider.id()).get("goals"), "a member sees their own tracker");

    // Alumni see no goals (D6d): AlumniGate turns them away first (AlumniTest), and the tracker does too.
    database.db().update("UPDATE members SET active = false, alumni_since = now() WHERE id = ?", ben.id());
    assertEquals("GROUP_ACCESS", code(() -> tracker.tracker(ben.id(), semester, alex.id())));
  }

  /** The card's week (Group home, a teammate's week) and the tracker count a log on the same day: its logged_for. */
  @Test
  void theCardsWeekAndTheTrackerCountALogOnTheSameDay() {
    UUID habit = create("2026-11-02", goal("Work out", "HABIT", "TIMES", 3, null));
    logOn(habit, "2026-11-10", 1);
    // Logged on Tuesday for last Sunday (a log written for an earlier day): last week's, not this week's.
    database.db().update("INSERT INTO goal_updates (id, goal_id, member_id, kind, delta, created_at, logged_for) VALUES (?, ?, ?, 'PROGRESS', 1, now(), ?)",
        UUID.randomUUID(), habit, alex.id(), LocalDate.parse("2026-11-08"));
    database.clock().set("2026-11-10T19:00:00Z");
    var card = ((List<Map<String, Object>>) goals.home(ben.id(), semester).get("goals")).stream()
        .filter(g -> g.get("id").equals(habit)).findFirst().orElseThrow();
    assertEquals(1, card.get("week_progress"), "this week only, by logged_for");
    var thisWeek = weeks(goalIn(view(ben.id(), "2026-11-10"), habit)).getLast();
    assertEquals(1, thisWeek.get("logged"), "the tracker agrees");
    var teammate = (List<Map<String, Object>>) goals.week(ben.id(), semester, alex.id()).get("goals");
    assertEquals(1, teammate.getFirst().get("week_progress"));
  }

  @SuppressWarnings("unchecked")
  private static List<Object> ids(Map<String, Object> view) {
    return ((List<Map<String, Object>>) view.get("goals")).stream().map(g -> g.get("id")).toList();
  }
}
