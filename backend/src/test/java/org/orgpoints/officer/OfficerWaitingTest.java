package org.orgpoints.officer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.orgpoints.TestDatabase;
import org.orgpoints.events.EventService;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * The officer's waiting count (GET /api/officer/waiting, T8a): the same permission rules as each queue, so the badge
 * on More never counts a request the officer can't decide, and a queue they can't act on is left out altogether.
 */
class OfficerWaitingTest {
  static TestDatabase database;
  UUID semester;
  MemberAccess.Member alex;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    officerIn("Ada Admin", "admin"); // switches only apply once an Admin exists
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    alex = database.member("Alex Member", "member");
    var ben = database.member("Ben Member", "member");
    var db = database.db();

    // Point requests waiting: 2 Service, 1 Brotherhood (from its event's type). Decided, withdrawn and last semester's don't count.
    pointRequest(alex, semester, "Service", "PENDING");
    pointRequest(ben, semester, "Service", "PENDING");
    pointRequest(alex, semester, "Service", "APPROVED");
    pointRequest(alex, semester, "Service", "WITHDRAWN");
    pointRequest(alex, database.semester("Spring 2026", "2026-01-12", "2026-05-08"), "Service", "PENDING");
    db.update("INSERT INTO point_requests (id, member_id, semester_id, kind, event_id, description) VALUES (?, ?, ?, 'EVENT', ?, 'Phone died')",
        UUID.randomUUID(), alex.id(), semester, event("Brotherhood"));

    // Absences waiting: 1 Service, 1 Gladiator Dash.
    absence(alex, event("Service"), "PENDING");
    absence(alex, event("Gladiator Dash"), "PENDING");
    absence(ben, event("Service"), "DENIED");

    // GD requests waiting: 1.
    db.update("INSERT INTO gd_requests (id, member_id, semester_id, kind, happened_on, contact_name, details) VALUES (?, ?, ?, 'CALL', DATE '2026-11-05', 'Jane Doe', 'Talked for ten minutes about a table.')",
        UUID.randomUUID(), alex.id(), semester);

