package org.orgpoints.officer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.*;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.orgpoints.TestDatabase;
import org.orgpoints.events.EventService;
import org.orgpoints.events.Semesters;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditService;

class OfficerToolsTest {
  static TestDatabase database;
  OfficerRoles roles;
  AuditService audit;
  MemberAccess.Member officer, member;
  UUID semester;
  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }
  @BeforeEach void setup() {
    database.reset(); roles = database.bean(OfficerRoles.class); audit = database.bean(AuditService.class);
    officer = database.member("Alex Officer", "officer"); member = database.member("Ben Member", "member");
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
  }
  String code(Runnable action) { return assertThrows(ApiException.class, action::run).code; }

  @Test void rolesAreAuthorizedAuditedAndKeepTheLastActiveOfficer() {
    assertEquals("FORBIDDEN", code(() -> roles.change(member.id(), member.id(), "officer", null, true)));
    assertEquals("LAST_OFFICER", code(() -> roles.change(officer.id(), officer.id(), "officer", null, false)));
    assertTrue(roles.change(officer.id(), member.id(), "officer", null, true));
    assertFalse(roles.change(officer.id(), member.id(), "officer", null, true));
    assertTrue(roles.change(officer.id(), officer.id(), "officer", null, false));
    assertEquals("FORBIDDEN", code(() -> roles.change(officer.id(), officer.id(), "officer", null, true)));
    assertEquals(2, database.db().queryForObject("SELECT count(*) FROM audit_log", Integer.class));
    database.db().update("UPDATE members SET active=false WHERE id=?", officer.id());
    assertEquals("INACTIVE_MEMBER", code(() -> roles.change(member.id(), officer.id(), "officer", null, true)));
    assertEquals("LAST_OFFICER", code(() -> roles.change(member.id(), member.id(), "officer", null, false)));
  }

  @Test void simultaneousSelfRevocationsLeaveOneActiveOfficer() throws Exception {
    roles.change(officer.id(), member.id(), "officer", null, true);
    var ready = new CountDownLatch(2); var go = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(2)) {
      var futures = List.of(officer.id(), member.id()).stream().map(id -> pool.submit(() -> {
        ready.countDown(); assertTrue(go.await(5, TimeUnit.SECONDS));
        try { roles.change(id, id, "officer", null, false); return "OK"; }
        catch (ApiException e) { return e.code; }
      })).toList();
      assertTrue(ready.await(5, TimeUnit.SECONDS)); go.countDown();
      var results = List.of(futures.get(0).get(10, TimeUnit.SECONDS), futures.get(1).get(10, TimeUnit.SECONDS));
      assertTrue(results.contains("OK")); assertTrue(results.contains("LAST_OFFICER"));
    }
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM members WHERE active AND role='officer'", Integer.class));
  }

  @Test void leadershipUsesSemesterAppointmentsAndExistingAudit() {
    roles.change(officer.id(), member.id(), "leadership", semester, true);
    assertEquals("member", database.db().queryForObject("SELECT role FROM members WHERE id=?", String.class, member.id()));
    assertFalse(roles.change(officer.id(), member.id(), "leadership", semester, true));
    roles.change(officer.id(), member.id(), "leadership", semester, false);
    assertEquals(2, database.db().queryForObject("SELECT count(*) FROM leadership_audit", Integer.class));
    database.bean(Semesters.class).setClosed(officer, semester, true);
    assertEquals("SEMESTER_CLOSED", code(() -> roles.change(officer.id(), member.id(), "leadership", semester, true)));
  }

  @Test void auditFiltersAllSourcesAndPaginatesTiesWithoutLosingRows() {
    roles.change(officer.id(), member.id(), "officer", null, true);
    roles.change(officer.id(), member.id(), "leadership", semester, true);
    database.bean(OfficerService.class).adjust(officer, new OfficerService.Adjustment(UUID.randomUUID(), member.id(), semester, "Service", 2, "Verified"));
    database.db().update("UPDATE audit_log SET created_at='2026-11-11T05:59:59Z'"); // Nov 10 Central
    database.db().update("UPDATE point_audit SET created_at='2026-11-11T06:00:00Z'"); // Nov 11 Central
    database.db().update("UPDATE leadership_audit SET created_at='2026-11-11T06:00:00Z'");
    var first = audit.search(semester, member.id(), officer.id(), null, null, null, 0, 1);
    var second = audit.search(semester, member.id(), officer.id(), null, null, null, 1, 1);
    assertEquals(3L, first.get("total")); assertNotEquals(first.get("rows"), second.get("rows"));
    assertEquals(1L, audit.search(semester, member.id(), officer.id(), null, LocalDate.parse("2026-11-10"), LocalDate.parse("2026-11-10"), 0, 25).get("total"));
    assertEquals(1L, audit.search(semester, null, null, "POINT_ADJUSTMENT", null, null, 0, 25).get("total"));
    assertEquals(0L, audit.search(semester, officer.id(), null, null, null, null, 0, 25).get("total"));
    assertEquals("INVALID_FILTER", code(() -> audit.search(null, null, null, null, null, null, -1, 25)));
    assertEquals("INVALID_FILTER", code(() -> audit.search(null, null, null, null, null, null, 0, 101)));
  }

  @Test void dashboardExcludesCancelledEventsAndRevokedAttendance() {
    var events = database.bean(EventService.class);
    var held = events.create(officer, new EventService.CreateEvent("Held", semester, "Service", 1,
        Instant.parse("2026-11-09T16:00:00Z"), Instant.parse("2026-11-09T17:00:00Z")));
    var cancelled = events.create(officer, new EventService.CreateEvent("Cancelled", semester, "Service", 1,
        Instant.parse("2026-11-10T16:00:00Z"), Instant.parse("2026-11-10T17:00:00Z")));
    database.db().update("UPDATE events SET closed=true,closed_at='2026-11-09T12:00:00Z' WHERE id=?", cancelled.id());
    events.create(officer, new EventService.CreateEvent("This week", semester, "Service", 1,
        Instant.parse("2026-11-12T16:00:00Z"), Instant.parse("2026-11-12T17:00:00Z"), null, true, "MSC", null));
    var service = database.bean(OfficerService.class);
    service.addAttendance(officer, held.id(), new OfficerService.Correction(UUID.randomUUID(), member.id(), semester, "Verified"));
    var summary = database.bean(OfficerDashboard.class).summary(semester);
    assertEquals(held.id(), ((Map<?, ?>) summary.get("lastEvent")).get("id"));
    assertEquals(1L, ((Map<?, ?>) summary.get("lastEvent")).get("attended"));
    assertEquals(1, ((List<?>) summary.get("upcoming")).size());
    database.db().update("UPDATE attendance SET revoked=true");
    assertEquals(0L, ((Map<?, ?>) database.bean(OfficerDashboard.class).summary(semester).get("lastEvent")).get("attended"));
  }

  @Test void everyControllerEndpointRejectsOrdinaryMembersAndAnonymousUsers() {
    var access = database.bean(MemberAccess.class);
    var controller = new OfficerToolsController(access, roles, audit, database.bean(OfficerDashboard.class), database.bean(Positions.class));
    var user = mock(OidcUser.class);
    when(user.getEmailVerified()).thenReturn(true); when(user.getEmail()).thenReturn("ben.member@example.com"); when(user.getSubject()).thenReturn("ben-subject");
    for (OidcUser caller : new OidcUser[] {user, null}) {
      assertThrows(ApiException.class, () -> controller.roles(caller, semester));
      assertThrows(ApiException.class, () -> controller.dashboard(caller, semester));
      assertThrows(ApiException.class, () -> controller.audit(caller, semester, null, null, null, null, null, 0, 25));
      assertThrows(ApiException.class, () -> controller.change(caller, member.id(), new OfficerToolsController.RoleChange("officer", null, true)));
      assertThrows(ApiException.class, () -> controller.positions(caller));
      assertThrows(ApiException.class, () -> controller.setPosition(caller, member.id(), new OfficerToolsController.PositionChange("admin", true)));
    }
  }
}
