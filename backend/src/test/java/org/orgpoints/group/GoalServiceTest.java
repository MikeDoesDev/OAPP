package org.orgpoints.group;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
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
import org.orgpoints.platform.PhotoProcessor;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;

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

  /** A goal as clients before T29 sent it: no unit, visibility, color or emoji. */
  static GoalService.NewGoal newGoal(String title, String kind, Integer target, LocalDate dueOn) {
    return new GoalService.NewGoal(title, kind, target, dueOn, null, null, null, null);
  }

  static GoalService.Edit edit(String title, Integer target, LocalDate dueOn) {
    return new GoalService.Edit(title, target, dueOn, null, null, null, null);
  }

  private static DefaultOidcUser user(MemberAccess.Member member) {
    String email = member.displayName().toLowerCase().replace(' ', '.') + "@example.com";
    var token = new OidcIdToken("test", Instant.now(), Instant.now().plusSeconds(300), Map.of("sub", email, "email", email, "email_verified", true));
    return new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")), token);
  }

  private static int status(Runnable action) {
    try {
      action.run();
      return 200;
    } catch (ApiException e) {
      return e.status.value();
    }
  }

  private Map<String, Object> goalRow(UUID viewer, UUID goal) {
    return list(goals.home(viewer, semester), "goals").stream().filter(g -> g.get("id").equals(goal)).findFirst().orElseThrow();
  }

  /** V30: logs carry the Central day they count for, and every target a goal has had is kept with its start day. */
  @Test
  void goalHistoryIsRecordedForTheMonthlyView() {
    var db = database.db();
    UUID habit = goals.create(alex.id(), semester, newGoal("Work out", "HABIT", 3, null));
    assertEquals(List.of(Map.of("kind", "HABIT", "target", 3, "effective_from", java.sql.Date.valueOf("2026-11-10"))),
        db.queryForList("SELECT kind, target, effective_from FROM goal_targets WHERE goal_id = ?", habit));

    // 18:00 UTC on Nov 10 is Nov 10 in Central; 03:00 UTC on Nov 11 is still the evening of Nov 10 there.
    goals.log(alex.id(), habit, new GoalService.Log(1, null));
    database.clock().set("2026-11-11T03:00:00Z");
    goals.log(alex.id(), habit, new GoalService.Log(1, "late run"));
    assertEquals(List.of(java.sql.Date.valueOf("2026-11-10"), java.sql.Date.valueOf("2026-11-10")),
        db.queryForList("SELECT logged_for FROM goal_updates WHERE goal_id = ? AND kind = 'PROGRESS' ORDER BY created_at", java.sql.Date.class, habit));

    // Changing the target adds a row from that day instead of rewriting the old one; a same-day change replaces it.
    goals.edit(alex.id(), habit, edit("Work out", 4, null));
    goals.edit(alex.id(), habit, edit("Work out", 5, null));
    goals.edit(alex.id(), habit, edit("Work out more", 5, null)); // title only: no new row
    var today = db.queryForObject("SELECT (now() AT TIME ZONE 'America/Chicago')::date", java.sql.Date.class);
    var rows = db.queryForList("SELECT target, effective_from FROM goal_targets WHERE goal_id = ? ORDER BY effective_from", habit);
    assertEquals(2, rows.size(), rows.toString());
    assertEquals(3, rows.get(0).get("target"));
    assertEquals(Map.of("target", 5, "effective_from", today), rows.get(1));
  }

  @Test
  void aGoalNeedsOnlyATitle() {
    UUID done = goals.create(alex.id(), semester, newGoal("  Call my grandfather ", "DONE", null, null));
    UUID tally = goals.create(alex.id(), semester, newGoal("Pages read", "COUNT", null, null));
    UUID count = goals.create(alex.id(), semester, newGoal("Read 3 books", "COUNT", 3, LocalDate.parse("2026-12-01")));

    assertEquals("Call my grandfather", goalRow(alex.id(), done).get("title"));
    assertEquals(1, goalRow(alex.id(), done).get("target")); // a "do it" goal is finished after one
    assertNull(goalRow(alex.id(), tally).get("target"));
    assertNull(goalRow(alex.id(), tally).get("due_on"));
    assertEquals(3, goalRow(alex.id(), count).get("target"));

    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, newGoal("Workouts", "HABIT", null, null))));
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, newGoal("Workouts", "HABIT", 99, null))));
    // Someone with no group this semester has nowhere to put a goal.
    assertEquals("GROUP_ACCESS", code(() -> goals.create(officer.id(), semester, newGoal("Solo", "DONE", null, null))));
  }

  @Test
  void oneTapLoggingCompletesReopensAndNeverGoesNegative() {
    UUID books = goals.create(alex.id(), semester, newGoal("Read 3 books", "COUNT", 3, null));
    assertEquals(Map.of("progress", 1, "completed", false), goals.log(alex.id(), books, new GoalService.Log(1, null)));
    assertEquals(Map.of("progress", 3, "completed", true), goals.log(alex.id(), books, new GoalService.Log(2, "Finished Dune")));
    assertNotNull(goalRow(alex.id(), books).get("completed_at"));

    // Fixing a mistake reopens it; it can't go below zero.
    assertEquals(Map.of("progress", 2, "completed", false), goals.log(alex.id(), books, new GoalService.Log(-1, null)));
    assertNull(goalRow(alex.id(), books).get("completed_at"));
    assertEquals("INVALID_GOAL", code(() -> goals.log(alex.id(), books, new GoalService.Log(-5, null))));
    assertEquals("INVALID_GOAL", code(() -> goals.log(alex.id(), books, new GoalService.Log(0, null))));

    // A "do it" goal is done after one tap and never counts past one.
    UUID call = goals.create(alex.id(), semester, newGoal("Call my grandfather", "DONE", null, null));
    assertEquals(Map.of("progress", 1, "completed", true), goals.log(alex.id(), call, new GoalService.Log(1, null)));
    assertEquals(Map.of("progress", 1, "completed", true), goals.log(alex.id(), call, new GoalService.Log(1, null)));

    // A tally has no finish line: it is finished by hand, and reopened by hand.
    UUID pages = goals.create(alex.id(), semester, newGoal("Pages read", "COUNT", null, null));
    assertEquals(Map.of("progress", 40, "completed", false), goals.log(alex.id(), pages, new GoalService.Log(40, null)));
    goals.setCompleted(alex.id(), pages, true);
    goals.setCompleted(alex.id(), pages, true); // twice is harmless
    assertNotNull(goalRow(alex.id(), pages).get("completed_at"));
    goals.setCompleted(alex.id(), pages, false);
    assertNull(goalRow(alex.id(), pages).get("completed_at"));
  }

  @Test
  void habitsCountTheCurrentWeek() {
    UUID workouts = goals.create(alex.id(), semester, newGoal("Workouts", "HABIT", 4, null));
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
    UUID books = goals.create(alex.id(), semester, newGoal("Read 3 books", "COUNT", 3, null));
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
    UUID books = goals.create(alex.id(), semester, newGoal("Read 3 books", "COUNT", 3, null));
    goals.log(alex.id(), books, new GoalService.Log(1, "Private note"));
    UUID update = (UUID) list(goals.home(alex.id(), semester), "feed").getFirst().get("id");

    // A teammate sees it and can encourage, but can't change it.
    assertEquals(1, list(goals.home(ben.id(), semester), "goals").size());
    assertEquals(false, goalRow(ben.id(), books).get("mine"));
    assertEquals("GROUP_ACCESS", code(() -> goals.log(ben.id(), books, new GoalService.Log(1, null))));
    assertEquals("GROUP_ACCESS", code(() -> goals.edit(ben.id(), books, edit("Hacked", null, null))));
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
    UUID books = goals.create(alex.id(), semester, newGoal("Read 3 books", "COUNT", 3, null));
    goals.log(alex.id(), books, new GoalService.Log(2, null));
    goals.edit(alex.id(), books, edit("Read 5 books", 5, LocalDate.parse("2026-12-10")));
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

  // ---------------------------------------------------------------- T29: units, looks and Only me

  @Test
  void eachUnitHasItsOwnLimitsAndMilesAreTenths() {
    var minutes = goals.create(alex.id(), semester, new GoalService.NewGoal("Pray", "HABIT", 150, null, "MINUTES", null, null, null));
    assertEquals("MINUTES", goalRow(alex.id(), minutes).get("unit"));
    assertEquals(150, goalRow(alex.id(), minutes).get("target"));
    // 26.2 miles is stored as 262 tenths; a 3.1-mile run logs 31.
    var miles = goals.create(alex.id(), semester, new GoalService.NewGoal("Marathon training", "COUNT", 262, null, "MILES", null, null, null));
    assertEquals(Map.of("progress", 31, "completed", false), goals.log(alex.id(), miles, new GoalService.Log(31, null)));
    assertEquals(31, goalRow(alex.id(), miles).get("week_progress"));
    goals.create(alex.id(), semester, new GoalService.NewGoal("Read", "HABIT", 5000, null, "PAGES", null, null, null));

    // A weekly habit's ceiling depends on its unit: 50 times, 5,000 minutes, 100 miles, 5,000 pages.
    var tooMuch = assertThrows(ApiException.class, () -> goals.create(alex.id(), semester, new GoalService.NewGoal("Run", "HABIT", 1001, null, "MILES", null, null, null)));
    assertEquals("A weekly habit can be at most 100 mi a week.", tooMuch.getMessage());
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, new GoalService.NewGoal("Lift", "HABIT", 51, null, "TIMES", null, null, null))));
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, new GoalService.NewGoal("Pray", "HABIT", 5001, null, "MINUTES", null, null, null))));
    // A goal made the old way counts times; a "do it once" goal is always one time, whatever was sent.
    assertEquals("TIMES", goalRow(alex.id(), goals.create(alex.id(), semester, newGoal("Old style", "COUNT", 3, null))).get("unit"));
    var once = goals.create(alex.id(), semester, new GoalService.NewGoal("Run a 5K", "DONE", null, null, "MILES", null, null, null));
    assertEquals("TIMES", goalRow(alex.id(), once).get("unit"));
  }

  @Test
  void unitsAreWrittenTheSameWayEverywhere() {
    assertEquals("1 time", GoalUnit.TIMES.format(1));
    assertEquals("3 times", GoalUnit.TIMES.format(3));
    assertEquals("15 min", GoalUnit.MINUTES.format(15));
    assertEquals("2.5 mi", GoalUnit.MILES.format(25));
    assertEquals("1 mi", GoalUnit.MILES.format(10));
    assertEquals("-0.5 mi", GoalUnit.MILES.format(-5));
    assertEquals("1 page", GoalUnit.PAGES.format(1));
    assertEquals("40 pages", GoalUnit.PAGES.format(40));
    assertEquals("5,000 min", GoalUnit.MINUTES.format(5000));
    assertEquals(GoalUnit.TIMES, GoalUnit.of(null));
  }

  @Test
  void colorsComeFromThePresetsAndTheIconIsOneEmoji() {
    var goal = goals.create(alex.id(), semester, new GoalService.NewGoal("Read", "COUNT", null, null, null, null, "green", " \uD83D\uDCDA "));
    assertEquals("green", goalRow(alex.id(), goal).get("color"));
    assertEquals("\uD83D\uDCDA", goalRow(alex.id(), goal).get("emoji"));
    for (String emoji : List.of("\uD83C\uDFC3\u200D\u2642\uFE0F", "\uD83D\uDC4D\uD83C\uDFFD", "\u2764\uFE0F", "\uD83C\uDDFA\uD83C\uDDF8")) {
      assertEquals(emoji, GoalService.emojiFor(emoji), "joined, toned, presented and flag emoji are fine");
    }
    for (String text : List.of("ab", "7", "#", "\uD83D\uDCDA x", "<b>")) {
      assertEquals("INVALID_GOAL", code(() -> GoalService.emojiFor(text)), text);
    }
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, new GoalService.NewGoal("Read", "COUNT", null, null, null, null, "#ff0000", null))));

    // Editing replaces the looks; empty removes them.
    goals.edit(alex.id(), goal, new GoalService.Edit("Read", null, null, null, null, "", ""));
    assertNull(goalRow(alex.id(), goal).get("color"));
    assertNull(goalRow(alex.id(), goal).get("emoji"));
  }

  @Test
  void theUnitIsFixedOnceProgressIsLogged() {
    var goal = goals.create(alex.id(), semester, new GoalService.NewGoal("Study", "HABIT", 120, null, "MINUTES", null, null, null));
    goals.edit(alex.id(), goal, new GoalService.Edit("Study", 3, null, "TIMES", null, null, null));
    assertEquals("TIMES", goalRow(alex.id(), goal).get("unit"));
    assertEquals(false, goalRow(alex.id(), goal).get("has_logs"));

    goals.log(alex.id(), goal, new GoalService.Log(1, null));
    goals.log(alex.id(), goal, new GoalService.Log(-1, null)); // undone, but its meaning still depends on the unit
    assertEquals(true, goalRow(alex.id(), goal).get("has_logs"));
    var refused = assertThrows(ApiException.class, () -> goals.edit(alex.id(), goal, new GoalService.Edit("Study", 120, null, "MINUTES", null, null, null)));
    assertEquals("The unit can't change once you've logged progress.", refused.getMessage());
    // Leaving the unit out, or sending the same one, is fine.
    goals.edit(alex.id(), goal, edit("Study more", 4, null));
    goals.edit(alex.id(), goal, new GoalService.Edit("Study more", 5, null, "TIMES", null, null, null));
    assertEquals(5, goalRow(alex.id(), goal).get("target"));
    // A teammate's comment isn't progress, so it never locks the unit.
    var fresh = goals.create(alex.id(), semester, new GoalService.NewGoal("Run", "COUNT", 100, null, "MILES", null, null, null));
    goals.comment(ben.id(), fresh, new GoalService.Comment("Go!"));
    goals.edit(alex.id(), fresh, new GoalService.Edit("Run", 10, null, "TIMES", null, null, null));
  }

  @Test
  void onlyMeGoalsLeaveEveryGroupViewAndComeBackWhole() {
    var shared = goals.create(alex.id(), semester, newGoal("Read 3 books", "COUNT", 3, null));
    var personal = goals.create(alex.id(), semester, newGoal("Therapy homework", "HABIT", 2, null));
    goals.log(alex.id(), personal, new GoalService.Log(1, "Tough one"));
    goals.comment(ben.id(), personal, new GoalService.Comment("Proud of you"));
    UUID photo = UUID.randomUUID();
    database.db().update("INSERT INTO goal_photos (id, goal_id, member_id, image) VALUES (?, ?, ?, ?)", photo, personal, alex.id(), new byte[] {1});
    UUID update = (UUID) list(goals.home(alex.id(), semester), "feed").stream()
        .filter(f -> f.get("goal_id").equals(personal) && f.get("kind").equals("PROGRESS")).findFirst().orElseThrow().get("id");

    goals.edit(alex.id(), personal, new GoalService.Edit("Therapy homework", 2, null, null, "ONLY_ME", null, null));

    // A teammate sees neither the goal nor anything about it, and no count includes it.
    var bens = goals.home(ben.id(), semester);
    assertEquals(List.of(shared), list(bens, "goals").stream().map(g -> g.get("id")).toList());
    assertTrue(list(bens, "feed").stream().noneMatch(f -> f.get("goal_id").equals(personal)));
    var leadership = new LeadershipController(database.db(), database.bean(MemberAccess.class), database.bean(PhotoProcessor.class),
        database.bean(PlacementService.class));
    @SuppressWarnings("unchecked")
    var old = (Map<String, List<Map<String, Object>>>) leadership.mine(user(ben), semester);
    assertTrue(old.get("goals").stream().noneMatch(g -> g.get("id").equals(personal)));
    assertTrue(old.get("updates").stream().noneMatch(u -> u.get("goal_id").equals(personal)));

    // Asking for it directly is the same as asking for a goal that doesn't exist.
    assertEquals(404, status(() -> goals.comment(ben.id(), personal, new GoalService.Comment("hi"))));
    assertEquals(404, status(() -> goals.cheer(ben.id(), update, true)));
    assertEquals(404, status(() -> leadership.photos(user(ben), personal)));
    assertEquals(404, status(() -> leadership.photo(user(ben), photo)));
    assertEquals(404, status(() -> leadership.comment(user(ben), personal, new LeadershipController.Comment("hi"))));
    assertEquals("GROUP_ACCESS", code(() -> goals.comment(outsider.id(), personal, new GoalService.Comment("hi")))); // outside the group: as before

    // Its owner still has all of it, outside the group feed.
    var alexs = goals.home(alex.id(), semester);
    assertEquals("ONLY_ME", goalRow(alex.id(), personal).get("visibility"));
    assertTrue(list(alexs, "feed").stream().noneMatch(f -> f.get("goal_id").equals(personal)));
    assertEquals(1, ((List<?>) leadership.photos(user(alex), personal)).size());
    goals.log(alex.id(), personal, new GoalService.Log(1, null));

    // Shown again, nothing is lost: the logs, the photo and Ben's earlier comment come back with it.
    goals.edit(alex.id(), personal, new GoalService.Edit("Therapy homework", 2, null, null, "GROUP", null, null));
    var feed = list(goals.home(ben.id(), semester), "feed").stream().filter(f -> f.get("goal_id").equals(personal)).map(f -> (String) f.get("kind")).sorted().toList();
    assertEquals(List.of("COMMENT", "CREATED", "PROGRESS", "PROGRESS"), feed);
    assertEquals(1, goalRow(ben.id(), personal).get("photo_count"));
    goals.cheer(ben.id(), update, true);
  }

  @Test
  void aGoalSetMidWeekNeverStartsWithAMiss() {
    var months = database.bean(GoalMonth.class);
    database.clock().set("2026-11-12T18:00:00Z"); // a Thursday
    var habit = goals.create(alex.id(), semester, newGoal("Work out", "HABIT", 3, null));
    database.clock().set("2026-11-13T18:00:00Z");
    goals.log(alex.id(), habit, new GoalService.Log(1, null));
    database.clock().set("2026-11-24T18:00:00Z"); // the week of Nov 16 is over (missed); Nov 23 is in progress
    @SuppressWarnings("unchecked")
    var row = ((List<Map<String, Object>>) months.month(alex.id(), YearMonth.of(2026, 11)).get("goals")).getFirst();
    @SuppressWarnings("unchecked")
    var weeks = (List<Map<String, Object>>) row.get("weeks");
    assertEquals(List.of("2026-11-09", "2026-11-16", "2026-11-23"), weeks.stream().map(w -> w.get("weekOf")).toList());
    assertEquals(true, weeks.getFirst().get("partWeek"));
    assertEquals(1, weeks.getFirst().get("logged"), "its boxes still fill");
    assertEquals(1, row.get("weeksCounted"), "only the full week that ended counts");
    assertEquals(0, row.get("weeksOnTarget"));

    // On target, the part week counts like any other; a goal set on a Monday has a full week.
    assertTrue(GoalMonth.weekCounts(true, false, true));
    assertFalse(GoalMonth.weekCounts(false, false, true));
    assertFalse(GoalMonth.weekCounts(false, true, false));
    assertTrue(GoalMonth.weekCounts(false, false, false));
  }

  /** T31: a teammate's week, for the same group only, without their Only me goals or anything finished before. */
  @Test
  void teammatesOpenEachOthersWeekAndNoOneElseCan() {
    database.clock().set("2026-11-03T18:00:00Z"); // last week
    var finished = goals.create(ben.id(), semester, newGoal("Call home", "DONE", null, null));
    goals.log(ben.id(), finished, new GoalService.Log(1, null));
    database.clock().set("2026-11-10T18:00:00Z");
    var run = goals.create(ben.id(), semester, new GoalService.NewGoal("Run", "HABIT", 100, null, "MILES", null, "green", "🏃"));
    var journal = goals.create(ben.id(), semester, new GoalService.NewGoal("Journal", "HABIT", 3, null, null, "ONLY_ME", null, null));
    goals.log(ben.id(), journal, new GoalService.Log(1, "private"));
    database.clock().set("2026-11-10T19:00:00Z");
    goals.log(ben.id(), run, new GoalService.Log(31, "River trail"));
    database.clock().set("2026-11-10T20:00:00Z");
    goals.log(ben.id(), journal, new GoalService.Log(1, "still private"));
    goals.comment(ben.id(), run, new GoalService.Comment("Shin splints, taking it easy")); // conversation, not news
    goals.create(alex.id(), semester, newGoal("Read", "COUNT", 3, null));

    // Alex sees Ben's shared goals this week, with this week's amounts, and his latest news to cheer.
    var week = goals.week(alex.id(), semester, ben.id());
    assertEquals("Ben Hardy", ((Map<?, ?>) week.get("member")).get("display_name"));
    var cards = list(week, "goals");
    assertEquals(List.of(run), cards.stream().map(g -> g.get("id")).toList(), "no Only me goal, nothing finished last week, nothing of Alex's");
    assertEquals(31, cards.getFirst().get("week_progress"));
    assertEquals("MILES", cards.getFirst().get("unit"));
    assertEquals(false, cards.getFirst().get("mine"));
    var latest = (Map<?, ?>) week.get("latest");
    assertEquals("River trail", latest.get("body"));
    assertEquals(run, latest.get("goal_id"));
    assertEquals(0, latest.get("cheers"));
    goals.cheer(alex.id(), (UUID) latest.get("id"), true);
    latest = (Map<?, ?>) goals.week(alex.id(), semester, ben.id()).get("latest");
    assertEquals(1, latest.get("cheers"));
    assertEquals(true, latest.get("cheered"));

    // The strip's dot: when Ben last had news the group can see (his Only me log at 20:00 doesn't count).
    var bens = list(goals.home(alex.id(), semester), "members").stream().filter(m -> m.get("id").equals(ben.id())).findFirst().orElseThrow();
    assertEquals(Instant.parse("2026-11-10T19:00:00Z"), ((java.sql.Timestamp) bens.get("last_activity")).toInstant());

    // Another group gets 404, someone in no group (an officer, by role alone) 403, and a stranger's id 404.
    assertEquals(404, status(() -> goals.week(outsider.id(), semester, ben.id())));
    assertEquals(404, status(() -> goals.week(alex.id(), semester, outsider.id())));
    assertEquals(403, status(() -> goals.week(officer.id(), semester, ben.id())));
    assertEquals(404, status(() -> goals.week(alex.id(), semester, UUID.randomUUID())));
    // An officer in another group is just a member of that group.
    group("Group C", officer);
    assertEquals(404, status(() -> goals.week(officer.id(), semester, ben.id())));
    // Alumni can't reach the Group tab's endpoints at all (D6d): AlumniTest.

    // With no news yet, there's nothing to cheer and no dot.
    var quiet = database.member("Quinn Quiet", "member");
    database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", groupA, semester, quiet.id());
    var empty = goals.week(alex.id(), semester, quiet.id());
    assertTrue(list(empty, "goals").isEmpty());
    assertNull(empty.get("latest"));
  }
}
