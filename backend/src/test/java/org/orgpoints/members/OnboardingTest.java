package org.orgpoints.members;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.platform.ApiException;

class OnboardingTest {
  static TestDatabase database;
  Onboarding service;
  UUID member, other, fall, spring;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }

  @BeforeEach void seed() {
    database.reset();
    service = database.bean(Onboarding.class);
    member = database.member("New Member", "member").id();
    other = database.member("Another Member", "member").id();
    fall = database.semester("Fall", "2026-08-01", "2026-12-01");
    spring = database.semester("Spring", "2027-01-01", "2027-05-01");
  }

  @Test void reviewingAnEmptyRecordIsPersonalRetrySafeAndIndependentOfPendingCredit() {
    var start = service.summary(member, fall);
    assertEquals(0, start.completed());
    assertEquals(3, start.total());
    assertEquals(new Onboarding.ProfileStep("PROFILE", "TODO", List.of("cc_year", "major", "grad_month", "grad_year"),
        "/me?edit=1&field=cc_year"), start.steps().getFirst());
    assertEquals(new Onboarding.GroupStep("GROUP", "TODO", "UNASSIGNED", "/group"), start.steps().getLast());
    database.db().update("""
        INSERT INTO point_requests (id, semester_id, member_id, kind, category, points, activity_date, description)
        VALUES (?, ?, ?, 'OTHER', 'Service', 1, CURRENT_DATE, 'Setup')""", UUID.randomUUID(), fall, member);
    var reviewed = service.review(member, fall);
    var points = (Onboarding.PointsStep) reviewed.steps().get(1);
    assertNotNull(points.reviewedAt());
    assertEquals("DONE", points.state());
    assertEquals(1, points.pendingRequests());
    assertEquals(1, reviewed.completed());
    assertEquals(reviewed, service.review(member, fall));
    assertEquals(0, service.summary(other, fall).completed());
    assertEquals(0, service.summary(member, spring).completed());
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM point_adjustments", Integer.class));
  }

  @Test void derivesProfileAndGroupFromCurrentRecordsEvenForReturningMembers() {
    database.db().update("""
        INSERT INTO member_profiles(member_id,cc_year,major,grad_month,grad_year)
        VALUES (?,26,'Design',5,2028)""", member);
    UUID group = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups(id,semester_id,name) VALUES (?,?,'Oak')", group, fall);
    database.db().update("INSERT INTO group_members(group_id,semester_id,member_id) VALUES (?,?,?)", group, fall, member);
    assertEquals(2, service.summary(member, fall).completed());
    assertEquals(new Onboarding.GroupStep("GROUP", "DONE", "ASSIGNED", "/group/challenges"), service.summary(member, fall).steps().getLast());
    assertEquals(3, service.review(member, fall).completed());
    var next = service.summary(member, spring);
    assertEquals(new Onboarding.ProfileStep("PROFILE", "DONE", List.of(), "/me?edit=1"), next.steps().getFirst());
    assertEquals(new Onboarding.PointsStep("POINTS", "TODO", null, 0, "/attendance"), next.steps().get(1));
    assertEquals(1, next.completed());
    database.db().update("UPDATE member_profiles SET major=NULL WHERE member_id=?",member);
    assertEquals(new Onboarding.ProfileStep("PROFILE", "TODO", List.of("major"), "/me?edit=1&field=major"),
        service.summary(member, spring).steps().getFirst());
  }

  @Test void dismissalFollowsTheMemberAcrossSemestersAndCanBeUndone() {
    assertFalse(service.summary(member, fall).dismissed());
    assertTrue(service.dismiss(member, fall, true).dismissed());
    assertTrue(service.dismiss(member, fall, true).dismissed());
    assertTrue(service.summary(member, spring).dismissed());
    assertFalse(service.summary(other, fall).dismissed());
    assertFalse(service.dismiss(member, spring, false).dismissed());
    assertFalse(service.summary(member, fall).dismissed());
    assertThrows(ApiException.class, () -> service.dismiss(member, UUID.randomUUID(), true));
    assertFalse(service.summary(member, fall).dismissed());
  }

  @Test void rejectsUnknownSemesterBeforeWritingAnAcknowledgment() {
    assertThrows(ApiException.class, () -> service.review(member, UUID.randomUUID()));
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM member_points_reviews", Integer.class));
  }
}