    // Reimbursements for the Treasurer: 1 waiting, 1 approved and still to pay. Paid ones are done.
    reimbursement(alex, "PENDING");
    reimbursement(ben, "APPROVED");
    reimbursement(alex, "PAID");
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions (member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private UUID event(String category) {
    UUID id = UUID.randomUUID();
    database.db().update("""
        INSERT INTO events (id, semester_id, title, category, points, opens_at, closes_at, token_hash, share_token, created_by)
        VALUES (?, ?, ?, ?, ?, TIMESTAMPTZ '2026-11-05 18:00Z', TIMESTAMPTZ '2026-11-05 19:00Z', ?, ?, ?)""",
        id, semester, category + " night", category, category.equals("Gladiator Dash") ? 0 : 1, "check-in-" + id, "share-" + id, alex.id());
    return id;
  }

  private void pointRequest(MemberAccess.Member member, UUID term, String category, String status) {
    database.db().update("""
        INSERT INTO point_requests (id, member_id, semester_id, kind, category, points, activity_date, description, status, decided_at)
        VALUES (?, ?, ?, 'OTHER', ?, 2, DATE '2026-11-08', 'Food bank', ?, CASE WHEN ? IN ('APPROVED', 'DENIED') THEN now() END)""",
        UUID.randomUUID(), member.id(), term, category, status, status);
  }

  private void absence(MemberAccess.Member member, UUID event, String status) {
    database.db().update("INSERT INTO absence_requests (id, member_id, event_id, reason, status, decided_at) VALUES (?, ?, ?, 'Exam', ?, CASE WHEN ? = 'PENDING' THEN NULL ELSE now() END)",
        UUID.randomUUID(), member.id(), event, status, status);
  }

  private void reimbursement(MemberAccess.Member member, String status) {
    database.db().update("""
        INSERT INTO reimbursements (id, member_id, purpose, amount_cents, spent_on, payout_method, payout_handle, status, decided_at, paid_at)
        VALUES (?, ?, 'Tabling snacks', 2350, DATE '2026-12-01', 'VENMO', 'alex-member', ?,
                CASE WHEN ? = 'PENDING' THEN NULL ELSE now() END, CASE WHEN ? = 'PAID' THEN now() END)""",
        UUID.randomUUID(), member.id(), status, status, status);
  }

  private Map<String, Long> waiting(MemberAccess.Member officer) {
    return database.bean(OfficerService.class).waiting(officer, semester);
  }

  @Test void thePresidentSeesEveryQueue() {
    assertEquals(Map.of("pointRequests", 3L, "absences", 2L, "gd", 1L, "reimbursements", 2L, "reportedPosts", 0L, "total", 8L), waiting(officerIn("Pres Officer", "president")));
  }

  @Test void anAreaChairCountsOnlyTheirArea() {
    assertEquals(Map.of("pointRequests", 1L, "absences", 0L, "total", 1L), waiting(officerIn("Bo Brotherhood", "brotherhood")), "the event's type decides the area");
    assertEquals(Map.of("pointRequests", 2L, "absences", 1L, "total", 3L), waiting(officerIn("Sid Service", "service")));
  }

  @Test void theGdSwitchCountsGdRequestsAndGdAbsencesButNotPointRequests() {
    database.db().update("INSERT INTO position_permissions (position_key, permission) VALUES ('fundraising', 'gd')");
    assertEquals(Map.of("absences", 1L, "gd", 1L, "total", 2L), waiting(officerIn("Fay Fundraising", "fundraising")));
  }

  @Test void theGdRoleCountsGdRequestsWithoutTheSwitch() {
    var service = officerIn("Sid Service", "service");
    // Ends two weeks from today in Central time (the clock Responsibilities checks), so the role is live on any run date.
    database.db().update("""
        INSERT INTO responsibilities (id, member_id, role, ends_on, granted_by)
        VALUES (?, ?, 'gd_marketing', (now() AT TIME ZONE 'America/Chicago')::date + 14, ?)""",
        UUID.randomUUID(), service.id(), service.id());
    assertEquals(1L, waiting(service).get("gd"));
  }

  @Test void reimbursementsNeedTheFinanceSwitch() {
    assertEquals(Map.of("reimbursements", 2L, "total", 2L), waiting(officerIn("Tess Treasurer", "treasurer")));
    assertFalse(waiting(officerIn("Vic VP", "vice_president")).containsKey("reimbursements"), "deciding requests isn't finance");
  }

  @Test void reportedGroupPostsNeedThePostsSwitch() {
    var author = database.member("Ana Author", "member");
    var reporter = database.member("Cy Reporter", "member");
    UUID group = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, 'A')", group, semester);
    for (var m : List.of(author, reporter)) database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", group, semester, m.id());
    UUID post = database.bean(org.orgpoints.group.GroupPosts.class).post(author.id(), semester, "Hello");
    database.bean(org.orgpoints.group.PostReports.class).report(reporter.id(), post, null);
    assertEquals(Map.of("reportedPosts", 1L, "total", 1L), waiting(officerIn("Sam Social", "social")));
    assertFalse(waiting(officerIn("Tess Treasurer", "treasurer")).containsKey("reportedPosts"));
  }

  @Test void anOfficerWhoDecidesNothingGetsZero() {
    assertEquals(Map.of("total", 0L), waiting(officerIn("Fay Fundraising", "fundraising")));
  }

  @Test void membersAndSignedOutCallersAreRefused() {
    var controller = new OfficerController(database.bean(MemberAccess.class), database.bean(OfficerService.class), database.bean(EventService.class),
        database.bean(org.orgpoints.events.RotatingQr.class), database.bean(AuditLog.class), database.bean(OfficerExports.class));
    var user = mock(OidcUser.class);
    when(user.getEmailVerified()).thenReturn(true); when(user.getEmail()).thenReturn("alex.member@example.com"); when(user.getSubject()).thenReturn("alex-subject");
    for (OidcUser caller : new OidcUser[] {user, null}) {
      assertEquals(HttpStatus.FORBIDDEN, assertThrows(ApiException.class, () -> controller.waiting(caller, semester)).status);
    }
  }
}
