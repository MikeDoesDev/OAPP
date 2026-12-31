package org.orgpoints.group;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.Alumni;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.ApiException;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** The two kinds of challenge that can be published (T43): "Everyone does it" and "Group total". */
class ChallengeKindsTest {
  static TestDatabase database;

  /** The first challenge week: Tuesday 12 January 2027 to Monday 18 January. */
  static final LocalDate TUESDAY = LocalDate.of(2027, 1, 12);
  static final LocalDate MONDAY = TUESDAY.plusDays(6);

  ChallengeService challenges;
  UUID semester;
  UUID groupA;
  UUID groupB;
  MemberAccess.Member lead;
  MemberAccess.Member alex;
  MemberAccess.Member blake;
  MemberAccess.Member casey;

  @BeforeAll
  static void start() throws Exception {
    database = TestDatabase.start();
  }

  @AfterAll
  static void stop() throws Exception {
    database.close();
  }

  /** Group A is Alex and Blake, Group B is Casey, and the Leadership Officer is in no group. It's Tuesday noon. */
  @BeforeEach
  void seed() {
    database.reset();
    database.clock().set("2027-01-12T18:00:00Z");
    challenges = database.bean(ChallengeService.class);
    semester = database.semester("Spring 2027", "2027-01-11", "2027-05-04");
    lead = database.member("Lee Leader", "member");
    database.db().update("INSERT INTO leadership_officers (member_id, semester_id) VALUES (?, ?)", lead.id(), semester);
    alex = database.member("Alex Member", "member");
    blake = database.member("Blake Member", "member");
    casey = database.member("Casey Member", "member");
    groupA = group("Group A", alex, blake);
    groupB = group("Group B", casey);
  }

