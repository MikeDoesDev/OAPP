package org.orgpoints;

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
    assertEquals(Positions.ALL, perms(treasurer));
    assertEquals(Set.of(), perms(member));
    appoint();
    assertEquals(Set.of(), perms(treasurer));
    assertEquals(Positions.ALL, perms(admin));
    assertEquals(Positions.NO_POSITION, perms(plainOfficer)); // no position yet: every tool but assigning positions
    assertFalse(perms(plainOfficer).contains("positions"));
  }

  @Test
  void theApprovedTableIsTheStartingPoint() {
    appoint();
    assertEquals(Set.of("events_all", "requests_all", "points_correct", "gd", "posts", "roster", "semesters", "positions"), perms(president));
    assertEquals(Set.of("events_all", "requests_all", "points_correct", "gd", "posts", "roster", "semesters"), perms(vp));
    assertEquals(Set.of("events_brotherhood", "requests_brotherhood"), perms(brotherhood));
    var matrix = positions.matrix();
    assertEquals("admin", matrix.getFirst().get("key"));
    assertEquals(Positions.PERMISSIONS, matrix.getFirst().get("permissions"));
    assertEquals(List.of("events_all", "posts"), matrix.stream().filter(r -> "social".equals(r.get("key"))).findFirst().orElseThrow().get("permissions"));
    assertEquals(List.of("gd"), matrix.stream().filter(r -> "fundraising".equals(r.get("key"))).findFirst().orElseThrow().get("permissions"));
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
    assertEquals(Set.of("points_correct"), perms(treasurer));
    assertTrue(positions.setPermission(admin, "brotherhood", "requests_brotherhood", false));
    assertEquals(Set.of("events_brotherhood"), perms(brotherhood));
    assertEquals(List.of("Treasurer can now correct points (adjustments and removed credit).", "Brotherhood can no longer decide Brotherhood point requests."),
        database.db().queryForList("SELECT detail FROM audit_log WHERE action = 'POSITION_PERMISSION_CHANGED' ORDER BY created_at, detail DESC", String.class));
  }
}
