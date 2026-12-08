package org.orgpoints.officer;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;

/** docs/decisions.md D1: scoped roles grant exactly their scope and never officer access. */
class ResponsibilitiesTest {
  static TestDatabase database;
  Responsibilities roles;
  UUID semester;
  MemberAccess.Member admin, headCca, cca, otherCca, candidate, otherCandidate, gd, member;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    database.clock().set("2026-11-10T18:00:00Z");
    roles = database.bean(Responsibilities.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    admin = database.member("Ada Admin", "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, 'admin')", admin.id());
    headCca = database.member("Hana Head", "member");
    cca = database.member("Cole Advisor", "member");
    otherCca = database.member("Omar Advisor", "member");
    candidate = database.member("Cam Candidate", "member");
    otherCandidate = database.member("Cara Candidate", "member");
    gd = database.member("Gus GD", "member");
    member = database.member("Max Member", "member");
  }

  private String code(Runnable action) { return assertThrows(ApiException.class, action::run).code; }

  @SuppressWarnings("unchecked")
  @Test void advisorsSeeOnlyTheirOwnMembersAndNeverBecomeOfficers() {
    roles.set(admin, headCca.id(), "head_cca", true, null);
    roles.set(headCca, cca.id(), "cca", true, null);
    roles.set(headCca, otherCca.id(), "cca", true, null);
    roles.assign(headCca, candidate.id(), cca.id());
    roles.assign(headCca, otherCandidate.id(), otherCca.id());

    assertEquals("member", database.db().queryForObject("SELECT role FROM members WHERE id=?", String.class, cca.id()), "not an officer");
    assertEquals(LocalDate.parse("2027-05-31"), database.db().queryForObject(
        "SELECT ends_on FROM responsibilities WHERE member_id=? AND role='cca'", java.sql.Date.class, cca.id()).toLocalDate(), "ends at the May handover");

    var mine = roles.workspace(cca, semester);
    var members = (List<Map<String, Object>>) mine.get("myMembers");
    assertEquals(List.of("Cam Candidate"), members.stream().map(m -> m.get("display_name")).toList());
    assertTrue(members.getFirst().containsKey("categories"), "points");
    assertTrue(members.getFirst().containsKey("checkIns"), "attendance");
    assertFalse(members.getFirst().containsKey("email"), "no contact details");
    assertFalse(mine.containsKey("advisors"), "a CCA doesn't see other advisors' groups");

    var head = roles.workspace(headCca, semester);
    var advisors = (List<Map<String, Object>>) head.get("advisors");
    // The Head CCA can do everything an advisor can, including having members, so they're listed too.
    assertEquals(List.of("Cole Advisor", "Hana Head", "Omar Advisor"), advisors.stream().map(a -> a.get("display_name")).toList());

    var nobody = roles.workspace(member, semester);
    assertEquals(List.of(), nobody.get("roles"));
    assertFalse(nobody.containsKey("myMembers"));
    assertFalse(nobody.containsKey("advisors"));
  }

  @Test void onlyTheRightPeopleCanGrantAndAssign() {
    roles.set(admin, headCca.id(), "head_cca", true, null);
    roles.set(headCca, cca.id(), "cca", true, null);
    assertEquals("RESPONSIBILITY_LIMIT", code(() -> roles.set(headCca, gd.id(), "gd_marketing", true, null)), "Head CCA grants CCA only");
    assertEquals("RESPONSIBILITY_LIMIT", code(() -> roles.set(headCca, member.id(), "head_cca", true, null)));
    assertEquals("RESPONSIBILITY_LIMIT", code(() -> roles.set(cca, member.id(), "cca", true, null)), "a CCA can't appoint");
    assertEquals("RESPONSIBILITY_LIMIT", code(() -> roles.assign(cca, candidate.id(), cca.id())), "a CCA can't assign");
    assertEquals("RESPONSIBILITY_LIMIT", code(() -> roles.assign(member, candidate.id(), cca.id())));
    assertEquals("INVALID_RESPONSIBILITY", code(() -> roles.assign(headCca, candidate.id(), member.id())), "only advisors can have members");
    assertEquals("INVALID_RESPONSIBILITY", code(() -> roles.set(admin, member.id(), "cca", true, LocalDate.parse("2026-01-01"))), "end date in the past");
    assertEquals(2, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'RESPONSIBILITY_GRANTED'", Integer.class),
        "both grants audited; refused attempts change nothing");
  }

  @Test void removedOrLapsedRolesGiveNothing() {
    roles.set(admin, cca.id(), "cca", true, LocalDate.parse("2026-12-01"));
    roles.assign(admin, candidate.id(), cca.id());
    assertTrue(roles.active(cca.id()).contains("cca"));

    database.clock().set("2026-12-02T18:00:00Z"); // past the end date
    assertFalse(roles.active(cca.id()).contains("cca"));
    assertFalse(roles.workspace(cca, semester).containsKey("myMembers"));

    roles.set(admin, cca.id(), "cca", true, null); // renewed
    assertTrue(roles.active(cca.id()).contains("cca"));
    roles.set(admin, cca.id(), "cca", false, null); // removed
    assertFalse(roles.active(cca.id()).contains("cca"));
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM cca_assignments WHERE cca_id=?", Integer.class, cca.id()),
        "their members go back to unassigned");
  }

  @Test void theGdRoleIsGladiatorDashOnly() {
    roles.set(admin, gd.id(), "gd_logistics", true, null);
    assertTrue(Responsibilities.holdsAny(database.db(), gd.id(), Responsibilities.GD));
    assertFalse(Responsibilities.holdsAny(database.db(), member.id(), Responsibilities.GD));
    assertEquals(Boolean.TRUE, roles.workspace(gd, semester).get("gd"));
    assertFalse(roles.workspace(gd, semester).containsKey("myMembers"), "no member points");
    assertEquals("member", database.db().queryForObject("SELECT role FROM members WHERE id=?", String.class, gd.id()));
    var describe = Responsibilities.describe();
    assertTrue(describe.containsKey("gd_marketing") && describe.containsKey("gd_logistics"));
  }
}
