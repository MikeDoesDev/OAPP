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

/** The Group tab's goals, logging, feed and privacy, against a real PostgreSQL. */
class GoalServiceTest {
  static TestDatabase database;

  GoalService goals;
  UUID semester;
  UUID groupA;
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
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    alex = database.member("Alex Member", "member");
    ben = database.member("Ben Hardy", "member");
    outsider = database.member("Omar Other", "member");
    officer = database.member("Olivia Officer", "officer");
    groupA = group("Group A", alex, ben);
    group("Group B", outsider);
    // A Tuesday, so "this week" started the day before.
    database.clock().set("2026-11-10T18:00:00Z");
  }

  private UUID group(String name, MemberAccess.Member... members) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, ?)", id, semester, name);
    for (var m : members) {
      database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", id, semester, m.id());
    }
    return id;
  }

  private String code(Runnable action) {
    return assertThrows(ApiException.class, action::run).code;
  }

  @SuppressWarnings("unchecked")
  private List<Map<String, Object>> list(Map<String, Object> home, String key) {
    return (List<Map<String, Object>>) home.get(key);
  }

  private Map<String, Object> goalRow(UUID viewer, UUID goal) {
    return list(goals.home(viewer, semester), "goals").stream().filter(g -> g.get("id").equals(goal)).findFirst().orElseThrow();
  }

  /** V30: logs carry the Central day they count for, and every target a goal has had is kept with its start day. */
  @Test
  void goalHistoryIsRecordedForTheMonthlyView() {
    var db = database.db();
    UUID habit = goals.create(alex.id(), semester, new GoalService.NewGoal("Work out", "HABIT", 3, null));
    assertEquals(List.of(Map.of("kind", "HABIT", "target", 3, "effective_from", java.sql.Date.valueOf("2026-11-10"))),
        db.queryForList("SELECT kind, target, effective_from FROM goal_targets WHERE goal_id = ?", habit));

    // 18:00 UTC on Nov 10 is Nov 10 in Central; 03:00 UTC on Nov 11 is still the evening of Nov 10 there.
    goals.log(alex.id(), habit, new GoalService.Log(1, null));
    database.clock().set("2026-11-11T03:00:00Z");
    goals.log(alex.id(), habit, new GoalService.Log(1, "late run"));
    assertEquals(List.of(java.sql.Date.valueOf("2026-11-10"), java.sql.Date.valueOf("2026-11-10")),
        db.queryForList("SELECT logged_for FROM goal_updates WHERE goal_id = ? AND kind = 'PROGRESS' ORDER BY created_at", java.sql.Date.class, habit));

    // Changing the target adds a row from that day instead of rewriting the old one; a same-day change replaces it.
    goals.edit(alex.id(), habit, new GoalService.Edit("Work out", 4, null));
    goals.edit(alex.id(), habit, new GoalService.Edit("Work out", 5, null));
    goals.edit(alex.id(), habit, new GoalService.Edit("Work out more", 5, null)); // title only: no new row
    var today = db.queryForObject("SELECT (now() AT TIME ZONE 'America/Chicago')::date", java.sql.Date.class);
    var rows = db.queryForList("SELECT target, effective_from FROM goal_targets WHERE goal_id = ? ORDER BY effective_from", habit);
    assertEquals(2, rows.size(), rows.toString());
    assertEquals(3, rows.get(0).get("target"));
    assertEquals(Map.of("target", 5, "effective_from", today), rows.get(1));
  }

  @Test
  void aGoalNeedsOnlyATitle() {
    UUID done = goals.create(alex.id(), semester, new GoalService.NewGoal("  Call my grandfather ", "DONE", null, null));
    UUID tally = goals.create(alex.id(), semester, new GoalService.NewGoal("Pages read", "COUNT", null, null));
    UUID count = goals.create(alex.id(), semester, new GoalService.NewGoal("Read 3 books", "COUNT", 3, LocalDate.parse("2026-12-01")));

    assertEquals("Call my grandfather", goalRow(alex.id(), done).get("title"));
    assertEquals(1, goalRow(alex.id(), done).get("target")); // a "do it" goal is finished after one
    assertNull(goalRow(alex.id(), tally).get("target"));
    assertNull(goalRow(alex.id(), tally).get("due_on"));
    assertEquals(3, goalRow(alex.id(), count).get("target"));

    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, new GoalService.NewGoal("Workouts", "HABIT", null, null))));
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, new GoalService.NewGoal("Workouts", "HABIT", 99, null))));
    // Someone with no group this semester has nowhere to put a goal.
    assertEquals("GROUP_ACCESS", code(() -> goals.create(officer.id(), semester, new GoalService.NewGoal("Solo", "DONE", null, null))));
  }

  @Test
  void oneTapLoggingCompletesReopensAndNeverGoesNegative() {
    UUID books = goals.create(alex.id(), semester, new GoalService.NewGoal("Read 3 books", "COUNT", 3, null));
    assertEquals(Map.of("progress", 1, "completed", false), goals.log(alex.id(), books, new GoalService.Log(1, null)));
    assertEquals(Map.of("progress", 3, "completed", true), goals.log(alex.id(), books, new GoalService.Log(2, "Finished Dune")));
    assertNotNull(goalRow(alex.id(), books).get("completed_at"));

    // Fixing a mistake reopens it; it can't go below zero.
    assertEquals(Map.of("progress", 2, "completed", false), goals.log(alex.id(), books, new GoalService.Log(-1, null)));
    assertNull(goalRow(alex.id(), books).get("completed_at"));
    assertEquals("INVALID_GOAL", code(() -> goals.log(alex.id(), books, new GoalService.Log(-5, null))));
    assertEquals("INVALID_GOAL", code(() -> goals.log(alex.id(), books, new GoalService.Log(0, null))));

    // A "do it" goal is done after one tap and never counts past one.
    UUID call = goals.create(alex.id(), semester, new GoalService.NewGoal("Call my grandfather", "DONE", null, null));
    assertEquals(Map.of("progress", 1, "completed", true), goals.log(alex.id(), call, new GoalService.Log(1, null)));
    assertEquals(Map.of("progress", 1, "completed", true), goals.log(alex.id(), call, new GoalService.Log(1, null)));

    // A tally has no finish line: it is finished by hand, and reopened by hand.
    UUID pages = goals.create(alex.id(), semester, new GoalService.NewGoal("Pages read", "COUNT", null, null));
    assertEquals(Map.of("progress", 40, "completed", false), goals.log(alex.id(), pages, new GoalService.Log(40, null)));
    goals.setCompleted(alex.id(), pages, true);
    goals.setCompleted(alex.id(), pages, true); // twice is harmless
    assertNotNull(goalRow(alex.id(), pages).get("completed_at"));
    goals.setCompleted(alex.id(), pages, false);
    assertNull(goalRow(alex.id(), pages).get("completed_at"));
  }

  @Test
  void habitsCountTheCurrentWeek() {
    UUID workouts = goals.create(alex.id(), semester, new GoalService.NewGoal("Workouts", "HABIT", 4, null));
    database.clock().set("2026-11-08T20:00:00Z"); // Sunday of the week before
    goals.log(alex.id(), workouts, new GoalService.Log(1, null));
    database.clock().set("2026-11-09T14:00:00Z"); // Monday
    goals.log(alex.id(), workouts, new GoalService.Log(1, null));
    database.clock().set("2026-11-10T18:00:00Z"); // Tuesday
    goals.log(alex.id(), workouts, new GoalService.Log(1, "Leg day"));

    var row = goalRow(alex.id(), workouts);
    assertEquals(3, row.get("progress")); // all time
    assertEquals(2, row.get("week_progress")); // this week only
    assertNull(row.get("completed_at")); // a habit never finishes itself, even past the weekly number
    goals.log(alex.id(), workouts, new GoalService.Log(3, null));
    assertNull(goalRow(alex.id(), workouts).get("completed_at"));
  }

  @Test
  void theFeedShowsProgressCommentsAndCheers() {
    UUID books = goals.create(alex.id(), semester, new GoalService.NewGoal("Read 3 books", "COUNT", 3, null));
    database.clock().set("2026-11-10T18:01:00Z");
    goals.log(alex.id(), books, new GoalService.Log(1, "Finished Dune"));
    database.clock().set("2026-11-10T18:02:00Z");
    goals.comment(ben.id(), books, new GoalService.Comment(" Nice work "));

    var feed = list(goals.home(ben.id(), semester), "feed");
    assertEquals(List.of("COMMENT", "PROGRESS", "CREATED"), feed.stream().map(f -> f.get("kind")).toList());
    var progress = feed.get(1);
    assertEquals("Finished Dune", progress.get("body"));
    assertEquals(1, progress.get("delta"));
    assertEquals("Alex Member", progress.get("display_name"));
    assertEquals("Read 3 books", progress.get("goal_title"));
    assertEquals("Nice work", feed.getFirst().get("body"));

    UUID update = (UUID) progress.get("id");
    goals.cheer(ben.id(), update, true);
    goals.cheer(ben.id(), update, true); // one cheer per member
    var afterCheer = list(goals.home(ben.id(), semester), "feed").get(1);
    assertEquals(1, afterCheer.get("cheers"));
    assertEquals(true, afterCheer.get("cheered"));
    assertEquals(false, list(goals.home(alex.id(), semester), "feed").get(1).get("cheered"));
    goals.cheer(ben.id(), update, false);
    assertEquals(0, list(goals.home(ben.id(), semester), "feed").get(1).get("cheers"));
  }

  @Test
  void onlyTheGroupSeesGoalsAndOnlyTheOwnerChangesThem() {
    UUID books = goals.create(alex.id(), semester, new GoalService.NewGoal("Read 3 books", "COUNT", 3, null));
    goals.log(alex.id(), books, new GoalService.Log(1, "Private note"));
    UUID update = (UUID) list(goals.home(alex.id(), semester), "feed").getFirst().get("id");

    // A teammate sees it and can encourage, but can't change it.
    assertEquals(1, list(goals.home(ben.id(), semester), "goals").size());
    assertEquals(false, goalRow(ben.id(), books).get("mine"));
    assertEquals("GROUP_ACCESS", code(() -> goals.log(ben.id(), books, new GoalService.Log(1, null))));
    assertEquals("GROUP_ACCESS", code(() -> goals.edit(ben.id(), books, new GoalService.Edit("Hacked", null, null))));
    assertEquals("GROUP_ACCESS", code(() -> goals.setCompleted(ben.id(), books, true)));
    assertEquals("GROUP_ACCESS", code(() -> goals.setArchived(ben.id(), books, true)));

    // Another group and an officer outside the group see nothing and can do nothing.
    for (var stranger : List.of(outsider, officer)) {
      var home = goals.home(stranger.id(), semester);
      if (Boolean.TRUE.equals(home.get("assigned"))) {
        assertTrue(list(home, "goals").isEmpty());
        assertTrue(list(home, "feed").isEmpty());
      } else {
        assertFalse(home.containsKey("goals"));
      }
      assertEquals("GROUP_ACCESS", code(() -> goals.comment(stranger.id(), books, new GoalService.Comment("hi"))));
      assertEquals("GROUP_ACCESS", code(() -> goals.cheer(stranger.id(), update, true)));
      assertEquals("GROUP_ACCESS", code(() -> goals.log(stranger.id(), books, new GoalService.Log(1, null))));
    }
    assertEquals("GROUP_ACCESS", code(() -> goals.cheer(alex.id(), UUID.randomUUID(), true)));
  }

  @Test
  void goalsCanBeEditedAndArchivedWithoutLosingAnything() {
    UUID books = goals.create(alex.id(), semester, new GoalService.NewGoal("Read 3 books", "COUNT", 3, null));
    goals.log(alex.id(), books, new GoalService.Log(2, null));
    goals.edit(alex.id(), books, new GoalService.Edit("Read 5 books", 5, LocalDate.parse("2026-12-10")));
    var edited = goalRow(alex.id(), books);
    assertEquals("Read 5 books", edited.get("title"));
    assertEquals(5, edited.get("target"));
    assertEquals(2, edited.get("progress"));

    goals.setArchived(alex.id(), books, true);
    assertTrue(list(goals.home(ben.id(), semester), "goals").isEmpty());
    assertTrue(list(goals.home(ben.id(), semester), "feed").isEmpty()); // its activity leaves the feed too
    assertEquals("INVALID_GOAL", code(() -> goals.log(alex.id(), books, new GoalService.Log(1, null))));
    assertEquals(1, goals.archived(alex.id(), semester).size());
    assertTrue(goals.archived(ben.id(), semester).isEmpty()); // only the owner sees their archive

    goals.setArchived(alex.id(), books, false);
    assertEquals(2, goalRow(alex.id(), books).get("progress"));
    assertEquals(2, database.db().queryForObject("SELECT count(*) FROM goal_updates WHERE goal_id = ?", Integer.class, books));
  }

  @Test
  void goalsWrittenBeforeTheUpgradeStillWork() {
    // The shape V5 created: a numeric target, a deadline and a free-text update.
    UUID old = UUID.randomUUID();
    database.db().update("INSERT INTO personal_goals (id, group_id, member_id, title, target, progress, due_on) VALUES (?, ?, ?, 'Run 20 miles', 20, 8, DATE '2026-12-01')",
        old, groupA, alex.id());
    database.db().update("INSERT INTO goal_updates (id, goal_id, member_id, body) VALUES (?, ?, ?, 'Progress 8: long run')", UUID.randomUUID(), old, alex.id());

    var row = goalRow(alex.id(), old);
    assertEquals("COUNT", row.get("kind"));
    assertEquals(8, row.get("progress"));
    assertEquals("COMMENT", list(goals.home(alex.id(), semester), "feed").getFirst().get("kind"));
    assertEquals(Map.of("progress", 20, "completed", true), goals.log(alex.id(), old, new GoalService.Log(12, null)));
  }
}
