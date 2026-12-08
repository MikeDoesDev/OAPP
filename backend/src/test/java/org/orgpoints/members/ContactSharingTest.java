package org.orgpoints.members;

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
import org.orgpoints.finance.Payouts;
import org.orgpoints.platform.ApiErrors;

/**
 * Contact sharing (docs/decisions.md D18): email, phone and the saved Venmo or Zelle reach other members and alumni
 * only when their owner turns each one on, and never anyone who isn't signed in.
 */
class ContactSharingTest {
  private static final JsonMapper JSON = JsonMapper.builder().build();
  static TestDatabase database;
  MockMvc mvc;
  MemberAccess.Member owner, peer, officer, alumnus;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }
  @AfterEach void signOut() { SecurityContextHolder.clearContext(); }

  @BeforeEach void setUp() throws Exception {
    database.reset();
    owner = database.member("Owen Owner", "member");
    peer = database.member("Pat Peer", "member");
    officer = database.member("Olivia Officer", "officer");
    alumnus = database.member("Al Alumnus", "member");
    database.db().update("UPDATE members SET active = false, alumni_since = now() WHERE id = ?", alumnus.id());
    var controller = new ProfileController(database.bean(ProfileService.class), database.bean(MemberAccess.class));
    mvc = MockMvcBuilders.standaloneSetup(controller)
        .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
        .setControllerAdvice(new ApiErrors()).build();
    signInAs(owner);
    save("""
        {"phone":"(979) 555-0100","personalEmail":"owen@home.example","schoolWorkEmail":"owen@school.example"}""")
        .andExpect(status().isOk());
    database.bean(Payouts.class).save(owner.id(), "VENMO", "@owen-pays");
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

  private ResultActions save(String body) throws Exception {
    return mvc.perform(post("/api/me/profile").contentType(MediaType.APPLICATION_JSON).content(body));
  }

  private ResultActions share(String body) throws Exception {
    return mvc.perform(post("/api/me/profile/sharing").contentType(MediaType.APPLICATION_JSON).content(body));
  }

  private String raw(String path) throws Exception {
    return mvc.perform(get(path)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
  }

  /** The owner's profile as {@code viewer} receives it. */
  private JsonNode seenBy(MemberAccess.Member viewer) throws Exception {
    signInAs(viewer);
    return JSON.readTree(raw("/api/members/" + owner.id()));
  }

  private void turnOn(String body) throws Exception {
    signInAs(owner);
    share(body).andExpect(status().isOk());
  }

  @Test void everyItemIsHiddenByDefault() throws Exception {
    for (var viewer : List.of(peer, officer, alumnus)) {
      var profile = seenBy(viewer);
      var contact = profile.get("contact");
      assertEquals(0, contact.get("emails").size(), viewer.displayName());
      assertTrue(contact.get("phone").isNull(), viewer.displayName());
      assertTrue(contact.get("payout").isNull(), viewer.displayName());
      for (String key : List.of("email", "personal_email", "school_work_email", "phone", "sharing", "payout")) {
        assertFalse(profile.has(key), key + " is the owner's alone");
      }
      String text = profile.toString();
      for (String secret : List.of("owen@", "9795550100", "owen-pays")) assertFalse(text.contains(secret), secret);
    }
    signInAs(owner);
    var mine = JSON.readTree(raw("/api/me/profile"));
    assertEquals(JSON.readTree("{\"email\":false,\"phone\":false,\"payout\":false}"), mine.get("sharing"));
    assertEquals("owen-pays", mine.get("payout").get("handle").asString(), "the owner sees their saved method");
    assertEquals(0, mine.get("contact").get("emails").size(), "the owner's preview matches what members see");
  }

  @Test void eachItemShowsOnlyWhenItsOwnerTurnsItOn() throws Exception {
    turnOn("{\"email\":true}");
    var contact = seenBy(peer).get("contact");
    assertEquals(JSON.readTree("[\"owen@home.example\",\"owen@school.example\"]"), contact.get("emails"), "contact emails first");
    assertTrue(contact.get("phone").isNull());
    assertTrue(contact.get("payout").isNull());

    turnOn("{\"phone\":true}");
    contact = seenBy(peer).get("contact");
    assertEquals(2, contact.get("emails").size(), "changing one item leaves the others as they are");
    assertEquals("9795550100", contact.get("phone").asString());
    assertTrue(contact.get("payout").isNull());

    turnOn("{\"payout\":true}");
    contact = seenBy(peer).get("contact");
    assertEquals("VENMO", contact.get("payout").get("method").asString());
    assertEquals("owen-pays", contact.get("payout").get("handle").asString());

    signInAs(owner);
    var result = JSON.readTree(share("{\"email\":false,\"phone\":false}").andExpect(status().isOk())
        .andReturn().getResponse().getContentAsString());
    assertEquals(JSON.readTree("{\"email\":false,\"phone\":false,\"payout\":true}"), result, "the reply says what is shared now");
    contact = seenBy(officer).get("contact");
    assertEquals(0, contact.get("emails").size());
    assertTrue(contact.get("phone").isNull());
    assertEquals("owen-pays", contact.get("payout").get("handle").asString());
  }

  @Test void withoutContactEmailsTheSignInEmailIsShared() throws Exception {
    save("{\"personalEmail\":null,\"schoolWorkEmail\":null}").andExpect(status().isOk());
    turnOn("{\"email\":true}");
    assertEquals(JSON.readTree("[\"owen.owner@example.com\"]"), seenBy(peer).get("contact").get("emails"));
  }

  @Test void alumniSeeSharedContactToo() throws Exception {
    turnOn("{\"email\":true,\"phone\":true,\"payout\":true}");
    var contact = seenBy(alumnus).get("contact");
    assertEquals(2, contact.get("emails").size());
    assertEquals("9795550100", contact.get("phone").asString());
    assertEquals("owen-pays", contact.get("payout").get("handle").asString());
    assertTrue(AlumniGate.allowed("/api/me/profile/sharing"), "alumni choose what they share, too");
  }

  @Test void signedOutAndDeactivatedPeopleSeeNothing() throws Exception {
    turnOn("{\"email\":true,\"phone\":true,\"payout\":true}");
    SecurityContextHolder.clearContext();
    for (var request : List.of(get("/api/members/" + owner.id()), get("/api/me/profile"), get("/api/members"))) {
      var response = mvc.perform(request).andExpect(status().isForbidden()).andReturn().getResponse().getContentAsString();
      assertFalse(response.contains("owen"), response);
    }
    share("{\"email\":false}").andExpect(status().isForbidden());

    database.db().update("UPDATE members SET active = false WHERE id = ?", peer.id());
    signInAs(peer);
    mvc.perform(get("/api/members/" + owner.id())).andExpect(status().isForbidden());
    share("{\"email\":true}").andExpect(status().isForbidden());
  }

  @Test void sharedPayoutIsTheLiveSavedMethodAndNeverAReimbursement() throws Exception {
    var db = database.db();
    db.update("""
        INSERT INTO reimbursements (id, member_id, purpose, amount_cents, spent_on, payout_method, payout_handle)
        VALUES (?, ?, 'Pizza for the social', 4250, DATE '2026-12-01', 'ZELLE', 'old.zelle@bank.example')""",
        UUID.randomUUID(), owner.id());
    turnOn("{\"payout\":true}");
    for (var viewer : List.of(peer, officer, alumnus)) {
      signInAs(viewer);
      String text = raw("/api/members/" + owner.id());
      assertTrue(text.contains("owen-pays"), "the saved method is shared");
      for (String leak : List.of("old.zelle", "Pizza", "4250", "reimbursement", "amount", "purpose")) {
        assertFalse(text.toLowerCase().contains(leak.toLowerCase()), viewer.displayName() + " must not receive " + leak);
      }
    }
    signInAs(owner);
    String mine = raw("/api/me/profile");
    assertFalse(mine.contains("old.zelle") || mine.contains("Pizza"), "not on the owner's profile either");

    database.bean(Payouts.class).forget(owner.id());
    assertTrue(seenBy(peer).get("contact").get("payout").isNull(), "a removed method simply disappears");
    signInAs(owner);
    assertTrue(JSON.readTree(raw("/api/me/profile")).get("sharing").get("payout").asBoolean(), "the choice is kept");
  }

  @Test void profileSavesKeepTheSharingChoices() throws Exception {
    turnOn("{\"phone\":true}");
    // An app version from before contact sharing still sends phoneVisible; it no longer changes anything.
    save("{\"phone\":\"979-555-0199\",\"phoneVisible\":false}").andExpect(status().isOk());
    assertEquals("9795550199", seenBy(peer).get("contact").get("phone").asString());

    signInAs(owner);
    share("{}").andExpect(status().isBadRequest());
  }

  @Test void aMemberWithoutAProfileYetCanShare() throws Exception {
    signInAs(peer);
    assertEquals(JSON.readTree("{\"email\":false,\"phone\":false,\"payout\":false}"),
        JSON.readTree(raw("/api/me/profile")).get("sharing"));
    share("{\"email\":true}").andExpect(status().isOk());
    signInAs(owner);
    assertEquals(JSON.readTree("[\"pat.peer@example.com\"]"),
        JSON.readTree(raw("/api/members/" + peer.id())).get("contact").get("emails"));
  }
}
