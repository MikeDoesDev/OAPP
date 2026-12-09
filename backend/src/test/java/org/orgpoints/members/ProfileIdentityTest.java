package org.orgpoints.members;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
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
import org.orgpoints.community.CommunicationService;
import org.orgpoints.events.ApiController;
import org.orgpoints.events.EventRequirements;
import org.orgpoints.events.EventService;
import org.orgpoints.events.MemberEvents;
import org.orgpoints.events.RotatingQr;
import org.orgpoints.events.Semesters;
import org.orgpoints.group.ChallengeService;
import org.orgpoints.group.GoalService;
import org.orgpoints.group.LeadershipHistory;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.points.AbsenceService;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.MemberProgress;
import org.orgpoints.points.PointRequestService;

class ProfileIdentityTest {
  private static final String ME = "/api/me/profile";
  private static final JsonMapper JSON = JsonMapper.builder().build();
  static TestDatabase database;
  MockMvc mvc;
  UUID owner;
  UUID peer;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }
  @AfterEach void signOut() { SecurityContextHolder.clearContext(); }

  @BeforeEach void setUp() {
    database.reset();
    owner = database.member("Roster One", "member").id();
    peer = database.member("Roster Two", "member").id();
    var access = database.bean(MemberAccess.class);
    var controller = new ProfileController(database.bean(ProfileService.class), access);
    var session = new ApiController(access, database.bean(EventService.class), database.bean(AttendanceService.class),
        database.db(), "https://example.test", database.bean(MemberEvents.class), database.bean(MemberProgress.class),
        database.bean(Semesters.class), database.bean(EventRequirements.class), database.bean(RotatingQr.class));
    mvc = MockMvcBuilders.standaloneSetup(controller, session)
        .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
        .setControllerAdvice(new ApiErrors()).build();
    signIn("roster.one@example.com", owner.toString());
  }

  private void signIn(String email, String subject) {
    var now = Instant.now();
    var token = new OidcIdToken("test", now, now.plusSeconds(300),
        Map.of("sub", subject, "email", email, "email_verified", true));
    var user = new DefaultOidcUser(List.of(), token);
    SecurityContextHolder.getContext().setAuthentication(
        UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
  }

  private ResultActions save(String body) throws Exception {
    return mvc.perform(post(ME).contentType(MediaType.APPLICATION_JSON).content(body));
  }

  private JsonNode read(String path) throws Exception {
    return JSON.readTree(mvc.perform(get(path)).andExpect(status().isOk())
        .andReturn().getResponse().getContentAsByteArray());
  }

  private static void assertPrivate(JsonNode record) {
    for (String key : List.of("email", "personal_email", "school_work_email")) {
      assertFalse(record.has(key), key + " must be absent");
    }
  }

  @Test void resolvedIdentityIsSharedButContactsLoginAndCreditStayWithTheOwner() throws Exception {
    var initial = read(ME);
    assertEquals("Roster One", initial.get("display_name").asString());
    var session = read("/api/me");
    assertEquals("Roster One", session.get("displayName").asString());
    assertTrue(session.get("photoRevision").isNull());
    for (String key : List.of("preferred_name", "bio", "status_kind", "status_text", "personal_email",
                              "school_work_email", "photo_revision")) assertTrue(initial.get(key).isNull(), key);
    UUID semester = database.semester("Fall", "2026-08-15", "2026-12-15");
    UUID event = UUID.randomUUID();
    database.db().update("""
        INSERT INTO events(id, semester_id, title, category, points, opens_at, closes_at, token_hash, created_by)
        VALUES (?, ?, 'Service', 'Service', 2, now(), now() + interval '1 hour', 'test', ?)""", event, semester, peer);
    database.db().update("""
        INSERT INTO attendance(id, member_id, event_id, semester_id, category, awarded_points)
        VALUES (?, ?, ?, ?, 'Service', 2)""", UUID.randomUUID(), owner, event, semester);
    save("""
        {"preferredName":"  李 O’Neil 🌿  ","bio":"Hi there","statusKind":"CUSTOM","statusText":"In class",
         "personalEmail":" home@example.net ","schoolWorkEmail":"one@school.edu","phone":"979-555-0100"}""")
        .andExpect(status().isOk());
    var mine = read(ME);
    assertEquals("李 O’Neil 🌿", mine.get("display_name").asString());
    assertEquals(mine.get("display_name"), mine.get("preferred_name"));
    assertEquals(mine.get("display_name"), mine.get("displayName"));
    assertEquals(mine.get("display_name"), read("/api/me").get("displayName"));
    assertEquals("Roster One", mine.get("roster_name").asString());
    assertEquals("roster.one@example.com", mine.get("email").asString());
    assertEquals("home@example.net", mine.get("personal_email").asString());
    assertEquals("one@school.edu", mine.get("school_work_email").asString());
    assertEquals("9795550100", mine.get("phone").asString());
    assertEquals("Roster One", database.db().queryForObject("SELECT display_name FROM members WHERE id=?", String.class, owner));
    assertEquals(2, database.db().queryForObject("SELECT awarded_points FROM attendance WHERE member_id=?", Integer.class, owner));

    signIn("home@example.net", "different-subject");
    mvc.perform(get(ME)).andExpect(status().isForbidden());
    signIn("roster.two@example.com", peer.toString());
    save("""
        {"preferredName":"李 O’Neil 🌿"}""").andExpect(status().isOk());
    var publicProfile = read("/api/members/" + owner);
    assertPrivate(publicProfile);
    assertFalse(publicProfile.has("roster_name"));
    assertEquals("In class", publicProfile.get("status_text").asString());
    assertEquals("Hi there", publicProfile.get("bio").asString());
    assertFalse(publicProfile.has("phone"), "a phone reaches others only through shared contact");
    assertTrue(publicProfile.get("contact").get("phone").isNull());
    var entries = read("/api/members");
    assertEquals(2, entries.size());
    for (var row : entries) {
      assertPrivate(row);
      assertEquals(mine.get("display_name"), row.get("display_name"));
      assertFalse(row.has("phone"));
      if (row.get("id").asString().equals(owner.toString())) {
        assertFalse(row.has("roster_name"));
        assertEquals("CUSTOM", row.get("status_kind").asString());
        assertEquals("In class", row.get("status_text").asString());
      } else {
        assertEquals("Roster Two", row.get("roster_name").asString());
        assertTrue(row.get("status_kind").isNull());
        assertTrue(row.get("status_text").isNull());
      }
    }
    assertNotEquals(entries.get(0).get("id"), entries.get(1).get("id"));

    var officer = database.member("Roster Reader", "officer");
    signIn("roster.reader@example.com", officer.id().toString());
    var attributed = read("/api/members/" + owner);
    assertPrivate(attributed);
    assertFalse(attributed.has("phone"), "officers see what members see");
    assertEquals("Roster One", attributed.get("roster_name").asString());
    for (var entry : read("/api/members")) {
      assertPrivate(entry);
      assertTrue(entry.hasNonNull("roster_name"));
    }
    database.db().update("UPDATE members SET role='member' WHERE id=?", officer.id());
    assertFalse(read("/api/members/" + owner).has("roster_name"));
    database.db().update("UPDATE members SET active=false WHERE id=?", officer.id());
    mvc.perform(get("/api/members/" + owner)).andExpect(status().isForbidden());
  }

  @Test void absentFieldsSurviveLegacySavesAndExplicitNullClearsThem() throws Exception {
    save("""
        {"preferredName":"Alex","bio":"Hello","statusKind":"CUSTOM","statusText":"Busy",
         "personalEmail":"a@home.net","schoolWorkEmail":"a@school.edu","major":"Art"}""").andExpect(status().isOk());
    var before = read(ME);
    save("""
        {"major":"Math","gradMonth":5,"gradYear":2028,"socials":{"instagram":"alex"}}""").andExpect(status().isOk());
    var after = read(ME);
    assertEquals("Math", after.get("major").asString());
    assertEquals("alex", after.get("socials").get("instagram").asString());
    for (String key : List.of("preferred_name", "bio", "status_kind", "status_text", "personal_email", "school_work_email")) {
      assertEquals(before.get(key), after.get(key), key);
    }
    save("""
        {"bio":null,"personalEmail":null,"statusText":"Back soon"}""").andExpect(status().isOk());
    var partial = read(ME);
    assertTrue(partial.get("bio").isNull());
    assertTrue(partial.get("personal_email").isNull());
    assertEquals("a@school.edu", partial.get("school_work_email").asString());
    assertEquals("CUSTOM", partial.get("status_kind").asString());
    assertEquals("Back soon", partial.get("status_text").asString());
    save("""
        {"preferredName":null,"schoolWorkEmail":null,"statusKind":null}""").andExpect(status().isOk());
    var cleared = read(ME);
    for (String key : List.of("preferred_name", "status_kind", "status_text", "school_work_email")) {
      assertTrue(cleared.get(key).isNull(), key);
    }
    assertEquals("Roster One", cleared.get("display_name").asString());
    save(JSON.writeValueAsString(Map.of("preferredName", "\u00a0\u2003"))).andExpect(status().isOk());
    assertTrue(read(ME).get("preferred_name").isNull());
  }

  @Test void invalidEditsLeaveThePreviousWholeProfileIntact() throws Exception {
    save("""
        {"major":"Math","statusKind":"ACTIVE","personalEmail":"a@home.net","socials":{"x":"alex"}}""")
        .andExpect(status().isOk());
    var saved = read(ME);
    for (String invalid : List.of("""
        {"statusKind":"CUSTOM"}""", """
        {"statusKind":"AWAY","statusText":"In class"}""", """
        {"statusKind":"OFFLINE"}""", """
        {"statusKind":42}""", """
        {"schoolWorkEmail":"a@@school.edu"}""", """
        {"personalEmail":"invalid"}""", """
        {"preferredName":true}""", """
        {"gradMonth":13,"gradYear":2028}""")) {
      save(invalid).andExpect(status().is4xxClientError());
      assertEquals(saved, read(ME));
    }
    save("""
        {"statusKind":"CUSTOM","statusText":"Back soon"}""").andExpect(status().isOk());
    save("""
        {"statusKind":"AWAY"}""").andExpect(status().isOk());
    assertTrue(read(ME).get("status_text").isNull());
  }

  @Test void bioCountsWordsSeparatedByUnicodeWhitespace() throws Exception {
    String words149 = "can't-stop\u00a0".repeat(148) + "終";
    String words150 = words149 + "\r\n\t🌿";
    for (String bio : List.of(words149, words150)) {
      save(JSON.writeValueAsString(Map.of("bio", bio))).andExpect(status().isOk());
      assertEquals(bio, read(ME).get("bio").asString());
    }
    save(JSON.writeValueAsString(Map.of("bio", words150 + "\u2003one"))).andExpect(status().isBadRequest());
    assertEquals(words150, read(ME).get("bio").asString());
  }

  @Test void preferredNameAndCustomStatusAcceptTheirFullLengths() throws Exception {
    String name = "N".repeat(160);
    String statusText = "S".repeat(120);
    save(JSON.writeValueAsString(Map.of("preferredName", name, "statusKind", "CUSTOM", "statusText", statusText)))
        .andExpect(status().isOk());
    var saved = read(ME);
    assertEquals(name, saved.get("display_name").asString());
    assertEquals(statusText, saved.get("status_text").asString());
    for (var edit : List.of(Map.of("preferredName", name + "N"), Map.of("statusText", statusText + "S"))) {
      save(JSON.writeValueAsString(edit)).andExpect(status().is4xxClientError());
      assertEquals(saved, read(ME));
    }
  }

  @Test void teammatesSeeCurrentNamesOnEarlierGoalsChallengeEntriesAndProgress() throws Exception {
    var db = database.db();
    UUID semester = database.semester("Fall", "2026-08-15", "2026-12-15");
    UUID group = UUID.randomUUID();
    db.update("INSERT INTO leadership_groups(id, semester_id, name) VALUES (?, ?, 'A')", group, semester);
    for (UUID member : List.of(owner, peer)) {
      db.update("INSERT INTO group_members(group_id, semester_id, member_id) VALUES (?, ?, ?)", group, semester, member);
    }
    db.update("INSERT INTO leadership_officers(member_id, semester_id) VALUES (?, ?)", peer, semester);
    db.update("INSERT INTO settings(key,value) VALUES (?, 'true') ON CONFLICT(key) DO UPDATE SET value='true'",
        Settings.GROUP_SEES_ATTENDANCE);

    var goals = database.bean(GoalService.class);
    UUID goal = goals.create(owner, semester, new GoalService.NewGoal("Walk", "DONE", null, null, null, null, null, null));
    goals.log(owner, goal, new GoalService.Log(1, null));
    var challenges = database.bean(ChallengeService.class);
    var date = LocalDate.of(2026, 11, 10);
    UUID challenge = challenges.publish(peer, semester,
        new ChallengeService.NewChallenge("Practice", "Log it", "completion", null, BigDecimal.ONE, date, date, null));
    UUID log = challenges.log(owner, challenge, new ChallengeService.NewLog(date, null, null));
    challenges.remove(owner, log, null);

    save("""
        {"preferredName":"Alex"}""").andExpect(status().isOk());
    JsonNode home = JSON.valueToTree(goals.home(peer, semester));
    assertEquals("Alex", home.get("members").get(0).get("display_name").asString());
    for (String key : List.of("goals", "feed")) {
      var row = home.get(key).get(0);
      assertEquals(owner.toString(), row.get("member_id").asString());
      assertEquals("Alex", row.get("display_name").asString());
    }
    var entry = challenges.groupLogs(peer, challenge).getFirst();
    assertEquals("Alex", entry.get("display_name"));
    assertEquals("Alex", entry.get("voided_by_name"));
    JsonNode totals = JSON.valueToTree(database.bean(LeadershipHistory.class).progress(peer, semester));
    assertEquals("Alex", totals.get("members").get(0).get("display_name").asString());
  }

  @Test void communityAndWitnessSelectionUseCurrentNames() throws Exception {
    var officer = database.member("Roster Officer", "officer");
    var member = new MemberAccess.Member(owner, "Roster One", "member");
    var community = database.bean(CommunicationService.class);
    var post = community.savePost(officer, null, new CommunicationService.PostInput("Meetup", "Tomorrow", false));
    community.reply(member, post, "See you there");
    Instant now = database.clock().instant();
    UUID poll = community.createPoll(officer, new CommunicationService.PollInput("Attend?", List.of("Yes", "No"),
        now, now.plusSeconds(3600), false, false, false, 67));
    UUID yes = database.db().queryForObject("SELECT id FROM communication_options WHERE poll_id=? AND position=0", UUID.class, poll);
    community.vote(member, poll, yes);
    save("""
        {"preferredName":"Alex"}""").andExpect(status().isOk());
    signIn("roster.officer@example.com", officer.id().toString());
    save("""
        {"preferredName":"Pat"}""").andExpect(status().isOk());

    assertEquals("Pat", community.posts(member).getFirst().get("author"));
    assertEquals("Alex", community.replies(post, 0).getFirst().get("author"));
    JsonNode ballot = JSON.valueToTree(community.polls(member).getFirst());
    var voter = ballot.get("options").get(0).get("voters").get(0);
    assertEquals(owner.toString(), voter.get("id").asString());
    assertEquals("Alex", voter.get("name").asString());
    var witness = database.bean(PointRequestService.class).officerNames().getFirst();
    assertEquals(officer.id(), witness.get("id"));
    assertEquals("Pat", witness.get("display_name"));
  }

  @Test void membersSeeResolvedWitnessAndReviewerNamesOnPriorDecisions() throws Exception {
    var reviewer = database.member("Review Officer", "officer");
    var witness = database.member("Witness Officer", "officer");
    var semester = database.semester("Fall", "2026-08-15", "2026-12-15");
    var event = UUID.randomUUID();
    var db = database.db();
    db.update("""
        INSERT INTO events(id, semester_id, title, category, points, opens_at, closes_at, token_hash, created_by)
        VALUES (?, ?, 'Meeting', 'Service', 1, now(), now() + interval '1 hour', 'meeting', ?)""", event, semester, reviewer.id());
    db.update("""
        INSERT INTO absence_requests(id, member_id, event_id, reason, status, decided_by)
        VALUES (?, ?, ?, 'Class', 'APPROVED', ?)""", UUID.randomUUID(), owner, event, reviewer.id());
    db.update("""
        INSERT INTO point_requests(id, member_id, semester_id, kind, event_id, description, status, witness_id, decided_by)
        VALUES (?, ?, ?, 'EVENT', ?, 'Missed check-in', 'DENIED', ?, ?)""",
        UUID.randomUUID(), owner, semester, event, witness.id(), reviewer.id());
    signIn("review.officer@example.com", reviewer.id().toString());
    save("""
        {"preferredName":"Robin"}""").andExpect(status().isOk());
    var points = database.bean(PointRequestService.class).mine(owner, semester).getFirst();
    assertEquals("Robin", points.get("decided_by_name"));
    assertEquals("Witness Officer", points.get("witness_name"));
    assertEquals("Robin", database.bean(AbsenceService.class).mine(owner, semester).getFirst().get("decided_by_name"));
    signIn("witness.officer@example.com", witness.id().toString());
    save("""
        {"preferredName":"Sam"}""").andExpect(status().isOk());
    assertEquals("Sam", database.bean(PointRequestService.class).mine(owner, semester).getFirst().get("witness_name"));
  }

  private ResultActions upload(byte[] bytes) throws Exception {
    return mvc.perform(multipart(ME + "/photo").file(new MockMultipartFile("photo", "crop.png", "image/png", bytes)));
  }

  @Test void revisionsFollowSuccessfulPhotoWritesAcrossViews() throws Exception {
    var crop = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB), "png", crop);
    var uploaded = upload(crop.toByteArray()).andExpect(status().isOk()).andReturn().getResponse();
    var first = read(ME).get("photo_revision");
    assertEquals(first, JSON.readTree(uploaded.getContentAsByteArray()).get("photo_revision"));
    assertEquals(first.asString(), UUID.fromString(first.asString()).toString());
    assertEquals(first, read("/api/me").get("photoRevision"));
    String photoPath = "/api/members/" + owner + "/photo";
    var oldImage = mvc.perform(get(photoPath)).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
    upload(new byte[]{0, 1}).andExpect(status().isBadRequest());
    assertEquals(first, read(ME).get("photo_revision"));
    assertArrayEquals(oldImage, mvc.perform(get(photoPath)).andReturn().getResponse().getContentAsByteArray());
    save("{}").andExpect(status().isOk());
    assertEquals(first, read(ME).get("photo_revision"));
    var replacement = upload(crop.toByteArray()).andExpect(status().isOk()).andReturn().getResponse();
    var second = read(ME).get("photo_revision");
    assertEquals(second, JSON.readTree(replacement.getContentAsByteArray()).get("photo_revision"));
    assertEquals(second, read("/api/me").get("photoRevision"));
    assertNotEquals(first, second);
    signIn("roster.two@example.com", peer.toString());
    assertEquals(second, read("/api/members/" + owner).get("photo_revision"));
    assertEquals(second, read("/api/members").get(0).get("photo_revision"));
    signIn("roster.one@example.com", owner.toString());
    mvc.perform(post(ME + "/photo/delete")).andExpect(status().isOk());
    assertTrue(read(ME).get("photo_revision").isNull());
    assertTrue(read("/api/me").get("photoRevision").isNull());
    assertFalse(read(ME).get("has_photo").asBoolean());
    mvc.perform(get(photoPath)).andExpect(status().isNotFound());
    upload(crop.toByteArray()).andExpect(status().isOk());
    assertNotEquals(second, read(ME).get("photo_revision"));
  }

  @Test void upgradingV24PreservesExistingProfilesAndPhotos() {
    var flyway = Flyway.configure().dataSource(database.bean(DataSource.class)).schemas("profile_upgrade");
    flyway.target("24").load().migrate();
    var db = database.db();
    db.update("INSERT INTO profile_upgrade.members(id, email, display_name) VALUES (?, 'old@example.com', 'Old Name')", owner);
    db.update("INSERT INTO profile_upgrade.member_profiles(member_id, major) VALUES (?, 'Math')", owner);
    byte[] original = {1, 2, 3};
    db.update("INSERT INTO profile_upgrade.member_photos(member_id, image) VALUES (?, ?)", owner, original);
    flyway.target("25").load().migrate();
    var identity = db.queryForMap("SELECT * FROM profile_upgrade.member_public_identity WHERE id = ?", owner);
    assertEquals("Old Name", identity.get("display_name"));
    assertEquals(true, identity.get("has_photo"));
    assertInstanceOf(UUID.class, identity.get("photo_revision"));
    var profile = db.queryForMap("SELECT * FROM profile_upgrade.member_profiles WHERE member_id = ?", owner);
    assertEquals("Math", profile.get("major"));
    for (String key : List.of("preferred_name", "bio", "status_kind", "status_text", "personal_email", "school_work_email")) {
      assertNull(profile.get(key), key);
    }
    assertArrayEquals(original, db.queryForObject("SELECT image FROM profile_upgrade.member_photos WHERE member_id = ?", byte[].class, owner));
  }
}
