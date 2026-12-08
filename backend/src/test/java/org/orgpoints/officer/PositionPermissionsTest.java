package org.orgpoints.officer;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.orgpoints.TestDatabase;
import org.orgpoints.events.EventService;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.points.PointRequestService;

/** What each position can do (scoped permissions), against a real PostgreSQL. */
class PositionPermissionsTest {
  static TestDatabase database;
  Positions positions;
  EventService events;
  PointRequestService requests;
  UUID fall;
  MemberAccess.Member admin, president, vp, treasurer, brotherhood, plainOfficer, member;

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
    events = database.bean(EventService.class);
    requests = database.bean(PointRequestService.class);
    fall = database.semester("Fall 2026", "2026-08-15", "2026-12-11");
    admin = database.member("Andrew Admin", "officer");
    president = database.member("Pat President", "officer");
    vp = database.member("Val Vice", "officer");
    treasurer = database.member("Tess Treasurer", "officer");
    brotherhood = database.member("Bo Brotherhood", "officer");
    plainOfficer = database.member("Olly Officer", "officer");
    member = database.member("Max Member", "member");
  }

  private void appoint() {
    positions.set(admin, admin.id(), "admin", true);
    positions.set(admin, president.id(), "president", true);
    positions.set(admin, vp.id(), "vice_president", true);
    positions.set(admin, treasurer.id(), "treasurer", true);
    positions.set(admin, brotherhood.id(), "brotherhood", true);
  }

  private Set<String> perms(MemberAccess.Member m) {
    return Positions.permissions(database.db(), m);
  }

  private String code(Runnable action) {
    return assertThrows(ApiException.class, action::run).code;
  }

  private UUID event(String category, boolean calendarOnly) {
    UUID id = events.create(admin, new EventService.CreateEvent(category + " night", fall, category, 2,
        Instant.parse("2026-11-12T01:00:00Z"), Instant.parse("2026-11-12T03:00:00Z"))).id();
    if (calendarOnly) database.db().update("UPDATE events SET kind='CALENDAR', category=NULL, points=0 WHERE id=?", id);
    return id;
  }

  @Test
  void nothingIsLimitedUntilAnAdminExists() {
    positions.set(admin, treasurer.id(), "treasurer", true);
    // Implicit tools (never challenges or finance) plus the Treasurer's own switch, finance (V40).
    var beforeAdmin = new java.util.HashSet<>(Positions.IMPLICIT);
    beforeAdmin.add("finance");
    assertEquals(beforeAdmin, perms(treasurer));
    assertEquals(Set.of(), perms(member));
    appoint();
    assertEquals(Set.of("finance"), perms(treasurer));
    assertEquals(Positions.ALL, perms(admin));
    assertEquals(Positions.NO_POSITION, perms(plainOfficer)); // no position yet: every tool but assigning positions
    assertFalse(perms(plainOfficer).contains("positions"));
  }

  @Test
  void theApprovedTableIsTheStartingPoint() {
    appoint();
    assertEquals(Set.of("events_all", "requests_all", "points_correct", "gd", "posts", "challenges", "roster", "semesters", "positions", "finance"), perms(president));
    assertEquals(Set.of("events_all", "requests_all", "points_correct", "gd", "posts", "challenges", "roster", "semesters"), perms(vp));
    assertEquals(Set.of("events_brotherhood", "requests_brotherhood"), perms(brotherhood));
    var matrix = positions.matrix();
    assertEquals("admin", matrix.getFirst().get("key"));
    assertEquals(Positions.PERMISSIONS, matrix.getFirst().get("permissions"));
    // V38 (Andrew, 2 Dec 2026): Social oversees no other area; Gladiator Dash is President, VP and the GD leads.
    assertEquals(List.of("posts"), matrix.stream().filter(r -> "social".equals(r.get("key"))).findFirst().orElseThrow().get("permissions"));
    assertEquals(List.of(), matrix.stream().filter(r -> "fundraising".equals(r.get("key"))).findFirst().orElseThrow().get("permissions"));
  }

  @Test
  void categoryChairsRunTheirOwnEventsAndRequestsOnly() {
    appoint();
    var db = database.db();
    UUID bhood = event("Brotherhood", false), service = event("Service", false), calendar = event("Service", true);
    Positions.requireEventCategory(db, brotherhood, "Brotherhood");
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireEventCategory(db, brotherhood, "Service")));
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireEventCategory(db, brotherhood, "Leadership")));
    Positions.requireEvent(db, brotherhood, bhood);
    Positions.requireEvent(db, brotherhood, calendar); // calendar-only: the edit then checks the category it is given
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireEvent(db, brotherhood, service)));
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireEvent(db, treasurer, bhood)));

    UUID bhoodRequest = requests.submit(member.id(), new PointRequestService.NewRequest(fall, "OTHER", null, "Brotherhood", 2, LocalDate.parse("2026-11-08"), "Helped at the tailgate", null));
    UUID serviceRequest = requests.submit(member.id(), new PointRequestService.NewRequest(fall, "OTHER", null, "Service", 2, LocalDate.parse("2026-11-08"), "Food bank shift", null));
    Positions.requirePointRequest(db, brotherhood, bhoodRequest);
    assertEquals("POSITION_LIMIT", code(() -> Positions.requirePointRequest(db, brotherhood, serviceRequest)));
    Positions.requirePointRequest(db, vp, serviceRequest);
    assertEquals("POSITION_LIMIT", code(() -> Positions.requirePermission(db, treasurer, "points_correct", "correcting points")));
  }

  @Test
  void thePresidentAssignsPositionsButNotAdmin() {
    appoint();
    assertTrue(positions.set(president, plainOfficer.id(), "social", true));
    assertEquals("ADMIN_REQUIRED", code(() -> positions.set(president, plainOfficer.id(), "admin", true)));
    assertEquals("POSITION_LIMIT", code(() -> positions.set(vp, member.id(), "service", true)));
  }

  @Test
  void onlyAnAdminChangesTheSwitchesAndEachChangeIsAudited() {
    appoint();
    assertEquals("ADMIN_REQUIRED", code(() -> positions.setPermission(president, "treasurer", "points_correct", true)));
    assertEquals("ADMIN_HAS_ALL", code(() -> positions.setPermission(admin, "admin", "gd", false)));
    assertEquals("INVALID_PERMISSION", code(() -> positions.setPermission(admin, "treasurer", "everything", true)));

    assertTrue(positions.setPermission(admin, "treasurer", "points_correct", true));
    assertFalse(positions.setPermission(admin, "treasurer", "points_correct", true));
    assertEquals(Set.of("points_correct", "finance"), perms(treasurer));
    assertTrue(positions.setPermission(admin, "brotherhood", "requests_brotherhood", false));
    assertEquals(Set.of("events_brotherhood"), perms(brotherhood));
    assertEquals(List.of("Treasurer can now correct points (adjustments and removed credit).", "Brotherhood can no longer decide Brotherhood point requests and absences."),
        database.db().queryForList("SELECT detail FROM audit_log WHERE action = 'POSITION_PERMISSION_CHANGED' ORDER BY created_at, detail DESC", String.class));
  }

  @Test
  void theLeadershipPositionRunsLeadershipEventsRequestsAndChallengesInEverySemester() {
    var db = database.db();
    var spring = database.semester("Spring 2027", "2027-01-19", "2027-05-11");
    var leader = database.member("Lee Leadership", "officer");
    // Before any Admin exists, officers still don't get challenges unless a position or appointment says so.
    assertFalse(Positions.leadsChallenges(db, plainOfficer.id(), fall));
    assertFalse(perms(plainOfficer).contains("challenges"));

    appoint();
    positions.set(admin, leader.id(), "leadership", true);
    assertEquals(Set.of("events_leadership", "requests_leadership", "challenges"), perms(leader));
    assertTrue(Positions.leadsChallenges(db, leader.id(), fall));
    assertTrue(Positions.leadsChallenges(db, leader.id(), spring));
    assertTrue(Positions.leadsChallenges(db, admin.id(), fall));
    assertTrue(Positions.leadsChallenges(db, president.id(), fall));
    assertFalse(Positions.leadsChallenges(db, plainOfficer.id(), fall));
    assertFalse(Positions.leadsChallenges(db, brotherhood.id(), fall));

    Positions.requireEventCategory(db, leader, "Leadership");
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireEventCategory(db, leader, "Service")));
    UUID request = requests.submit(member.id(), new PointRequestService.NewRequest(fall, "OTHER", null, "Leadership", 2, LocalDate.parse("2026-11-08"), "Ran the workshop", null));
    Positions.requirePointRequest(db, leader, request);
    assertEquals("POSITION_LIMIT", code(() -> Positions.requirePointRequest(db, brotherhood, request)));

    // A per-semester appointment still works on its own, for that semester only.
    db.update("INSERT INTO leadership_officers (member_id, semester_id, appointed_by) VALUES (?, ?, ?)", member.id(), fall, admin.id());
    assertTrue(Positions.leadsChallenges(db, member.id(), fall));
    assertFalse(Positions.leadsChallenges(db, member.id(), spring));

    // The Admin can switch challenges off for the position; losing officer access ends it too.
    positions.setPermission(admin, "leadership", "challenges", false);
    assertFalse(Positions.leadsChallenges(db, leader.id(), fall));
    positions.setPermission(admin, "leadership", "challenges", true);
    db.update("UPDATE members SET role = 'member' WHERE id = ?", leader.id());
    assertFalse(Positions.leadsChallenges(db, leader.id(), fall));
  }
}
