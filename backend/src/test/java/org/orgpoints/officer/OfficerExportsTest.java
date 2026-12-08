package org.orgpoints.officer;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.orgpoints.TestDatabase;
import org.orgpoints.events.EventService;
import org.orgpoints.events.RotatingQr;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.platform.Csv;

/** Event attendance and semester member points as CSV: same people as the screens, audited, with plain headers. */
class OfficerExportsTest {
  static TestDatabase database;
  MemberAccess.Member officer, ada;
  UUID semester;
  MockMvc mvc;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officer = database.member("Olive Officer", "officer");
    ada = database.member("Ada Member", "member");
    mvc = MockMvcBuilders.standaloneSetup(new OfficerController(database.bean(MemberAccess.class), database.bean(OfficerService.class),
            database.bean(EventService.class), database.bean(RotatingQr.class), database.bean(AuditLog.class), database.bean(OfficerExports.class)))
        .setControllerAdvice(new ApiErrors()).setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
  }

  @AfterEach void signOut() { SecurityContextHolder.clearContext(); }

  /** A mandatory Service event worth 1 point; check-in open from {@code opens} for two hours. */
  private UUID event(String title, String opens) {
    UUID id = UUID.randomUUID();
    database.db().update("""
        INSERT INTO events (id, semester_id, title, category, points, opens_at, closes_at, token_hash, created_by, mandatory)
        VALUES (?, ?, ?, 'Service', 1, ?::timestamptz, ?::timestamptz, ?, ?, true)""",
        id, semester, title, opens, Instant.parse(opens).plusSeconds(7200).toString(), "token-" + id, officer.id());
    return id;
  }

  private void attend(UUID member, UUID event, String at, boolean late, boolean revoked, String source) {
    database.db().update("""
        INSERT INTO attendance (id, member_id, event_id, semester_id, category, awarded_points, recorded_at, late, revoked, source)
        VALUES (?, ?, ?, ?, 'Service', 1, ?::timestamptz, ?, ?, ?)""", UUID.randomUUID(), member, event, semester, at, late, revoked, source);
  }

  private List<String> lines(Csv csv) {
    return new String(csv.bytes(), StandardCharsets.UTF_8).substring(1).lines().toList();
  }

  private static void signIn(String email) {
    var token = new OidcIdToken("test", Instant.now(), Instant.now().plusSeconds(300), Map.of("sub", email, "email", email, "email_verified", true));
    var user = new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")), token);
    SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
  }

  private int exports() {
    return database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'DATA_EXPORTED'", Integer.class);
  }

  @Test void anEndedMandatoryEventListsEveryoneWithTheirStatus() {
    UUID meeting = event("Chapter meeting", "2026-11-09T00:30:00Z"); // Sunday 6:30 pm Central, ended
    attend(ada.id(), meeting, "2026-11-09T00:35:00Z", false, false, "member");
    attend(database.member("Ben Member", "member").id(), meeting, "2026-11-09T01:05:00Z", true, false, "member");
    attend(database.member("Cal Member", "member").id(), meeting, "2026-11-09T00:40:00Z", false, true, "member");
    attend(database.member("Gus Member", "member").id(), meeting, "2026-11-09T03:00:00Z", false, false, "officer");
    var dee = database.member("Dee Member", "member");
    database.db().update("INSERT INTO absence_requests (id, member_id, event_id, reason, status) VALUES (?, ?, ?, 'Exam', 'APPROVED')", UUID.randomUUID(), dee.id(), meeting);
    database.member("Eve Member", "member");
    var fay = database.member("Fay Alumna", "member");
    database.db().update("UPDATE members SET active = false WHERE id = ?", fay.id());

    var csv = database.bean(OfficerExports.class).attendance(officer, meeting);

    assertEquals("one-army-attendance-chapter-meeting-2026-11-08.csv", csv.download().getHeaders().getContentDisposition().getFilename());
    assertEquals(List.of(
        "Member,Email,Status,Checked in (Central),Points,How recorded",
        "Ada Member,ada.member@example.com,Attended,2026-11-08 18:35,1,Member check-in",
        "Ben Member,ben.member@example.com,Late,2026-11-08 19:05,1,Member check-in",
        "Cal Member,cal.member@example.com,Revoked,2026-11-08 18:40,0,Member check-in",
        "Dee Member,dee.member@example.com,Excused,,0,",
        "Eve Member,eve.member@example.com,Missed,,0,",
        "Gus Member,gus.member@example.com,Attended,2026-11-08 21:00,1,Officer-added",
        "Olive Officer,olive.officer@example.com,Missed,,0,"), lines(csv), "inactive members are left out");
    assertEquals("Downloaded attendance for Chapter meeting as CSV (7 rows).", database.db().queryForObject(
        "SELECT detail FROM audit_log WHERE action = 'DATA_EXPORTED' AND actor_id = ? AND semester_id = ?", String.class, officer.id(), semester));
  }

  @Test void nobodyHasMissedAnEventThatIsStillOpen() {
    UUID meeting = event("Chapter meeting", "2026-11-10T17:30:00Z"); // open now
    attend(ada.id(), meeting, "2026-11-10T17:45:00Z", false, false, "member");
    assertEquals(List.of(
        "Member,Email,Status,Checked in (Central),Points,How recorded",
        "Ada Member,ada.member@example.com,Attended,2026-11-10 11:45,1,Member check-in"),
        lines(database.bean(OfficerExports.class).attendance(officer, meeting)));
  }

  @Test void memberPointsMatchTheMemberPointsScreen() {
    UUID meeting = event("Chapter meeting", "2026-11-09T00:30:00Z");
    attend(ada.id(), meeting, "2026-11-09T00:35:00Z", false, false, "member");
    database.db().update("UPDATE members SET active = false WHERE id = ?", officer.id());

    var csv = database.bean(OfficerExports.class).memberPoints(officer, semester);

    assertEquals("one-army-member-points-fall-2026-2026-11-10.csv", csv.download().getHeaders().getContentDisposition().getFilename());
    var lines = lines(csv);
    assertEquals("Member,Email,Active,Service earned,Service required,Service pace,Brotherhood earned,Brotherhood required,"
        + "Brotherhood pace,Leadership earned,Leadership required,Leadership pace,Unexcused absences,Gladiator Dash", lines.get(0));
    var screen = database.bean(OfficerService.class).members(semester).getFirst();
    assertEquals("Ada Member,ada.member@example.com,Yes,1,6," + label(screen.get("service_pace")) + ",0,3," + label(screen.get("brotherhood_pace"))
        + ",0,4," + label(screen.get("leadership_pace")) + ",0,In progress", lines.get(1));
    assertTrue(lines.get(2).startsWith("Olive Officer,olive.officer@example.com,No,0,6,"), "inactive members are on the screen, so in the file");
    assertTrue(lines.get(2).endsWith(",1,In progress"), "the meeting she missed counts as unexcused, as on the screen");
    assertEquals(3, lines.size());
    assertEquals(1, exports());
  }

  private static String label(Object pace) {
    return Map.of("COMPLETE", "Complete", "ON_TRACK", "On track", "BEHIND", "A little behind", "AT_RISK", "At risk", "NOT_STARTED", "Not started").get(pace);
  }

  @Test void officersDownloadWithAttachmentHeaders() throws Exception {
    UUID meeting = event("Chapter meeting", "2026-11-09T00:30:00Z");
    signIn("olive.officer@example.com");
    mvc.perform(get("/api/officer/events/" + meeting + "/attendance.csv")).andExpect(status().isOk())
        .andExpect(header().string("Content-Type", "text/csv;charset=UTF-8"))
        .andExpect(header().string("Content-Disposition", "attachment; filename=\"one-army-attendance-chapter-meeting-2026-11-08.csv\""))
        .andExpect(header().string("Cache-Control", "no-store"));
    mvc.perform(get("/api/officer/semesters/" + semester + "/member-points.csv")).andExpect(status().isOk())
        .andExpect(header().string("Content-Disposition", "attachment; filename=\"one-army-member-points-fall-2026-2026-11-10.csv\""))
        .andExpect(header().string("Cache-Control", "no-store"));
    assertEquals(2, exports());
    mvc.perform(get("/api/officer/events/" + UUID.randomUUID() + "/attendance.csv")).andExpect(status().isNotFound());
    mvc.perform(get("/api/officer/semesters/" + UUID.randomUUID() + "/member-points.csv")).andExpect(status().isNotFound());
    assertEquals(2, exports(), "nothing to audit when nothing was downloaded");
  }

  @Test void membersGet403AndNothingIsAudited() throws Exception {
    UUID meeting = event("Chapter meeting", "2026-11-09T00:30:00Z");
    signIn("ada.member@example.com");
    mvc.perform(get("/api/officer/events/" + meeting + "/attendance.csv")).andExpect(status().isForbidden());
    mvc.perform(get("/api/officer/semesters/" + semester + "/member-points.csv")).andExpect(status().isForbidden());
    assertEquals(0, exports());
  }
}
