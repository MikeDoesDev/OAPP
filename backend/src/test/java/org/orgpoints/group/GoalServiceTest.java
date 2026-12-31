package org.orgpoints.group;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.result.MockMvcResultMatchers;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** The Group tab's weekly goals (T42), feed and privacy, against a real PostgreSQL. */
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

  /** "N times this week". */
  static GoalService.NewGoal times(String title, int times) {
    return new GoalService.NewGoal(title, "HABIT", times, null, null, null, null);
  }

  /** "Done by a day": 1 is Monday, 7 is Sunday. */
  static GoalService.NewGoal doneBy(String title, int day) {
    return new GoalService.NewGoal(title, "DONE", null, day, null, null, null);
  }

  static GoalService.NewGoal onlyMe(String title, int times) {
    return new GoalService.NewGoal(title, "HABIT", times, null, "ONLY_ME", null, null);
  }

  /** Adds goals a second apart, as people do, so their order is known. */
  private List<UUID> inOrder(MemberAccess.Member member, GoalService.NewGoal... all) {
    return Stream.of(all).map(goal -> {
      database.clock().set(database.clock().instant().plusSeconds(1));
      return goals.create(member.id(), semester, goal);
    }).toList();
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

  private List<Map<String, Object>> mine(MemberAccess.Member member) {
    return list(goals.home(member.id(), semester), "goals").stream().filter(g -> (boolean) g.get("mine")).toList();
  }

  private List<Object> titles(MemberAccess.Member member) {
    return mine(member).stream().map(g -> g.get("title")).toList();
  }

  private List<Map<String, Object>> weeks(MemberAccess.Member member) {
    return list(goals.history(member.id(), semester), "weeks");
  }

  private List<Object> feedKinds(MemberAccess.Member viewer) {
    return list(goals.home(viewer.id(), semester), "feed").stream().map(f -> f.get("kind")).toList();
  }

  /** A goal from before T42, as the previous release writes it: no week, any kind and unit. */
  private UUID oldGoal(MemberAccess.Member member, String title, String kind, String unit, Integer target, int progress, String visibility) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO personal_goals (id, group_id, member_id, title, kind, unit, target, progress, visibility) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        id, groupA, member.id(), title, kind, unit, target, progress, visibility);
    return id;
  }

  // ---------------------------------------------------------------- setting goals

  @Test
  void aGoalIsANumberOfTimesOrDoneByADayOfThisWeek() {
    UUID work = goals.create(alex.id(), semester, times("  Work out ", 4));
    UUID study = goals.create(alex.id(), semester, doneBy("Finish studying", 4));

    var home = goals.home(alex.id(), semester);
    assertEquals("2026-11-09", home.get("weekOf"));
    assertEquals("2026-11-10", home.get("today"));
    var row = goalRow(alex.id(), work);
    assertEquals("Work out", row.get("title"));
    assertEquals(4, row.get("target"));
    assertEquals(List.of(), row.get("boxes"));
    assertNull(row.get("due_on"));
    assertEquals("GROUP", row.get("visibility"));
    assertEquals(1, goalRow(alex.id(), study).get("target"));
    assertEquals("2026-11-12", goalRow(alex.id(), study).get("due_on"));
    // Someone with no group this semester has nowhere to put a goal.
    assertEquals("GROUP_ACCESS", code(() -> goals.create(officer.id(), semester, times("Solo", 1))));
  }

  @Test
  void timesGoFromOneToFourteenAndDaysFromMondayToSunday() {
    assertEquals(1, goalRow(alex.id(), goals.create(alex.id(), semester, times("Once", 1))).get("target"));
    assertEquals(14, goalRow(alex.id(), goals.create(alex.id(), semester, times("Twice a day", 14))).get("target"));
    for (int wrong : List.of(0, -1, 15)) {
      assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, times("Work out", wrong))), "" + wrong);
    }
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, new GoalService.NewGoal("Work out", "HABIT", null, null, null, null, null))));

    assertEquals("2026-11-09", goalRow(alex.id(), goals.create(alex.id(), semester, doneBy("Monday", 1))).get("due_on"));
    assertEquals("2026-11-15", goalRow(alex.id(), goals.create(alex.id(), semester, doneBy("Sunday", 7))).get("due_on"));
    for (int wrong : List.of(0, 8)) {
      assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, doneBy("Study", wrong))), "" + wrong);
    }
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, new GoalService.NewGoal("Study", "DONE", null, null, null, null, null))));
  }

  @Test
  void aWeekHoldsTwentyGoals() {
    var ids = IntStream.rangeClosed(1, 20).mapToObj(i -> goals.create(alex.id(), semester, times("Goal " + i, 1))).toList();
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, times("One too many", 1))));
    goals.create(ben.id(), semester, times("Ben's own", 1)); // everyone has their own twenty
    goals.remove(alex.id(), ids.getFirst());
    goals.create(alex.id(), semester, times("Room again", 1));
  }

  @Test
  void colorsComeFromThePresetsAndTheIconIsOneEmoji() {
    var goal = goals.create(alex.id(), semester, new GoalService.NewGoal("Read", "HABIT", 3, null, null, "green", " \uD83D\uDCDA "));
    assertEquals("green", goalRow(alex.id(), goal).get("color"));
    assertEquals("\uD83D\uDCDA", goalRow(alex.id(), goal).get("emoji"));
    for (String emoji : List.of("\uD83C\uDFC3\u200D\u2642\uFE0F", "\uD83D\uDC4D\uD83C\uDFFD", "\u2764\uFE0F", "\uD83C\uDDFA\uD83C\uDDF8")) {
      assertEquals(emoji, GoalService.emojiFor(emoji), "joined, toned, presented and flag emoji are fine");
    }
    for (String text : List.of("ab", "7", "#", "\uD83D\uDCDA x", "<b>")) {
      assertEquals("INVALID_GOAL", code(() -> GoalService.emojiFor(text)), text);
    }
    assertEquals("INVALID_GOAL", code(() -> goals.create(alex.id(), semester, new GoalService.NewGoal("Read", "HABIT", 3, null, null, "#ff0000", null))));

    // Editing replaces the looks; empty removes them.
    goals.edit(alex.id(), goal, new GoalService.Edit("Read", 3, null, null, "", ""));
    assertNull(goalRow(alex.id(), goal).get("color"));
    assertNull(goalRow(alex.id(), goal).get("emoji"));
  }

  // ---------------------------------------------------------------- ticking

  @Test
  void boxesTickAndUntickInAnyOrderAndTwiceIsHarmless() {
    UUID work = goals.create(alex.id(), semester, times("Work out", 3));
    assertEquals(Map.of("done", 1, "completed", false), goals.tick(alex.id(), work, 3, true));
    assertEquals(Map.of("done", 1, "completed", false), goals.tick(alex.id(), work, 3, true));
    assertEquals(Map.of("done", 2, "completed", false), goals.tick(alex.id(), work, 1, true));
    assertEquals(List.of(1, 3), goalRow(alex.id(), work).get("boxes"));
    assertEquals(Map.of("done", 1, "completed", false), goals.tick(alex.id(), work, 3, false));
    assertEquals(Map.of("done", 1, "completed", false), goals.tick(alex.id(), work, 3, false));
    assertEquals(List.of(1), goalRow(alex.id(), work).get("boxes"));
    for (int wrong : List.of(0, 4)) assertEquals("INVALID_GOAL", code(() -> goals.tick(alex.id(), work, wrong, true)), "" + wrong);
  }

  @Test
  void fourteenBoxesKeepTheirOrder() {
    UUID water = goals.create(alex.id(), semester, times("Drink water", 14));
    for (int box = 14; box >= 1; box--) goals.tick(alex.id(), water, box, true);
    assertEquals(IntStream.rangeClosed(1, 14).boxed().toList(), goalRow(alex.id(), water).get("boxes")); // 2 before 10
    assertNotNull(goalRow(alex.id(), water).get("completed_at"));
  }

  @Test
  void everyBoxTickedCompletesTheGoalAndUntickingReopensIt() {
    UUID call = goals.create(alex.id(), semester, times("Call home", 2));
    goals.tick(alex.id(), call, 1, true);
    assertNull(goalRow(alex.id(), call).get("completed_at"));
    assertEquals(Map.of("done", 2, "completed", true), goals.tick(alex.id(), call, 2, true));
    assertNotNull(goalRow(alex.id(), call).get("completed_at"));
    assertEquals(1, feedKinds(ben).stream().filter("COMPLETED"::equals).count());
    UUID completed = (UUID) list(goals.home(ben.id(), semester), "feed").stream().filter(f -> f.get("kind").equals("COMPLETED")).findFirst().orElseThrow().get("id");
    goals.cheer(ben.id(), completed, true);

    assertEquals(Map.of("done", 1, "completed", false), goals.tick(alex.id(), call, 2, false));
    assertNull(goalRow(alex.id(), call).get("completed_at"));
    assertFalse(feedKinds(ben).contains("COMPLETED"), "it isn't completed any more, cheers or not");
    goals.tick(alex.id(), call, 2, true);
    assertEquals(1, feedKinds(ben).stream().filter("COMPLETED"::equals).count());
  }

  @Test
  void doneByCanStillBeTickedAfterItsDayUntilTheWeekEnds() {
    UUID study = goals.create(alex.id(), semester, doneBy("Finish studying", 2));
    database.clock().set("2026-11-14T18:00:00Z"); // Saturday; it was due Tuesday
    assertEquals("2026-11-10", goalRow(alex.id(), study).get("due_on"));
    assertEquals(Map.of("done", 1, "completed", true), goals.tick(alex.id(), study, 1, true));
    // One line in Activity, not "checked off" and "completed" for the same tap.
    assertEquals(List.of("COMPLETED", "CREATED"), feedKinds(ben));
  }

  // ---------------------------------------------------------------- weeks

  @Test
  void theWeekTurnsOverAtMidnightCentralOnSunday() {
    UUID work = goals.create(alex.id(), semester, times("Work out", 4));
    database.clock().set("2026-11-16T05:59:00Z"); // Sunday 11:59 pm in Texas, already Monday in UTC
    goals.tick(alex.id(), work, 1, true);
    assertEquals("2026-11-09", goals.home(alex.id(), semester).get("weekOf"));
    assertEquals(1, mine(alex).size());
    assertEquals(List.of(), weeks(alex));

    database.clock().set("2026-11-16T06:00:00Z"); // midnight
    assertEquals("2026-11-16", goals.home(alex.id(), semester).get("weekOf"));
    assertEquals(List.of(), mine(alex), "a new week starts empty");
    assertEquals(List.of(), list(goals.home(ben.id(), semester), "goals"));
    assertEquals(List.of(), goals.week(ben.id(), semester, alex.id()).get("goals"));
    assertEquals(List.of(Map.of("week_of", "2026-11-09", "done", 1, "total", 4)), weeks(alex));
    // What's over can't change.
    assertEquals("INVALID_GOAL", code(() -> goals.tick(alex.id(), work, 2, true)));
    assertEquals("INVALID_GOAL", code(() -> goals.tick(alex.id(), work, 1, false)));
    assertEquals("INVALID_GOAL", code(() -> goals.edit(alex.id(), work, new GoalService.Edit("Work out", 1, null, null, null, null))));
    assertEquals("INVALID_GOAL", code(() -> goals.remove(alex.id(), work)));
  }

  @Test
  void theWeeksTheClocksChangeStillRunMondayToSunday() {
    // Back an hour on Sunday 1 November 2026: that Sunday has 25 hours and ends at 06:00 UTC.
    database.clock().set("2026-10-26T05:00:00Z"); // Monday 00:00, summer time
    UUID fall = goals.create(alex.id(), semester, doneBy("Rake the yard", 7));
    assertEquals("2026-11-01", goalRow(alex.id(), fall).get("due_on"));
    database.clock().set("2026-11-02T05:30:00Z"); // Sunday 11:30 pm, winter time
    assertEquals("2026-10-26", goals.home(alex.id(), semester).get("weekOf"));
    goals.tick(alex.id(), fall, 1, true);
    database.clock().set("2026-11-02T06:00:00Z");
    assertEquals("2026-11-02", goals.home(alex.id(), semester).get("weekOf"));

    // Forward an hour on Sunday 14 March 2027: that Sunday has 23 hours and ends at 05:00 UTC.
    database.clock().set("2027-03-08T06:00:00Z"); // Monday 00:00, winter time
    UUID spring = goals.create(alex.id(), semester, doneBy("Plant the garden", 7));
    assertEquals("2027-03-14", goalRow(alex.id(), spring).get("due_on"));
    database.clock().set("2027-03-15T04:59:00Z"); // Sunday 11:59 pm, summer time
    goals.tick(alex.id(), spring, 1, true);
    database.clock().set("2027-03-15T05:00:00Z");
    assertEquals("2027-03-15", goals.home(alex.id(), semester).get("weekOf"));
    assertEquals(List.of("2027-03-08", "2026-10-26"), weeks(alex).stream().map(w -> w.get("week_of")).toList());
  }

  @Test
  void pastWeeksCountBoxesNewestFirstForTheirOwnerOnly() {
    UUID work = goals.create(alex.id(), semester, times("Work out", 4));
    UUID study = goals.create(alex.id(), semester, doneBy("Finish studying", 5));
    UUID secret = goals.create(alex.id(), semester, onlyMe("Journal", 5));
    UUID dropped = goals.create(alex.id(), semester, times("Dropped", 7));
    for (int box = 1; box <= 3; box++) goals.tick(alex.id(), work, box, true);
    goals.tick(alex.id(), study, 1, true);
    for (int box = 1; box <= 4; box++) goals.tick(alex.id(), secret, box, true);
    goals.remove(alex.id(), dropped);
    database.clock().set("2026-11-17T18:00:00Z");
    goals.create(alex.id(), semester, times("Read", 2));
    database.clock().set("2026-12-01T18:00:00Z"); // a week with no goals in between isn't listed
    assertEquals(List.of(Map.of("week_of", "2026-11-16", "done", 0, "total", 2), Map.of("week_of", "2026-11-09", "done", 8, "total", 10)), weeks(alex));

    assertEquals(List.of(), weeks(ben));
    assertEquals("GROUP_ACCESS", code(() -> goals.history(officer.id(), semester)), "no group, no history");
  }

  // ---------------------------------------------------------------- copy last week

  @Test
  void copyingBringsBackEverythingButTheTicks() {
    UUID work = inOrder(alex, new GoalService.NewGoal("Work out", "HABIT", 4, null, null, "green", "\uD83D\uDCAA"),
        new GoalService.NewGoal("Finish studying", "DONE", null, 2, "ONLY_ME", null, null)).getFirst();
    for (int box = 1; box <= 4; box++) goals.tick(alex.id(), work, box, true);
    assertEquals(0, goals.home(alex.id(), semester).get("copyable"));

    database.clock().set("2026-11-16T14:00:00Z"); // Monday
    assertEquals(2, goals.home(alex.id(), semester).get("copyable"));
    assertEquals(0, goals.home(ben.id(), semester).get("copyable"));
    assertEquals(2, goals.copyLastWeek(alex.id(), semester));

    assertEquals(List.of("Work out", "Finish studying"), titles(alex), "in last week's order");
    var first = mine(alex).getFirst();
    assertEquals(List.of("HABIT", 4, "green", "\uD83D\uDCAA", "GROUP", List.of()),
        Stream.of("kind", "target", "color", "emoji", "visibility", "boxes").map(first::get).toList());
    assertNull(first.get("completed_at"));
    var second = mine(alex).getLast();
    assertEquals("2026-11-17", second.get("due_on"), "the same weekday");
    assertEquals("ONLY_ME", second.get("visibility"));
    // Last week is as it was, and Activity isn't filled with copies.
    assertEquals(List.of(Map.of("week_of", "2026-11-09", "done", 4, "total", 5)), weeks(alex));
    assertEquals(1, feedKinds(ben).stream().filter("CREATED"::equals).count());
  }

  @Test
  void copyingTwiceAddsNothingTwice() {
    var last = inOrder(alex, times("Work out", 4), times("Read", 3), times("Pray", 7), times("Dropped", 2));
    UUID work = last.getFirst();
    goals.remove(alex.id(), last.getLast());
    database.clock().set("2026-11-16T14:00:00Z");
    goals.create(alex.id(), semester, times("read", 5)); // already set again by hand
    database.clock().set("2026-11-16T14:01:00Z");
    assertEquals(2, goals.copyLastWeek(alex.id(), semester));
    assertEquals(0, goals.copyLastWeek(alex.id(), semester));
    assertEquals(List.of("read", "Work out", "Pray"), titles(alex));

    // Renamed since: still the same copy. Removed, maybe by mistake: it can be copied again.
    var copies = mine(alex);
    goals.edit(alex.id(), (UUID) copies.get(1).get("id"), new GoalService.Edit("Lift", 3, null, null, null, null));
    assertEquals(0, goals.home(alex.id(), semester).get("copyable"));
    goals.remove(alex.id(), (UUID) copies.get(2).get("id"));
    assertEquals(1, goals.home(alex.id(), semester).get("copyable"));
    database.clock().set("2026-11-16T14:02:00Z");
    assertEquals(1, goals.copyLastWeek(alex.id(), semester));
    assertEquals(0, goals.copyLastWeek(alex.id(), semester));
    assertEquals(List.of("read", "Lift", "Pray"), titles(alex));
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM personal_goals WHERE copied_from = ?", Integer.class, work));
  }

  @Test
  void withNoLastWeekThereIsNothingToCopy() {
    assertEquals(0, goals.copyLastWeek(alex.id(), semester));
    oldGoal(alex, "Read 3 books", "COUNT", "TIMES", 3, 1, "GROUP"); // from before weekly goals: not last week's
    goals.create(alex.id(), semester, times("Work out", 4));
    database.clock().set("2026-11-24T18:00:00Z"); // two weeks on: the week before was empty
    assertEquals(0, goals.home(alex.id(), semester).get("copyable"));
    assertEquals(0, goals.copyLastWeek(alex.id(), semester));
    assertEquals("GROUP_ACCESS", code(() -> goals.copyLastWeek(officer.id(), semester)));
  }

  @Test
  void copyingStopsAtTwentyGoals() {
    for (int i = 1; i <= 5; i++) goals.create(alex.id(), semester, times("Last week " + i, 1));
    database.clock().set("2026-11-16T14:00:00Z");
    for (int i = 1; i <= 18; i++) goals.create(alex.id(), semester, times("This week " + i, 1));
    assertEquals(2, goals.copyLastWeek(alex.id(), semester));
    assertEquals("INVALID_GOAL", code(() -> goals.copyLastWeek(alex.id(), semester)), "says why the other three stay behind");
    assertEquals(20, mine(alex).size());
  }

  // ---------------------------------------------------------------- at the same moment

  /** Runs an action from several phones at once; an exception in any of them fails the test. */
  private static <T> List<T> atOnce(int times, java.util.concurrent.Callable<T> action) throws Exception {
    var start = new CountDownLatch(1);
    try (var phones = Executors.newFixedThreadPool(times)) {
      var taps = IntStream.range(0, times).mapToObj(i -> phones.submit(() -> {
        start.await();
        return action.call();
      })).toList();
      start.countDown();
      var results = new ArrayList<T>();
      for (var tap : taps) results.add(tap.get(20, TimeUnit.SECONDS));
      return results;
    }
  }

  @Test
  void twoCopiesAtOnceCopyOnce() throws Exception {
    for (int i = 1; i <= 3; i++) goals.create(alex.id(), semester, times("Goal " + i, i));
    database.clock().set("2026-11-16T14:00:00Z");
    var copied = atOnce(6, () -> goals.copyLastWeek(alex.id(), semester));
    assertEquals(List.of(0, 0, 0, 0, 0, 3), copied.stream().sorted().toList());
    assertEquals(3, mine(alex).size());
  }

  @Test
  void tapsOnTheSameBoxAtOnceTickItOnce() throws Exception {
    UUID work = goals.create(alex.id(), semester, times("Work out", 2));
    goals.tick(alex.id(), work, 1, true);
    for (var answer : atOnce(6, () -> goals.tick(alex.id(), work, 2, true))) assertEquals(Map.of("done", 2, "completed", true), answer);
    assertEquals(List.of(1, 2), goalRow(alex.id(), work).get("boxes"));
    assertEquals(1, feedKinds(ben).stream().filter("COMPLETED"::equals).count());
    for (var answer : atOnce(6, () -> goals.tick(alex.id(), work, 2, false))) assertEquals(Map.of("done", 1, "completed", false), answer);
    assertEquals(List.of(1), goalRow(alex.id(), work).get("boxes"));
    assertFalse(feedKinds(ben).contains("COMPLETED"));
  }

  @Test
  void goalsAddedAtOnceStopAtTwenty() throws Exception {
    for (int i = 1; i <= 18; i++) goals.create(alex.id(), semester, times("Goal " + i, 1));
    var answers = atOnce(6, () -> status(() -> goals.create(alex.id(), semester, times("Rush", 1))));
    assertEquals(List.of(200, 200, 422, 422, 422, 422), answers.stream().sorted().toList());
    assertEquals(20, mine(alex).size());
  }

  // ---------------------------------------------------------------- the previous frontend, right after a deploy

  @Test
  void thePreviousFrontendIsToldToReopenAndItsGroupScreenStillLoads() throws Exception {
    var access = database.bean(MemberAccess.class);
    var mvc = MockMvcBuilders.standaloneSetup(new RetiredGoals(),
            new GoalController(access, goals, database.bean(PlacementService.class), database.bean(PlatformTransactionManager.class)))
        .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).setControllerAdvice(new ApiErrors()).build();
    var signedIn = user(alex);
    SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(signedIn, null, signedIn.getAuthorities()));
    try {
      UUID work = goals.create(alex.id(), semester, times("Work out", 4));
      goals.tick(alex.id(), work, 1, true);
      // Everything its cards read.
      var row = goalRow(alex.id(), work);
      assertEquals(List.of("TIMES", 1, 1, true), Stream.of("unit", "progress", "week_progress", "has_logs").map(row::get).toList());

      String oldGoal = "{\"title\":\"Pray\",\"kind\":\"%s\",\"target\":5,\"dueOn\":null,\"unit\":\"MINUTES\",\"visibility\":\"GROUP\",\"color\":null,\"emoji\":null}";
      var calls = List.of(get("/api/group/" + semester + "/tracker"), get("/api/group/" + semester + "/tracker?member=" + ben.id()),
          get("/api/group/" + semester + "/archived"),
          post("/api/group/goals/" + work + "/log").content("{\"amount\":1,\"note\":null}"),
          post("/api/group/goals/" + work + "/complete").content("{\"on\":true}"),
          post("/api/group/goals/" + work + "/archive").content("{\"on\":true}"),
          post("/api/group/" + semester + "/goals").content(oldGoal.formatted("HABIT")), // not "5 times"
          post("/api/group/" + semester + "/goals").content(oldGoal.formatted("COUNT")),
          post("/api/group/goals/" + work).content(oldGoal.formatted("HABIT")));
      for (var call : calls) {
        mvc.perform(call.contentType(MediaType.APPLICATION_JSON)).andExpect(MockMvcResultMatchers.status().isGone())
            .andExpect(jsonPath("$.message").value("One Army Points was updated. Close the app and open it again."));
      }
      assertEquals(List.of("Work out"), titles(alex));
      assertEquals(List.of(1), goalRow(alex.id(), work).get("boxes"));
    } finally {
      SecurityContextHolder.clearContext();
    }
  }

  // ---------------------------------------------------------------- changing and removing

  @Test
  void editingKeepsTheTicksAndRemovingKeepsTheRow() {
    UUID work = goals.create(alex.id(), semester, times("Work out", 5));
    goals.tick(alex.id(), work, 2, true);
    goals.tick(alex.id(), work, 5, true);
    goals.edit(alex.id(), work, new GoalService.Edit("Lift", 3, null, null, null, null));
    assertEquals("Lift", goalRow(alex.id(), work).get("title"));
    assertEquals(List.of(1, 2), goalRow(alex.id(), work).get("boxes"), "the tick on box 5 moved to an empty one");
    assertEquals("INVALID_GOAL", code(() -> goals.edit(alex.id(), work, new GoalService.Edit("Lift", 1, null, null, null, null))));
    goals.edit(alex.id(), work, new GoalService.Edit("Lift", 2, null, null, null, null));
    assertNotNull(goalRow(alex.id(), work).get("completed_at"), "both boxes are ticked now");
    goals.edit(alex.id(), work, new GoalService.Edit("Lift", 4, null, null, null, null));
    assertNull(goalRow(alex.id(), work).get("completed_at"));

    UUID study = goals.create(alex.id(), semester, doneBy("Study", 3));
    goals.edit(alex.id(), study, new GoalService.Edit("Study", null, 5, null, null, null));
    assertEquals("2026-11-13", goalRow(alex.id(), study).get("due_on"));

    goals.remove(alex.id(), work);
    assertEquals(List.of("Study"), titles(alex));
    assertTrue(list(goals.home(ben.id(), semester), "feed").stream().noneMatch(f -> f.get("goal_id").equals(work)), "its activity leaves the feed too");
    assertEquals("INVALID_GOAL", code(() -> goals.tick(alex.id(), work, 4, true)));
    assertEquals("INVALID_GOAL", code(() -> goals.comment(ben.id(), work, new GoalService.Comment("Hi"))));
    assertEquals(2, database.db().queryForObject("SELECT count(*) FROM goal_updates WHERE goal_id = ? AND box IS NOT NULL", Integer.class, work));
  }

  // ---------------------------------------------------------------- the group

  @Test
  void theFeedShowsTicksCommentsAndCheers() {
    UUID work = goals.create(alex.id(), semester, times("Work out", 3));
    database.clock().set("2026-11-10T18:01:00Z");
    goals.tick(alex.id(), work, 1, true);
    database.clock().set("2026-11-10T18:02:00Z");
    goals.comment(ben.id(), work, new GoalService.Comment(" Nice work "));

    var feed = list(goals.home(ben.id(), semester), "feed");
    assertEquals(List.of("COMMENT", "PROGRESS", "CREATED"), feed.stream().map(f -> f.get("kind")).toList());
    var tick = feed.get(1);
    assertEquals(true, tick.get("ticked"));
    assertEquals(false, feed.getFirst().get("ticked"));
    assertEquals(1, tick.get("goal_progress"));
    assertEquals("Alex Member", tick.get("display_name"));
    assertEquals("Work out", tick.get("goal_title"));
    assertEquals("Nice work", feed.getFirst().get("body"));

    UUID update = (UUID) tick.get("id");
    goals.cheer(ben.id(), update, true);
    goals.cheer(ben.id(), update, true); // one cheer per member
    var afterCheer = list(goals.home(ben.id(), semester), "feed").get(1);
    assertEquals(1, afterCheer.get("cheers"));
    assertEquals(true, afterCheer.get("cheered"));
    assertEquals(false, list(goals.home(alex.id(), semester), "feed").get(1).get("cheered"));
    goals.cheer(ben.id(), update, false);
    assertEquals(0, list(goals.home(ben.id(), semester), "feed").get(1).get("cheers"));
    // Unticking a box takes a cheered tick out of Activity and leaves the comment.
    goals.cheer(ben.id(), update, true);
    goals.tick(alex.id(), work, 1, false);
    assertEquals(List.of("COMMENT", "CREATED"), feedKinds(ben));
  }

  @Test
  void onlyTheGroupSeesGoalsAndOnlyTheOwnerChangesThem() {
    UUID work = goals.create(alex.id(), semester, times("Work out", 3));
    goals.tick(alex.id(), work, 1, true);
    UUID update = (UUID) list(goals.home(alex.id(), semester), "feed").getFirst().get("id");

    // A teammate sees it and can encourage, but can't change it.
    assertEquals(1, list(goals.home(ben.id(), semester), "goals").size());
    assertEquals(false, goalRow(ben.id(), work).get("mine"));
    for (var stranger : List.of(ben, outsider, officer)) {
      assertEquals("GROUP_ACCESS", code(() -> goals.tick(stranger.id(), work, 2, true)));
      assertEquals("GROUP_ACCESS", code(() -> goals.edit(stranger.id(), work, new GoalService.Edit("Hacked", 3, null, null, null, null))));
      assertEquals("GROUP_ACCESS", code(() -> goals.remove(stranger.id(), work)));
      assertEquals("GROUP_ACCESS", code(() -> goals.hide(stranger.id(), work)));
    }

    // Another group and an officer outside the group see nothing and can do nothing.
    for (var stranger : List.of(outsider, officer)) {
      var home = goals.home(stranger.id(), semester);
      if (Boolean.TRUE.equals(home.get("assigned"))) {
        assertTrue(list(home, "goals").isEmpty());
        assertTrue(list(home, "feed").isEmpty());
      } else {
        assertFalse(home.containsKey("goals"));
      }
      assertEquals(403, status(() -> goals.comment(stranger.id(), work, new GoalService.Comment("hi"))));
      assertEquals(403, status(() -> goals.cheer(stranger.id(), update, true)));
    }
    assertEquals("GROUP_ACCESS", code(() -> goals.cheer(alex.id(), UUID.randomUUID(), true)));
  }

  @Test
  void onlyMeGoalsLeaveEveryGroupViewAndComeBackWhole() {
    var shared = goals.create(alex.id(), semester, times("Read", 3));
    var personal = goals.create(alex.id(), semester, times("Therapy homework", 3));
    goals.tick(alex.id(), personal, 1, true);
    goals.comment(ben.id(), personal, new GoalService.Comment("Proud of you"));
    UUID photo = UUID.randomUUID();
    database.db().update("INSERT INTO goal_photos (id, goal_id, member_id, image) VALUES (?, ?, ?, ?)", photo, personal, alex.id(), new byte[] {1});
    UUID update = (UUID) list(goals.home(alex.id(), semester), "feed").stream()
        .filter(f -> f.get("goal_id").equals(personal) && f.get("kind").equals("PROGRESS")).findFirst().orElseThrow().get("id");

    goals.edit(alex.id(), personal, new GoalService.Edit("Therapy homework", 3, null, "ONLY_ME", null, null));

    // A teammate sees neither the goal nor anything about it, and no count includes it.
    var bens = goals.home(ben.id(), semester);
    assertEquals(List.of(shared), list(bens, "goals").stream().map(g -> g.get("id")).toList());
    assertTrue(list(bens, "feed").stream().noneMatch(f -> f.get("goal_id").equals(personal)));
    assertEquals(List.of(shared), list(goals.week(ben.id(), semester, alex.id()), "goals").stream().map(g -> g.get("id")).toList());
    var leadership = new LeadershipController(database.db(), database.bean(MemberAccess.class), database.bean(PhotoProcessor.class),
        database.bean(PlacementService.class));

    var alexInBensStrip = list(bens, "members").stream().filter(m -> m.get("id").equals(alex.id())).findFirst().orElseThrow();
    assertNotNull(alexInBensStrip.get("last_activity"), "from the shared goal");
    assertEquals(shared, ((Map<?, ?>) goals.week(ben.id(), semester, alex.id()).get("latest")).get("goal_id"));

    // Asking for it directly is the same as asking for a goal that doesn't exist.
    assertEquals(404, status(() -> goals.comment(ben.id(), personal, new GoalService.Comment("hi"))));
    assertEquals(404, status(() -> goals.cheer(ben.id(), update, true)));
    assertEquals(404, status(() -> goals.tick(ben.id(), personal, 2, true)));
    assertEquals(404, status(() -> goals.hide(ben.id(), personal)));
    assertEquals(404, status(() -> leadership.photos(user(ben), personal)));
    assertEquals(404, status(() -> leadership.photo(user(ben), photo)));
    assertEquals("GROUP_ACCESS", code(() -> goals.comment(outsider.id(), personal, new GoalService.Comment("hi")))); // outside the group: as before

    // Its owner still has all of it, outside the group feed.
    var alexs = goals.home(alex.id(), semester);
    assertEquals("ONLY_ME", goalRow(alex.id(), personal).get("visibility"));
    assertTrue(list(alexs, "feed").stream().noneMatch(f -> f.get("goal_id").equals(personal)));
    assertEquals(1, ((List<?>) leadership.photos(user(alex), personal)).size());
    goals.tick(alex.id(), personal, 2, true);

    // Shown again, nothing is lost: the ticks, the photo and Ben's earlier comment come back with it.
    goals.edit(alex.id(), personal, new GoalService.Edit("Therapy homework", 3, null, "GROUP", null, null));
    var feed = list(goals.home(ben.id(), semester), "feed").stream().filter(f -> f.get("goal_id").equals(personal)).map(f -> (String) f.get("kind")).sorted().toList();
    assertEquals(List.of("COMMENT", "CREATED", "PROGRESS", "PROGRESS"), feed);
    assertEquals(1, goalRow(ben.id(), personal).get("photo_count"));
    goals.cheer(ben.id(), update, true);
  }

  /** T31: a teammate's week, for the same group only, without their Only me goals or news. */
  @Test
  void teammatesOpenEachOthersWeekAndNoOneElseCan() {
    var run = goals.create(ben.id(), semester, new GoalService.NewGoal("Run", "HABIT", 3, null, null, "green", "🏃"));
    var journal = goals.create(ben.id(), semester, onlyMe("Journal", 3));
    goals.tick(ben.id(), journal, 1, true);
    database.clock().set("2026-11-10T19:00:00Z");
    goals.tick(ben.id(), run, 1, true);
    database.clock().set("2026-11-10T20:00:00Z");
    goals.tick(ben.id(), journal, 2, true);
    goals.comment(ben.id(), run, new GoalService.Comment("Shin splints, taking it easy")); // conversation, not news
    goals.create(alex.id(), semester, times("Read", 3));

    // Alex sees who Ben is, his shared goals this week, and his latest news to cheer.
    var week = goals.week(alex.id(), semester, ben.id());
    assertEquals("Ben Hardy", ((Map<?, ?>) week.get("member")).get("display_name"));
    assertEquals(List.of(run), list(week, "goals").stream().map(g -> g.get("id")).toList());
    assertEquals(List.of(1), list(week, "goals").getFirst().get("boxes"));
    var latest = (Map<?, ?>) week.get("latest");
    assertEquals(run, latest.get("goal_id"), "not the later Only me tick");
    assertEquals(0, latest.get("cheers"));
    goals.cheer(alex.id(), (UUID) latest.get("id"), true);
    latest = (Map<?, ?>) goals.week(alex.id(), semester, ben.id()).get("latest");
    assertEquals(1, latest.get("cheers"));
    assertEquals(true, latest.get("cheered"));

    // The strip's dot: when Ben last had news the group can see (his Only me tick at 20:00 doesn't count).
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
    assertNull(goals.week(alex.id(), semester, quiet.id()).get("latest"));
    assertEquals(List.of(), goals.week(alex.id(), semester, quiet.id()).get("goals"));
  }

  // ---------------------------------------------------------------- goals from before weekly goals

  @Test
  void earlierGoalsAreTheirOwnersToReadAndHideAndNothingElse() {
    UUID books = oldGoal(alex, "Read 3 books", "COUNT", "TIMES", 3, 1, "GROUP");
    UUID miles = oldGoal(alex, "Run", "HABIT", "MILES", 100, 31, "ONLY_ME");
    database.db().update("INSERT INTO goal_updates (id, goal_id, member_id, kind, delta, body) VALUES (?, ?, ?, 'PROGRESS', 1, 'Finished Dune')", UUID.randomUUID(), books, alex.id());

    assertEquals(List.of(), mine(alex), "this week's screen is this week's goals");
    assertEquals(List.of(), list(goals.home(ben.id(), semester), "goals"));
    var earlier = list(goals.history(alex.id(), semester), "earlier");
    assertEquals(Map.of(books, 1, miles, 31), Map.of(earlier.get(0).get("id"), earlier.get(0).get("progress"), earlier.get(1).get("id"), earlier.get(1).get("progress")));
    assertEquals(List.of(), list(goals.history(ben.id(), semester), "earlier"));
    // What was logged stays in Activity, in the words it had.
    var log = list(goals.home(ben.id(), semester), "feed").getFirst();
    assertEquals("Finished Dune", log.get("body"));
    assertEquals(false, log.get("ticked"));

    assertEquals("INVALID_GOAL", code(() -> goals.tick(alex.id(), books, 1, true)));
    assertEquals("INVALID_GOAL", code(() -> goals.edit(alex.id(), books, new GoalService.Edit("Read", 3, null, null, null, null))));
    assertEquals("INVALID_GOAL", code(() -> goals.remove(alex.id(), books)));
    goals.hide(alex.id(), books);
    assertEquals(List.of(), list(goals.home(ben.id(), semester), "feed"));
    assertTrue(list(goals.history(alex.id(), semester), "earlier").stream().allMatch(g -> g.get("visibility").equals("ONLY_ME")));
  }

  @Test
  void theMigrationLeavesOldGoalsAloneAndThePreviousReleaseKeepsWorking() {
    var db = database.db();
    var config = Flyway.configure().dataSource(database.bean(DataSource.class)).schemas("weekly_upgrade");
    config.target("52").load().migrate();
    UUID member = UUID.randomUUID(), term = UUID.randomUUID(), team = UUID.randomUUID(), goal = UUID.randomUUID();
    db.update("INSERT INTO weekly_upgrade.members (id, email, display_name) VALUES (?, 'legacy@example.com', 'Legacy')", member);
    db.update("INSERT INTO weekly_upgrade.semesters (id, name) VALUES (?, 'Fall')", term);
    db.update("INSERT INTO weekly_upgrade.leadership_groups (id, semester_id, name) VALUES (?, ?, 'Oak')", team, term);
    // The previous release's own inserts, before and after the migration.
    String insert = """
        INSERT INTO weekly_upgrade.personal_goals (id, group_id, member_id, title, kind, target, due_on, unit, visibility, color, emoji)
        VALUES (?, ?, ?, 'Run', 'HABIT', 100, NULL, 'MILES', 'GROUP', 'green', NULL)""";
    String log = "INSERT INTO weekly_upgrade.goal_updates (id, goal_id, member_id, body, kind, delta) VALUES (?, ?, ?, 'River trail', 'PROGRESS', 31)";
    // The history triggers name their tables without a schema, so they need this one first.
    var tx = new TransactionTemplate(database.bean(PlatformTransactionManager.class));
    tx.executeWithoutResult(t -> {
      db.execute("SET LOCAL search_path TO weekly_upgrade");
      db.update(insert, goal, team, member);
      db.update(log, UUID.randomUUID(), goal, member);
    });
    var goalBefore = db.queryForMap("SELECT * FROM weekly_upgrade.personal_goals");
    var logBefore = db.queryForMap("SELECT * FROM weekly_upgrade.goal_updates");
    var targetsBefore = db.queryForList("SELECT * FROM weekly_upgrade.goal_targets");

    config.target("54").load().migrate();
    var goalAfter = db.queryForMap("SELECT * FROM weekly_upgrade.personal_goals");
    var logAfter = db.queryForMap("SELECT * FROM weekly_upgrade.goal_updates");
    assertNull(goalAfter.remove("week_of"));
    assertNull(goalAfter.remove("copied_from"));
    assertNull(logAfter.remove("box"));
    assertEquals(goalBefore, goalAfter);
    assertEquals(logBefore, logAfter);
    assertEquals(targetsBefore, db.queryForList("SELECT * FROM weekly_upgrade.goal_targets"));

    UUID later = UUID.randomUUID();
    tx.executeWithoutResult(t -> {
      db.execute("SET LOCAL search_path TO weekly_upgrade");
      db.update(insert, later, team, member);
      db.update(log, UUID.randomUUID(), later, member);
      db.update(log, UUID.randomUUID(), later, member); // logs without a box never clash
    });
    assertEquals(3, db.queryForObject("SELECT count(*) FROM weekly_upgrade.goal_updates", Integer.class));
  }
}