  private UUID group(String name, MemberAccess.Member... members) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, ?)", id, semester, name);
    for (var m : members) join(id, m);
    return id;
  }

  private void join(UUID group, MemberAccess.Member member) {
    database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", group, semester, member.id());
  }

  private UUID publish(String format, String unit, String scoring, LocalDate start, LocalDate end) {
    return challenges.publish(lead.id(), semester, new ChallengeService.NewChallenge("Week 1", "What to do", format, unit, null, start, end, scoring));
  }

  private UUID everyone() {
    return publish("completion", null, null, TUESDAY, MONDAY);
  }

  private UUID total(String scoring) {
    return publish("count", "lb", scoring, TUESDAY, MONDAY);
  }

  private UUID log(MemberAccess.Member member, UUID challenge, String amount) {
    LocalDate today = challenges.today();
    return challenges.log(member.id(), challenge, new ChallengeService.NewLog(today, new BigDecimal(amount), null));
  }

  private Map<String, Object> standing(UUID challenge, String group) {
    return challenges.standings(alex.id(), challenge).stream().filter(r -> group.equals(r.get("name"))).findFirst().orElseThrow();
  }

  /** "2 of 5" for a group: how many are done, of how many. */
  private String done(UUID challenge, String group) {
    var row = standing(challenge, group);
    return row.get("completed") + " of " + row.get("participants");
  }

  private static void assertNumber(String expected, Object actual) {
    assertEquals(0, new BigDecimal(expected).compareTo(new BigDecimal(actual.toString())), () -> "expected " + expected + " but was " + actual);
  }

  private static int code(Runnable action) {
    try {
      action.run();
      return 200;
    } catch (ApiException e) {
      return e.status.value();
    }
  }

  private int count(String sql, Object... args) {
    return database.db().queryForObject(sql, Integer.class, args);
  }

  // ---------------------------------------------------------------- publishing

  @Test
  void onlyChallengeLeadsPublish() {
    assertEquals(403, code(() -> challenges.publish(alex.id(), semester,
        new ChallengeService.NewChallenge("Murph", "Run", "completion", null, null, TUESDAY, MONDAY, null))));
    var plainOfficer = database.member("Olivia Officer", "officer");
    assertEquals(403, code(() -> challenges.publish(plainOfficer.id(), semester,
        new ChallengeService.NewChallenge("Murph", "Run", "completion", null, null, TUESDAY, MONDAY, null))), "being an officer isn't enough");
    database.db().update("INSERT INTO member_positions (member_id, position_key) VALUES (?, 'leadership')", plainOfficer.id());
    challenges.publish(plainOfficer.id(), semester, new ChallengeService.NewChallenge("Murph", "Run", "completion", null, null, TUESDAY, MONDAY, null));
    assertEquals(1, challenges.list(alex.id(), semester).size());
  }

  @Test
  void onlyTheTwoKindsCanBePublished() {
    for (String older : List.of("daily", "rounds", "distance", "juggling")) {
      assertEquals(400, code(() -> publish(older, null, null, TUESDAY, MONDAY)), older);
    }
    assertEquals(400, code(() -> publish("completion", null, "TOTAL", TUESDAY, MONDAY)), "a total of done is a head count");
    assertEquals(400, code(() -> publish("count", "lb", "CAPPED_AVERAGE", TUESDAY, MONDAY)));
    assertEquals(400, code(() -> publish("count", "lb", "FASTEST", TUESDAY, MONDAY)));
    assertEquals(400, code(() -> publish("count", "pounds lifted", null, TUESDAY, MONDAY)), "13 characters");
    assertEquals(400, code(() -> publish("count", "lb", null, MONDAY, TUESDAY)), "ends before it starts");
    assertEquals(400, code(() -> publish("count", "lb", null, TUESDAY.minusDays(7), TUESDAY.minusDays(1))), "already over");
    assertEquals(400, code(() -> publish("count", "lb", null, TUESDAY, TUESDAY.plusDays(120))), "121 days");
    assertEquals(0, count("SELECT count(*) FROM leadership_challenges"));
  }

  @Test
  void eachKindIsScoredItsOwnWayAndAGroupTotalHasNoTarget() {
    everyone();
    var row = challenges.list(alex.id(), semester).getFirst();
    assertEquals(List.of("completion", "CAPPED_AVERAGE", "active", true), List.of(row.get("format"), row.get("scoring"), row.get("status"), row.get("participating")));
    assertNumber("1", row.get("target"));

    database.db().update("DELETE FROM challenge_participants");
    database.db().update("DELETE FROM leadership_challenges");
    publish("count", "  miles ", null, TUESDAY, MONDAY);
    row = challenges.list(alex.id(), semester).getFirst();
    assertEquals(List.of("count", "TOTAL", "miles"), List.of(row.get("format"), row.get("scoring"), row.get("unit")));
    assertTrue(row.containsKey("target"));
    assertNull(row.get("target"));
  }

  @Test
  void publishingNeedsSomeoneActiveInAGroup() {
    database.db().update("UPDATE members SET active = false WHERE id IN (?, ?, ?)", alex.id(), blake.id(), casey.id());
    assertEquals(409, code(this::everyone));
    assertEquals(0, count("SELECT count(*) FROM leadership_challenges"), "nothing half-published");
  }

  // ---------------------------------------------------------------- done and undo

  @Test
  void doneCountsTowardTheGroupAndUndoTakesItBack() {
    UUID murph = everyone();
    assertEquals("0 of 2", done(murph, "Group A"));
    challenges.done(alex.id(), murph, true);
    assertEquals("1 of 2", done(murph, "Group A"));
    assertNumber("50", standing(murph, "Group A").get("score"));
    assertNumber("1", challenges.list(alex.id(), semester).getFirst().get("my_progress"));
    challenges.done(alex.id(), murph, true);
    assertEquals("1 of 2", done(murph, "Group A"), "twice counts once");

    challenges.done(alex.id(), murph, false);
    challenges.done(alex.id(), murph, false);
    assertEquals("0 of 2", done(murph, "Group A"));
    assertTrue(challenges.groupLogs(blake.id(), murph).isEmpty(), "an undone tap leaves nothing behind");
    assertEquals(0, count("SELECT count(*) FROM leadership_audit WHERE action = 'remove_entry'"));
    challenges.done(alex.id(), murph, true);
    assertEquals("1 of 2", done(murph, "Group A"));
  }

  /** Runs an action from several phones at once; an exception in any of them fails the test. */
  private static void atOnce(int times, java.util.function.IntConsumer action) throws Exception {
    var start = new CountDownLatch(1);
    try (var phones = Executors.newFixedThreadPool(times)) {
      var taps = IntStream.range(0, times).mapToObj(i -> phones.submit(() -> {
        start.await();
        action.accept(i);
        return null;
      })).toList();
      start.countDown();
      for (var tap : taps) tap.get(20, TimeUnit.SECONDS);
    }
  }

  @Test
  void tapsAtTheSameMomentCountOnce() throws Exception {
    UUID murph = everyone();
    atOnce(6, i -> challenges.done(alex.id(), murph, true));
    assertEquals(1, count("SELECT count(*) FROM challenge_logs WHERE challenge_id = ?", murph));
    atOnce(6, i -> challenges.done(alex.id(), murph, false));
    assertEquals(0, count("SELECT count(*) FROM challenge_logs WHERE challenge_id = ?", murph));
    atOnce(6, i -> challenges.done(alex.id(), murph, i % 2 == 0));
    assertTrue(count("SELECT count(*) FROM challenge_logs WHERE challenge_id = ?", murph) <= 1);
  }

  @Test
  void onlyThePeopleInTheChallengeCanMarkItDone() {
    UUID murph = everyone();
    assertEquals(403, code(() -> challenges.done(lead.id(), murph, true)), "publishing it doesn't put you in it");
    assertEquals(403, code(() -> challenges.done(alex.id(), UUID.randomUUID(), true)));
    assertEquals(409, code(() -> challenges.done(alex.id(), total(null), true)), "amounts are logged");
  }

  @Test
  void aLeadershipOfficersRemovalKeepsTheReasonAndTheMemberCanStillDoIt() {
    UUID murph = everyone();
    challenges.done(alex.id(), murph, true);
    UUID mark = (UUID) challenges.review(lead.id(), murph).getFirst().get("id");
    challenges.remove(lead.id(), mark, "Wrong challenge");
    assertEquals("0 of 2", done(murph, "Group A"));
    challenges.done(alex.id(), murph, false);
    assertEquals(List.of("Wrong challenge"), challenges.groupLogs(blake.id(), murph).stream().map(r -> r.get("void_reason")).toList(),
        "undo doesn't erase a removal");
    challenges.done(alex.id(), murph, true);
    assertEquals("1 of 2", done(murph, "Group A"));
  }

  @Test
  void everyoneDoesItTakesNoPhotosAndUndoClearsOneFromBefore() throws Exception {
    var image = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(20, 20, BufferedImage.TYPE_INT_RGB), "png", image);
    UUID murph = everyone();
    challenges.done(alex.id(), murph, true);
    UUID mark = (UUID) challenges.groupLogs(alex.id(), murph).getFirst().get("id");
    assertEquals(409, code(() -> challenges.attachPhoto(alex.id(), mark, image.toByteArray())));

    UUID photo = UUID.randomUUID();
    database.db().update("INSERT INTO challenge_log_photos (id, log_id, member_id, image) VALUES (?, ?, ?, ?)", photo, mark, alex.id(), image.toByteArray());
    assertNotNull(challenges.photo(blake.id(), photo), "one from before stays visible to the group");
    challenges.done(alex.id(), murph, false);
    assertEquals(0, count("SELECT count(*) FROM challenge_log_photos"));

    UUID lift = total(null);
    assertNotNull(challenges.attachPhoto(alex.id(), log(alex, lift, "100"), image.toByteArray()), "a group total still takes them");
  }

  // ---------------------------------------------------------------- the deadline

  /** Open from the first second of the first day to the last second of the last one, Central Time. */
  private void openOnlyBetween(LocalDate first, String opens, String closes) {
    database.clock().set(Instant.parse(opens).minusSeconds(1));
    UUID murph = publish("completion", null, null, first, first.plusDays(6));
    UUID lift = publish("count", "lb", null, first, first.plusDays(6));
    assertEquals(409, code(() -> challenges.done(alex.id(), murph, true)), "not started");

    database.clock().set(opens);
    challenges.done(alex.id(), murph, true);
    log(alex, lift, "100");

    database.clock().set(Instant.parse(closes).minusSeconds(1));
    challenges.done(alex.id(), murph, false);
    challenges.done(alex.id(), murph, true);
    log(alex, lift, "50");

    database.clock().set(closes);
    assertEquals(409, code(() -> challenges.done(blake.id(), murph, true)), "too late");
    assertEquals(409, code(() -> challenges.done(alex.id(), murph, false)), "undo stops at the deadline, too");
    assertEquals(409, code(() -> log(alex, lift, "1")));
    assertEquals("1 of 2", done(murph, "Group A"));
    assertNumber("150", standing(lift, "Group A").get("total"));
    assertEquals(List.of("past", "past"), challenges.list(alex.id(), semester).stream().map(c -> c.get("status")).toList());
  }

  @Test
  void theWeekEndsMondayNightCentral() {
    openOnlyBetween(TUESDAY, "2027-01-12T06:00:00Z", "2027-01-19T06:00:00Z");
  }

  @Test
  void theDeadlineHoldsWhenClocksGoForward() { // Sunday 14 March 2027
    openOnlyBetween(LocalDate.of(2027, 3, 9), "2027-03-09T06:00:00Z", "2027-03-16T05:00:00Z");
  }

  @Test
  void theDeadlineHoldsWhenClocksGoBack() { // Sunday 1 November 2026
    openOnlyBetween(LocalDate.of(2026, 10, 27), "2026-10-27T05:00:00Z", "2026-11-03T06:00:00Z");
  }

  // ---------------------------------------------------------------- standings

  @Test
  void theShareDoneRanksGroupsOfDifferentSizes() {
    var dana = database.member("Dana Member", "member");
    var eli = database.member("Eli Member", "member");
    group("Group C", dana, eli, database.member("Finn Member", "member"));
    group("Empty group");
    UUID murph = everyone();
    for (var m : List.of(casey, dana, eli)) challenges.done(m.id(), murph, true);
    var rows = challenges.standings(alex.id(), murph);
    assertEquals(List.of("Group B", "Group C", "Group A"), rows.stream().map(r -> r.get("name")).toList(),
        "1 of 1 beats 2 of 3 beats 0 of 2, and an empty group isn't listed");
    assertNumber("66.7", rows.get(1).get("score"));
  }

  @Test
  void tiesAreInOrderOfName() {
    UUID murph = everyone();
    for (var m : List.of(casey, alex, blake)) challenges.done(m.id(), murph, true);
    assertEquals(List.of("Group A", "Group B"), challenges.standings(casey.id(), murph).stream().map(r -> r.get("name")).toList());
  }

  @Test
  void aGroupTotalAddsUpWithDecimalsAndRanksEitherWay() {
    UUID byTotal = total("TOTAL");
    UUID perMember = total("PER_MEMBER");
    for (UUID c : List.of(byTotal, perMember)) {
      log(alex, c, "3.1");
      log(blake, c, "2.25");
      log(casey, c, "4");
    }
    assertEquals(400, code(() -> log(alex, byTotal, "1.234")), "two decimals at most");
    for (String wrong : List.of("100000.01", "0.001")) assertEquals(400, code(() -> log(alex, byTotal, wrong)), wrong);
    UUID limits = total(null);
    log(casey, limits, "0.01");
    assertNumber("0.01", standing(limits, "Group B").get("total"));
    log(casey, limits, "100000");
    assertNumber("100000.01", standing(limits, "Group B").get("total"));
    assertNumber("5.35", standing(byTotal, "Group A").get("total"));
    assertNumber("2.68", standing(byTotal, "Group A").get("per_member"));
    assertEquals("Group A", challenges.standings(alex.id(), byTotal).getFirst().get("name"));
    assertEquals("Group B", challenges.standings(alex.id(), perMember).getFirst().get("name"));
  }

  @Test
  void groupSizesAreTheActiveMembersWhenItWasPublished() {
    var graduated = database.member("Gabe Graduate", "member");
    join(groupA, graduated);
    database.db().update("UPDATE members SET active = false, alumni_since = '2026-12-20' WHERE id = ?", graduated.id());
    UUID murph = everyone();
    assertEquals("0 of 2", done(murph, "Group A"), "a graduate from last semester doesn't count");

    var late = database.member("Lane Late", "member");
    join(groupA, late);
    assertEquals(403, code(() -> challenges.done(late.id(), murph, true)), "joined after: in the next one");
    challenges.done(alex.id(), murph, true);
    database.db().update("UPDATE group_members SET group_id = ? WHERE member_id = ?", groupB, alex.id());
    database.bean(Alumni.class).graduate(lead, List.of(blake.id()));
    assertEquals("1 of 2", done(murph, "Group A"), "moving or leaving doesn't change this challenge");
    assertEquals("0 of 1", done(murph, "Group B"));
  }

  @Test
  void aGroupWithOnlyGraduatesAndInactiveMembersIsLeftOut() {
    var gone = database.member("Ian Inactive", "member");
    join(groupA, gone);
    database.db().update("UPDATE members SET active = false WHERE id = ?", gone.id());
    database.db().update("UPDATE members SET active = false, alumni_since = '2026-12-20' WHERE id = ?", casey.id());
    UUID murph = everyone();
    assertEquals(List.of("Group A"), challenges.standings(alex.id(), murph).stream().map(r -> r.get("name")).toList());
    assertEquals("0 of 2", done(murph, "Group A"));
  }

  // ---------------------------------------------------------------- who sees what

  @Test
  void onlyTheGroupSeesWhoIsDone() {
    UUID murph = everyone();
    challenges.done(alex.id(), murph, true);
    challenges.done(casey.id(), murph, true);
    assertEquals(List.of("Alex Member"), challenges.groupLogs(blake.id(), murph).stream().map(r -> r.get("display_name")).toList());
    assertEquals(List.of("Casey Member"), challenges.groupLogs(casey.id(), murph).stream().map(r -> r.get("display_name")).toList());
    assertEquals(403, code(() -> challenges.groupLogs(lead.id(), murph)), "not even the officer, outside the review table");
    assertEquals(403, code(() -> challenges.review(alex.id(), murph)));

    for (var viewer : List.of(alex, casey, lead)) {
      String seen = challenges.standings(viewer.id(), murph) + " " + challenges.list(viewer.id(), semester);
      for (var m : List.of(alex, blake, casey)) assertFalse(seen.contains(m.displayName()), "groups are ranked, members never are (D14)");
    }
    assertNull(standing(murph, "Group B").get("you"));
  }

  // ---------------------------------------------------------------- over HTTP, and the previous frontend after a deploy

  private static DefaultOidcUser user(MemberAccess.Member member) {
    String email = member.displayName().toLowerCase().replace(' ', '.') + "@example.com";
    var token = new OidcIdToken("test", Instant.now(), Instant.now().plusSeconds(300), Map.of("sub", email, "email", email, "email_verified", true));
    return new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")), token);
  }

  @Test
  void theEndpointsAnswerAndThePreviousFrontendIsToldToReopen() throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new RetiredChallenges(),
            new ChallengeController(challenges, database.bean(LeadershipOfficers.class), database.bean(MemberAccess.class)))
        .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).setControllerAdvice(new ApiErrors()).build();
    var signedIn = user(lead);
    join(groupB, lead);
    SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(signedIn, null, signedIn.getAuthorities()));
    try {
      String form = "{\"title\":\"Murph\",\"instructions\":\"Run\",\"format\":\"%s\",\"scoring\":null,\"unit\":null,%s\"startsOn\":\"2027-01-12\",\"endsOn\":\"2027-01-18\"}";
      var publish = "/api/leadership/" + semester + "/challenges";
      for (String format : List.of("rounds", "daily", "count", "distance", "completion")) { // its form always sends a target
        mvc.perform(post(publish).contentType(MediaType.APPLICATION_JSON).content(form.formatted(format, "\"target\":1,"))).andExpect(status().isGone())
            .andExpect(jsonPath("$.message").value("One Army Points was updated. Close the app and open it again."));
      }
      mvc.perform(get("/api/leadership/" + semester + "/results")).andExpect(status().isGone());
      assertTrue(challenges.list(alex.id(), semester).isEmpty());

      mvc.perform(post(publish).contentType(MediaType.APPLICATION_JSON).content(form.formatted("completion", ""))).andExpect(status().isOk());
      UUID murph = (UUID) challenges.list(alex.id(), semester).getFirst().get("id");
      var done = "/api/leadership/challenges/" + murph + "/done";
      mvc.perform(post(done).contentType(MediaType.APPLICATION_JSON).content("{\"on\":true}")).andExpect(status().isOk()).andExpect(jsonPath("$.done").value(true));
      assertEquals("1 of 2", done(murph, "Group B"));
      mvc.perform(post(done).contentType(MediaType.APPLICATION_JSON).content("{}")).andExpect(status().isUnprocessableEntity());
      mvc.perform(post(done).contentType(MediaType.APPLICATION_JSON).content("{\"on\":false}")).andExpect(status().isOk());

      // The previous frontend marks a completion challenge by logging it.
      mvc.perform(post("/api/leadership/challenges/" + murph + "/logs").contentType(MediaType.APPLICATION_JSON)
          .content("{\"entryDate\":\"2027-01-12\",\"amount\":null,\"note\":null}")).andExpect(status().isOk());
      assertEquals("1 of 2", done(murph, "Group B"));
    } finally {
      SecurityContextHolder.clearContext();
    }
  }
}
