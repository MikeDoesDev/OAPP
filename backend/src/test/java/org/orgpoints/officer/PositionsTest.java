package org.orgpoints.officer;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.members.ProfileService;
import org.orgpoints.platform.ApiException;

/** Leadership positions and the Admin rules, against a real PostgreSQL. */
class PositionsTest {
  static TestDatabase database;
  Positions positions;
  OfficerRoles roles;
  ProfileService profiles;
  MemberAccess.Member andrew;
  MemberAccess.Member olivia;
  MemberAccess.Member max;

  @BeforeAll
  static void start() throws Exception {
    database = TestDatabase.start();
  }

  @AfterAll
  static void stop() throws Exception {
    database.close();
  }

  @BeforeEach
  void seed() {
    database.reset();
    positions = database.bean(Positions.class);
    roles = database.bean(OfficerRoles.class);
    profiles = database.bean(ProfileService.class);
    andrew = database.member("Andrew Admin", "officer");
    olivia = database.member("Olivia Officer", "officer");
    max = database.member("Max Member", "member");
  }

  private String code(Runnable action) {
    return assertThrows(ApiException.class, action::run).code;
  }

  private List<String> actions() {
    return database.db().queryForList("SELECT action FROM audit_log ORDER BY created_at, action", String.class);
  }

  @Test
  void theFirstAdminIsMadeByAnOfficerAndThenOnlyAdminsAssign() {
    assertTrue(positions.canAdmin(olivia)); // nobody is Admin yet: officers keep today's powers
    assertFalse(positions.canAdmin(max));
    assertTrue(positions.set(andrew, andrew.id(), "admin", true));
    assertTrue(positions.adminExists());
    assertFalse(positions.canAdmin(olivia));
    assertEquals("POSITION_LIMIT", code(() -> positions.set(olivia, max.id(), "president", true))); // no position: can't assign them
    assertEquals("ADMIN_REQUIRED", code(() -> positions.set(olivia, olivia.id(), "admin", true)));

    // Giving a member a position gives them officer access with it.
    assertTrue(positions.set(andrew, max.id(), "president", true));
    assertFalse(positions.set(andrew, max.id(), "president", true)); // already held
    assertEquals("officer", database.db().queryForObject("SELECT role FROM members WHERE id = ?", String.class, max.id()));
    assertTrue(positions.set(andrew, max.id(), "treasurer", true));
    assertEquals(List.of("President", "Treasurer"), positions.titles(max.id()));
    assertEquals(List.of("president", "treasurer"), positions.keysByMember().get(max.id()));
    assertTrue(actions().containsAll(List.of("POSITION_GRANTED", "OFFICER_GRANTED")));
    assertEquals("INVALID_POSITION", code(() -> positions.set(andrew, max.id(), "king", true)));

    // Removing one of several positions keeps officer access; removing the last one ends it.
    assertTrue(positions.set(andrew, max.id(), "treasurer", false));
    assertEquals("officer", database.db().queryForObject("SELECT role FROM members WHERE id = ?", String.class, max.id()));
    assertTrue(actions().contains("POSITION_REMOVED"));
    assertTrue(positions.set(andrew, max.id(), "president", false));
    assertEquals("member", database.db().queryForObject("SELECT role FROM members WHERE id = ?", String.class, max.id()));
    assertTrue(actions().contains("OFFICER_REVOKED"));
  }

  @Test
  void theLastOfficerKeepsTheirLastPosition() {
    // Olivia stops being an officer, so Max (made an officer by a position) becomes the only officer besides Andrew.
    positions.set(andrew, andrew.id(), "admin", true);
    positions.set(andrew, max.id(), "service", true);
    database.db().update("UPDATE members SET role = 'member' WHERE id IN (?, ?)", olivia.id(), andrew.id());
    database.db().update("DELETE FROM member_positions WHERE member_id = ?", andrew.id());
    // Max is now the only officer: as the only Admin-less officer, nothing may take his last position.
    var maxMember = new MemberAccess.Member(max.id(), "Max Member", "officer");
    assertEquals("LAST_OFFICER", code(() -> positions.set(maxMember, max.id(), "service", false)));
    assertEquals(List.of("Service"), positions.titles(max.id()));
  }

  @Test
  void adminsAreProtected() {
    positions.set(andrew, andrew.id(), "admin", true);
    assertEquals("LAST_ADMIN", code(() -> positions.set(andrew, andrew.id(), "admin", false)));
    positions.set(andrew, olivia.id(), "admin", true);
    // Another Admin can't remove Andrew, and nobody can revoke an Admin's officer access.
    assertEquals("ADMIN_PROTECTED", code(() -> positions.set(olivia, andrew.id(), "admin", false)));
    assertEquals("ADMIN_PROTECTED", code(() -> roles.change(olivia.id(), andrew.id(), "officer", null, false)));
    // Andrew can step down himself now that Olivia is also Admin. It was his only position, so he's a member again.
    assertTrue(positions.set(andrew, andrew.id(), "admin", false));
    assertEquals("member", database.db().queryForObject("SELECT role FROM members WHERE id = ?", String.class, andrew.id()));
    assertEquals("FORBIDDEN", code(() -> roles.change(andrew.id(), max.id(), "officer", null, true)));
    // A non-Admin officer can't grant officer access directly either.
    var vp = database.member("Val Vice", "officer");
    positions.set(olivia, vp.id(), "vice_president", true);
    assertEquals("ADMIN_REQUIRED", code(() -> roles.change(vp.id(), max.id(), "officer", null, true)));
  }

  @Test
  void revokingOfficerAccessTakesTheirPositionsAndProfilesShowPositions() {
    positions.set(andrew, andrew.id(), "admin", true);
    positions.set(andrew, max.id(), "service", true);
    positions.set(andrew, max.id(), "social", true);
    assertEquals("Service, Social", profiles.profile(andrew.id(), max.id()).get("positions"));
    var listed = profiles.directory().stream().filter(r -> max.id().equals(r.get("id"))).findFirst().orElseThrow();
    assertEquals("Service, Social", listed.get("positions"));
    assertEquals("Admin", profiles.profile(max.id(), andrew.id()).get("positions"));

    assertTrue(roles.change(andrew.id(), max.id(), "officer", null, false));
    assertEquals(List.of(), positions.titles(max.id()));
    assertNull(profiles.profile(andrew.id(), max.id()).get("positions"));
    @SuppressWarnings("unchecked")
    var row = roles.list(database.semester("Fall 2026", "2026-08-15", "2026-12-11")).stream()
        .filter(r -> andrew.id().equals(r.get("id"))).findFirst().orElseThrow();
    assertEquals(List.of("admin"), row.get("positions"));
    assertFalse(UUID.randomUUID().equals(andrew.id()));
  }
}
