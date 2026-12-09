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
import org.orgpoints.platform.ApiErrors;

/**
 * Profiles, version 2 (T26): the band color is one of the presets, pronouns are optional and short, and the role
 * badges (group this semester) and "Member since" come from the data, for members and alumni alike.
 */
class ProfileV2Test {
  private static final JsonMapper JSON = JsonMapper.builder().build();
  static TestDatabase database;
  MockMvc mvc;
  MemberAccess.Member owner, peer, alumnus;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }
  @AfterEach void signOut() { SecurityContextHolder.clearContext(); }

  @BeforeEach void setUp() {
    database.reset();
    owner = database.member("Owen Owner", "member");
    peer = database.member("Pat Peer", "member");
    alumnus = database.member("Al Alumnus", "member");
    database.db().update("UPDATE members SET active = false, alumni_since = now() WHERE id = ?", alumnus.id());
    var controller = new ProfileController(database.bean(ProfileService.class), database.bean(MemberAccess.class));
    mvc = MockMvcBuilders.standaloneSetup(controller)
        .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
        .setControllerAdvice(new ApiErrors()).build();
    signInAs(owner);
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

  private JsonNode read(String path) throws Exception {
    return JSON.readTree(mvc.perform(get(path)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
  }

  private JsonNode mine() throws Exception {
    return read("/api/me/profile");
  }

  private JsonNode listed(UUID member) throws Exception {
    for (var row : read("/api/members")) if (row.get("id").asString().equals(member.toString())) return row;
    throw new AssertionError("not listed: " + member);
  }

  private UUID group(UUID semester, String name, MemberAccess.Member... members) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, ?)", id, semester, name);
    for (var m : members) {
      database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", id, semester, m.id());
    }
    return id;
  }

  @Test void everyPresetColorIsAcceptedAndNothingElse() throws Exception {
    for (String key : ProfileAccents.KEYS) {
      save("{\"accent\":\"" + key + "\"}").andExpect(status().isOk());
      assertEquals(key, mine().get("accent").asString());
    }
    for (String wrong : List.of("\"purple\"", "\"#070552\"", "\"NAVY\"", "\"navy; drop\"", "42", "{}")) {
      save("{\"accent\":" + wrong + "}").andExpect(status().is4xxClientError());
    }
    assertEquals(ProfileAccents.KEYS.getLast(), mine().get("accent").asString(), "a refused color changes nothing");
    save("{\"accent\":null}").andExpect(status().isOk());
    assertTrue(mine().get("accent").isNull(), "clearing it goes back to the default");
    assertEquals(6, ProfileAccents.KEYS.size(), "six presets (T26)");
  }

  @Test void pronounsAreOptionalTrimmedAndAtMostFortyCharacters() throws Exception {
    save("{\"pronouns\":\"  she/her  \"}").andExpect(status().isOk());
    assertEquals("she/her", mine().get("pronouns").asString());
    save("{\"pronouns\":\"" + "é".repeat(40) + "\"}").andExpect(status().isOk());
    assertEquals(40, mine().get("pronouns").asString().codePointCount(0, 40));
    for (String wrong : List.of("\"" + "x".repeat(41) + "\"", "\"he\\nhim\"", "[\"he\"]")) {
      save("{\"pronouns\":" + wrong + "}").andExpect(status().is4xxClientError());
    }
    assertTrue(mine().get("pronouns").asString().startsWith("é"), "a refused value changes nothing");
    save("{\"pronouns\":\"   \"}").andExpect(status().isOk());
    assertTrue(mine().get("pronouns").isNull(), "blank clears them");
  }

  @Test void aSaveWithoutTheNewFieldsKeepsThem() throws Exception {
    save("{\"pronouns\":\"they/them\",\"accent\":\"gold\"}").andExpect(status().isOk());
    // The editor saves one field at a time; a save that doesn't mention a field leaves it alone.
    save("{\"bio\":\"Hello.\",\"major\":\"Finance\"}").andExpect(status().isOk());
    var p = mine();
    assertEquals("they/them", p.get("pronouns").asString());
    assertEquals("gold", p.get("accent").asString());
    assertEquals("Hello.", p.get("bio").asString());
  }

  @Test void membersAndAlumniSeeTheColorAndPronounsOnTheProfileAndInTheList() throws Exception {
    save("{\"pronouns\":\"he/him\",\"accent\":\"green\"}").andExpect(status().isOk());
    for (var viewer : List.of(peer, alumnus)) {
      signInAs(viewer);
      var profile = read("/api/members/" + owner.id());
      assertEquals("he/him", profile.get("pronouns").asString(), viewer.displayName());
      assertEquals("green", profile.get("accent").asString(), viewer.displayName());
      var row = listed(owner.id());
      assertEquals("he/him", row.get("pronouns").asString());
      assertEquals("green", row.get("accent").asString());
    }
    SecurityContextHolder.clearContext();
    mvc.perform(get("/api/members/" + owner.id())).andExpect(status().isForbidden());
    mvc.perform(get("/api/members")).andExpect(status().isForbidden());
    save("{\"accent\":\"gold\"}").andExpect(status().isForbidden());
  }

  @Test void theGroupBadgeIsThisSemestersGroupAndMemberSinceTheFirst() throws Exception {
    UUID spring = database.semester("Spring 2026", "2026-01-12", "2026-05-08");
    UUID fall = database.semester("Fall 2026", "2026-08-24", "2026-12-11");
    group(spring, "Group A", owner, alumnus);
    group(fall, "Group B", owner);

    signInAs(peer);
    var profile = read("/api/members/" + owner.id());
    assertEquals("Group B", profile.get("group_name").asString(), "the newest semester's group");
    assertEquals("Spring 2026", profile.get("member_since").asString(), "the first semester in a group");
    assertEquals("Group B", listed(owner.id()).get("group_name").asString());

    var peerSelf = read("/api/me/profile");
    assertTrue(peerSelf.get("group_name").isNull(), "no group this semester: no badge");
    assertTrue(peerSelf.get("member_since").isNull(), "never in a group: no date rather than a wrong one");

    var alum = read("/api/members/" + alumnus.id());
    assertTrue(alum.get("group_name").isNull(), "alumni have no group");
    assertEquals("Spring 2026", alum.get("member_since").asString());
    assertFalse(listed(owner.id()).has("member_since"), "the list stays small");
  }

  @Test void alumniCanKeepTheirVenmoOrZelleButNotReimbursements() {
    assertTrue(AlumniGate.allowed("/api/me/payout"), "so an alumnus can share it (D18)");
    assertFalse(AlumniGate.allowed("/api/me/reimbursements"));
  }
}
