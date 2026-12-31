package org.orgpoints.members;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.platform.ApiException;
import org.orgpoints.roster.RosterService;

/** docs/decisions.md D6-D7: alumni keep their history, leave the active roster, and see only people, never points. */
class AlumniTest {
  static TestDatabase database;
  Alumni alumni;
  ProfileService profiles;
  MemberAccess.Member officer, senior, junior, current;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    database.clock().set("2026-11-10T18:00:00Z");
    alumni = database.bean(Alumni.class);
    profiles = database.bean(ProfileService.class);
    officer = database.member("Olivia Officer", "officer");
    senior = database.member("Sam Senior", "member");
    junior = database.member("Jo Junior", "member");
    current = database.member("Cy Current", "member");
    var db = database.db();
    db.update("INSERT INTO member_profiles(member_id, grad_month, grad_year) VALUES (?, 5, 2026)", senior.id());
    db.update("INSERT INTO member_profiles(member_id, grad_month, grad_year) VALUES (?, 5, 2028)", junior.id());
    db.update("INSERT INTO member_profiles(member_id, grad_month, grad_year) VALUES (?, 5, 2026)", officer.id());
  }

  @Test void graduatesAreOfferedAndLeaveTheActiveRosterButStayInTheDirectory() {
    var offered = alumni.graduates().stream().map(r -> r.get("display_name")).toList();
    assertEquals(List.of("Olivia Officer", "Sam Senior"), offered, "graduation month passed; juniors aren't offered");

    assertEquals("STILL_AN_OFFICER", assertThrows(ApiException.class, () -> alumni.graduate(officer, List.of(officer.id()))).code,
        "officers hand over positions first");
    assertEquals(1, alumni.graduate(officer, List.of(senior.id())));
    var db = database.db();
    assertEquals(false, db.queryForObject("SELECT active FROM members WHERE id=?", Boolean.class, senior.id()), "off the active roster");
    assertTrue(Alumni.isAlumnus(db, senior.id()));
    assertEquals(1, db.queryForObject("SELECT count(*) FROM membership_history WHERE member_id=? AND change='BECAME_ALUMNUS'", Integer.class, senior.id()));

    var directory = profiles.directory(current.id());
    var row = directory.stream().filter(r -> r.get("id").equals(senior.id())).findFirst().orElseThrow();
    assertEquals(true, row.get("alumnus"), "alumni stay in the directory, marked");

    alumni.returnToRoster(officer, senior.id());
    assertFalse(Alumni.isAlumnus(db, senior.id()));
    assertEquals(true, db.queryForObject("SELECT active FROM members WHERE id=?", Boolean.class, senior.id()));
  }

  @Test void workProfileContactEmailAndMapFollowTheirRules() {
    alumni.graduate(officer, List.of(senior.id()));
    alumni.saveWork(senior.id(), new Alumni.WorkInput("ExxonMobil", "Reservoir engineer", "Energy: oil and gas", "houston",
        "sam@example.com", null, true, false));
    alumni.saveWork(current.id(), new Alumni.WorkInput("Intern Co", "Intern", "Other", "austin", null, null, false, false));

    assertEquals("sam@example.com", profiles.profile(current.id(), senior.id()).get("contact_email"), "visible by default (D6c)");
    alumni.saveWork(senior.id(), new Alumni.WorkInput("ExxonMobil", "Reservoir engineer", "Energy: oil and gas", "houston",
        "sam@example.com", false, true, false));
    assertNull(profiles.profile(current.id(), senior.id()).get("contact_email"), "hidden when the owner hides it");
    assertEquals("sam@example.com", profiles.profile(senior.id(), senior.id()).get("contact_email"), "always to the owner");
    assertFalse(profiles.directory(current.id()).getFirst().containsKey("contact_email"), "never in the directory list");

    var map = alumni.map();
    assertEquals(List.of("houston"), map.stream().map(m -> m.get("id")).toList(), "alumni only; a current member's city isn't on it");
    assertEquals(1L, ((Number) map.getFirst().get("people")).longValue());

    assertEquals("INVALID_ALUMNI", assertThrows(ApiException.class, () -> alumni.saveWork(senior.id(),
        new Alumni.WorkInput(null, null, "Underwater basketry", null, null, null, null, null))).code);
    assertEquals("INVALID_ALUMNI", assertThrows(ApiException.class, () -> alumni.saveWork(senior.id(),
        new Alumni.WorkInput(null, null, null, "paris", null, null, null, null))).code, "US metros only (D7)");
    assertEquals("INVALID_ALUMNI", assertThrows(ApiException.class, () -> alumni.saveWork(senior.id(),
        new Alumni.WorkInput(null, null, null, null, "not-an-email", null, null, null))).code);
  }

  @Test void alumniReachOnlyPeopleNeverPoints() {
    for (String path : List.of("/api/me", "/api/me/profile", "/api/me/profile/photo", "/api/me/work", "/api/members",
        "/api/members/3f0c1a2b-aaaa-bbbb-cccc-1234567890ab", "/api/members/3f0c1a2b-aaaa-bbbb-cccc-1234567890ab/photo", "/api/alumni/map", "/api/csrf",
        "/api/push/config", "/api/me/push-subscriptions", "/api/me/push-subscriptions/test", "/api/me/payout"))
      assertTrue(AlumniGate.allowed(path), path);
    for (String path : List.of("/api/me/progress", "/api/me/recap", "/api/me/events", "/api/me/attendance", "/api/me/points/Service", "/api/check-ins/x",
        "/api/semesters", "/api/community/documents", "/api/leadership/x/group", "/api/leadership/x/challenges", "/api/leadership/challenges/x/done", "/api/leadership/challenges/x/standings", "/api/group/x/members/y/week", "/api/group/x", "/api/group/x/weeks", "/api/group/x/goals/copy", "/api/group/goals/x/boxes/1", "/api/officer/roster", "/api/me/workspace",
        "/api/members/x/y/z", "/api/me/profilex", "/api/me/push-subscriptions/other",
        "/api/me/reimbursements", "/api/me/payout/x", "/api/finance/reimbursements"))
      assertFalse(AlumniGate.allowed(path), path);
  }

  @Test void alumniInvitationsStartAsAlumni() {
    var roster = database.bean(RosterService.class);
    var created = (Map<?, ?>) roster.invite(officer.id(), "old.friend@example.com", null, null, 1, true);
    var token = new org.springframework.security.oauth2.core.oidc.OidcIdToken("t", java.time.Instant.now(), java.time.Instant.now().plusSeconds(300),
        Map.of("sub", "sub-old", "email", "old.friend@example.com", "email_verified", true, "name", "Old Friend"));
    var user = new org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser(List.of(), token);
    assertEquals("approved", ((Map<?, ?>) roster.join((String) created.get("token"), user)).get("status"));
    UUID id = database.db().queryForObject("SELECT id FROM members WHERE email='old.friend@example.com'", UUID.class);
    assertTrue(Alumni.isAlumnus(database.db(), id));
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM membership_history WHERE member_id=? AND change='JOINED_AS_ALUMNUS'", Integer.class, id));
    assertThrows(ApiException.class, () -> roster.invite(officer.id(), null, java.time.LocalDate.parse("2026-12-15"), null, 5, true), "group links can't be alumni");
  }
}
