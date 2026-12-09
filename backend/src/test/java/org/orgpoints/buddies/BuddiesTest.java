package org.orgpoints.buddies;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.notifications.NotificationService;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiErrors;

/**
 * Accountability buddies (T27, docs/decisions.md D19): both members agree, only the pair sees each other's progress,
 * alumni never take part, one check-in a day per pair, and nothing answers while the switch is off.
 */
class BuddiesTest {
  private static final JsonMapper JSON = JsonMapper.builder().build();
  static TestDatabase database;
  MockMvc mvc;
  UUID semester;
  MemberAccess.Member ana, ben, cal, officer, alumnus;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }
  @AfterEach void signOut() { SecurityContextHolder.clearContext(); }

  @BeforeEach void setUp() {
    database.reset();
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-12");
    ana = database.member("Ana Able", "member");
    ben = database.member("Ben Bold", "member");
    cal = database.member("Cal Calm", "member");
    officer = database.member("Olive Officer", "officer");
    alumnus = database.member("Al Alumnus", "member");
    database.db().update("UPDATE members SET active = false, alumni_since = now() WHERE id = ?", alumnus.id());
    var controller = new BuddyController(database.bean(Buddies.class), database.bean(MemberAccess.class));
    mvc = MockMvcBuilders.standaloneSetup(controller)
        .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
        .setControllerAdvice(new ApiErrors()).build();
    turn("EVERYONE");
  }

  private void turn(String mode) {
    database.db().update("""
        INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value""",
        Settings.BUDDIES, mode);
  }

  private void signInAs(MemberAccess.Member member) {
    String email = member.displayName().toLowerCase().replace(' ', '.') + "@example.com";
    var now = Instant.now();
    var token = new OidcIdToken("test", now, now.plusSeconds(300),
        Map.of("sub", member.id().toString(), "email", email, "email_verified", true));
    var user = new DefaultOidcUser(List.of(), token);
    SecurityContextHolder.getContext().setAuthentication(
        UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
  }

  private ResultActions get(MemberAccess.Member as, String path) throws Exception {
    signInAs(as);
    return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(path));
  }

  private ResultActions post(MemberAccess.Member as, String path, String body) throws Exception {
    signInAs(as);
    return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path)
        .contentType(MediaType.APPLICATION_JSON).content(body));
  }

  private JsonNode json(ResultActions result) throws Exception {
    return JSON.readTree(result.andReturn().getResponse().getContentAsString());
  }

  private ResultActions invite(MemberAccess.Member from, MemberAccess.Member to) throws Exception {
    return post(from, "/api/buddies/invite", "{\"semesterId\":\"" + semester + "\",\"memberId\":\"" + to.id() + "\"}");
  }

  private String invited(MemberAccess.Member from, MemberAccess.Member to) throws Exception {
    return json(invite(from, to).andExpect(status().isOk())).get("pairId").asString();
  }

  private JsonNode state(MemberAccess.Member as) throws Exception {
    return json(get(as, "/api/buddies?semesterId=" + semester).andExpect(status().isOk()));
  }

  private String paired(MemberAccess.Member a, MemberAccess.Member b) throws Exception {
    String pair = invited(a, b);
    post(b, "/api/buddies/" + pair + "/accept", "{}").andExpect(status().isOk());
    return pair;
  }

  private void event(String title, String category, int points, String opens) {
    UUID id = UUID.randomUUID();
    database.db().update("""
        INSERT INTO events (id, semester_id, title, category, points, opens_at, closes_at, token_hash, created_by)
        VALUES (?, ?, ?, ?, ?, ?::timestamptz, ?::timestamptz + interval '2 hours', ?, ?)""",
        id, semester, title, category, points, opens, opens, "token-" + id, officer.id());
  }

  private void attended(MemberAccess.Member member, String title) {
    database.db().update("""
        INSERT INTO attendance (id, member_id, event_id, semester_id, category, awarded_points)
        SELECT ?, ?, id, semester_id, category, points FROM events WHERE title = ?""", UUID.randomUUID(), member.id(), title);
  }

  @Test void inviteThenAcceptMakesAPairBothSee() throws Exception {
    String pair = invited(ana, ben);
    assertEquals(ben.id().toString(), state(ana).get("invited").get("member").get("id").asString());
    var incoming = state(ben).get("invitations");
    assertEquals(1, incoming.size());
    assertEquals("Ana Able", incoming.get(0).get("member").get("display_name").asString());

    post(ana, "/api/buddies/" + pair + "/accept", "{}").andExpect(status().isForbidden());
    post(ben, "/api/buddies/" + pair + "/accept", "{}").andExpect(status().isOk());
    assertEquals("Ben Bold", state(ana).get("buddy").get("member").get("display_name").asString());
    assertEquals("Ana Able", state(ben).get("buddy").get("member").get("display_name").asString());
    assertTrue(state(ben).get("invitations").isEmpty());
    assertEquals(40, state(ana).get("alertPercent").asInt());
  }

  @Test void declineAndEndAreQuiet() throws Exception {
    String pair = invited(ana, ben);
    post(ben, "/api/buddies/" + pair + "/end", "{}").andExpect(status().isOk());
    assertTrue(state(ana).get("invited").isNull(), "a declined invitation just goes away");
    assertTrue(state(ana).get("buddy").isNull());

    pair = paired(ana, ben);
    post(ben, "/api/buddies/" + pair + "/end", "{}").andExpect(status().isOk());
    var seen = state(ana);
    assertTrue(seen.get("buddy").isNull(), "the other member sees no buddy");
    assertFalse(seen.toString().contains("removed"), "never told who ended it");
    get(ana, "/api/buddies/" + pair).andExpect(status().isNotFound());
    post(ana, "/api/buddies/" + pair + "/end", "{}").andExpect(status().isOk());

    paired(ana, ben); // either can start again after it ends
  }

  @Test void oneBuddyAndOneWaitingInvitationAtATime() throws Exception {
    invited(ana, ben);
    invite(ana, cal).andExpect(status().isConflict());
    invite(ben, ana).andExpect(status().isConflict());
    String calToBen = invited(cal, ben);
    post(ben, "/api/buddies/" + state(ben).get("invitations").get(0).get("pairId").asString() + "/accept", "{}")
        .andExpect(status().isOk());
    assertEquals("Ana Able", state(ben).get("buddy").get("member").get("display_name").asString());
    assertTrue(state(cal).get("invited").isNull(), "other invitations end when one is accepted");
    post(ben, "/api/buddies/" + calToBen + "/accept", "{}").andExpect(status().isNotFound());
    invite(cal, ben).andExpect(status().isConflict());
    invite(ana, ana).andExpect(status().isUnprocessableEntity());
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM buddy_pairs WHERE status = 'ACTIVE'", Integer.class));
  }

  @Test void onlyThePairSeesEachOthersProgress() throws Exception {
    event("Food bank", "Service", 2, "2026-11-12T23:00:00Z");
    event("Past shift", "Service", 2, "2026-11-01T23:00:00Z");
    event("Retreat", "Brotherhood", 3, "2026-11-13T23:00:00Z");
    attended(ben, "Past shift");
    database.db().update("""
        INSERT INTO point_requests (id, member_id, semester_id, kind, category, points, activity_date, description, status)
        VALUES (?, ?, ?, 'OTHER', 'Leadership', 1, DATE '2026-11-02', 'Secret leadership work', 'PENDING')""", UUID.randomUUID(), ben.id(), semester);
    String pair = paired(ana, ben);

    var view = json(get(ana, "/api/buddies/" + pair).andExpect(status().isOk()));
    assertEquals("Ben Bold", view.get("member").get("display_name").asString());
    assertEquals(2, view.get("categories").get("Service").get("earned").asInt());
    assertEquals(6, view.get("categories").get("Service").get("required").asInt());
    assertTrue(view.get("categories").get("Service").get("pace").has("status"));
    assertEquals(100, view.get("attendancePercent").asInt());
    var next = view.get("nextEvents");
    assertEquals(2, next.size());
    assertEquals("Food bank", next.get(0).get("title").asString());
    assertEquals("Retreat", next.get(1).get("title").asString());
    String text = view.toString();
    for (String hidden : List.of("pending", "Secret", "absence", "awarded_points", "location", "token")) {
      assertFalse(text.contains(hidden), hidden + " is never shown to a buddy");
    }

    get(cal, "/api/buddies/" + pair).andExpect(status().isForbidden());
    get(officer, "/api/buddies/" + pair).andExpect(status().isForbidden());
    post(cal, "/api/buddies/" + pair + "/check-in", "{}").andExpect(status().isForbidden());
    post(cal, "/api/buddies/" + pair + "/end", "{}").andExpect(status().isForbidden());
    post(cal, "/api/buddies/" + pair + "/accept", "{}").andExpect(status().isForbidden());
    get(ana, "/api/buddies/" + UUID.randomUUID()).andExpect(status().isNotFound());
  }

  @Test void alumniNeverTakePart() throws Exception {
    invite(ana, alumnus).andExpect(status().isUnprocessableEntity());
    var found = json(get(ana, "/api/buddies/search?q=A").andExpect(status().isOk()));
    assertEquals(0, found.size(), "two letters needed");
    found = json(get(ana, "/api/buddies/search?q=Alum").andExpect(status().isOk()));
    assertEquals(0, found.size(), "search leaves out alumni");
    found = json(get(ana, "/api/buddies/search?q=b").andExpect(status().isOk()));
    assertEquals(0, found.size());
    found = json(get(ana, "/api/buddies/search?q=Ab").andExpect(status().isOk()));
    assertEquals(0, found.size(), "search leaves out the caller");
    // AlumniGate refuses /api/buddies before it gets here; the service refuses too.
    get(alumnus, "/api/buddies?semesterId=" + semester).andExpect(status().isNotFound());

    String pair = paired(ana, ben);
    database.db().update("UPDATE members SET active = false, alumni_since = now() WHERE id = ?", ben.id());
    assertTrue(state(ana).get("buddy").isNull(), "a buddy who graduates disappears");
    get(ana, "/api/buddies/" + pair).andExpect(status().isNotFound());
  }

  @Test void oneCheckInADayPerPair() throws Exception {
    event("Food bank", "Service", 2, "2026-11-12T23:00:00Z");
    String pair = paired(ana, ben);
    var sent = json(post(ana, "/api/buddies/" + pair + "/check-in", "{}").andExpect(status().isOk()));
    assertEquals("Ana Able is checking in. Next Service event: Food bank, Thursday.", sent.get("message").asString());
    post(ana, "/api/buddies/" + pair + "/check-in", "{}").andExpect(status().isTooManyRequests());
    post(ben, "/api/buddies/" + pair + "/check-in", "{}").andExpect(status().isTooManyRequests());
    assertTrue(state(ana).get("buddy").get("checkedInToday").asBoolean());

    var feed = database.bean(NotificationService.class).feed(ben.id(), semester);
    assertTrue(feed.items().stream().anyMatch(i -> i.type() == NotificationService.Type.BUDDY
        && i.title().startsWith("Ana Able is checking in")));
    assertTrue(database.bean(NotificationService.class).feed(cal.id(), semester).items().isEmpty());

    database.clock().set("2026-11-11T18:00:00Z");
    post(ben, "/api/buddies/" + pair + "/check-in", "{}").andExpect(status().isOk());
  }

  @Test void switchOffMeansNothingAnswers() throws Exception {
    String pair = paired(ana, ben);
    turn("OFF");
    get(ana, "/api/buddies?semesterId=" + semester).andExpect(status().isNotFound());
    get(ana, "/api/buddies/search?q=Ben").andExpect(status().isNotFound());
    get(ana, "/api/buddies/" + pair).andExpect(status().isNotFound());
    invite(ana, cal).andExpect(status().isNotFound());
    post(ana, "/api/buddies/" + pair + "/check-in", "{}").andExpect(status().isNotFound());
    post(ana, "/api/buddies/" + pair + "/end", "{}").andExpect(status().isNotFound());
    post(ben, "/api/buddies/" + pair + "/accept", "{}").andExpect(status().isNotFound());
    assertFalse(Buddies.available(database.db(), ana.id()));
    assertEquals("ACTIVE", database.db().queryForObject("SELECT status FROM buddy_pairs WHERE id = ?::uuid", String.class, pair),
        "turning it off hides pairs; it doesn't end them");
  }

  @Test void officersCanTryItFirst() throws Exception {
    turn("OFFICERS");
    var other = database.member("Otto Officer", "officer");
    get(ana, "/api/buddies?semesterId=" + semester).andExpect(status().isNotFound());
    invite(officer, ana).andExpect(status().isUnprocessableEntity());
    var found = json(get(officer, "/api/buddies/search?q=o").andExpect(status().isOk()));
    assertEquals(0, found.size(), "two letters needed");
    found = json(get(officer, "/api/buddies/search?q=Ot").andExpect(status().isOk()));
    assertEquals(1, found.size());
    assertEquals("Otto Officer", found.get(0).get("display_name").asString());
    paired(officer, other);
  }
}
