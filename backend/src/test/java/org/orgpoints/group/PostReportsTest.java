package org.orgpoints.group;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;

/** T38: members report a group post; officers with the "posts" switch see only reported posts, and remove or dismiss. */
class PostReportsTest {
  static TestDatabase database;
  GroupPosts posts;
  PostReports reports;
  UUID semester;
  MemberAccess.Member alex, ben, cal, outsider, social, treasurer;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    posts = database.bean(GroupPosts.class);
    reports = database.bean(PostReports.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    alex = database.member("Alex Member", "member");
    ben = database.member("Ben Hardy", "member");
    cal = database.member("Cal Member", "member");
    outsider = database.member("Omar Other", "member");
    officerIn("Ada Admin", "admin"); // switches only apply once an Admin exists
    social = officerIn("Sam Social", "social"); // has the posts switch
    treasurer = officerIn("Tess Treasurer", "treasurer"); // doesn't
    group("A", alex, ben, cal);
    group("B", outsider);
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private void group(String name, MemberAccess.Member... members) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, ?)", id, semester, name);
    for (var m : members) database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", id, semester, m.id());
  }

  private ApiException error(Runnable r) { return assertThrows(ApiException.class, r::run); }
  private String code(Runnable r) { return error(r).code; }

  private List<String> audit(String action) {
    return database.db().queryForList("SELECT detail FROM audit_log WHERE action=? ORDER BY created_at", String.class, action);
  }

  @Test void onlyAnotherMemberOfTheGroupCanReport() {
    UUID id = posts.post(alex.id(), semester, "Hello");
    var outside = error(() -> reports.report(outsider.id(), id, "spam"));
    assertEquals(403, outside.status.value());
    assertEquals("GROUP_ACCESS", outside.code);
    assertEquals("GROUP_ACCESS", code(() -> reports.report(social.id(), id, null)), "being an officer opens nothing");
    var own = error(() -> reports.report(alex.id(), id, null));
    assertEquals(403, own.status.value());
    assertEquals("OWN_POST", own.code);
    assertEquals("INVALID_REPORT", code(() -> reports.report(ben.id(), id, "x".repeat(281))));
    assertTrue(audit("GROUP_POST_REPORTED").isEmpty());
  }

  @SuppressWarnings("unchecked")
  @Test void oneReportPerMemberAndTheGroupSeesNothing() {
    UUID id = posts.post(alex.id(), semester, "Hello");
    reports.report(ben.id(), id, "  ");
    reports.report(ben.id(), id, " Not OK ");
    reports.report(cal.id(), id, null);

    var open = reports.open(social);
    assertEquals(1, open.size());
    var post = open.getFirst();
    assertEquals("Hello", post.get("body"));
    assertEquals("Alex Member", post.get("author"));
    assertEquals("A", post.get("group_name"));
    assertEquals("Fall 2026", post.get("semester_name"));
    var rows = (List<Map<String, Object>>) post.get("reports");
    assertEquals(2, rows.size(), "reporting again updates the report");
    assertEquals("Ben Hardy", rows.getFirst().get("reporter"));
    assertEquals("Not OK", rows.getFirst().get("reason"));
    assertNull(rows.get(1).get("reason"), "the reason is optional");
    assertEquals(3, audit("GROUP_POST_REPORTED").size(), "every report is audited");

    var seen = posts.list(cal.id(), semester).getFirst();
    assertFalse(seen.containsKey("reports"));
    assertEquals(Set.of("id", "member_id", "display_name", "has_photo", "photo_revision", "body", "created_at", "edited_at", "mine", "removed", "reactions"),
        seen.keySet(), "the feed says nothing about reports");
    assertEquals(false, seen.get("removed"));
  }

  @Test void theListShowsOnlyReportedPostsAndNeedsThePostsSwitch() {
    UUID reported = posts.post(alex.id(), semester, "Reported");
    posts.post(alex.id(), semester, "Fine");
    posts.post(outsider.id(), semester, "Other group");
    reports.report(ben.id(), reported, null);
    assertEquals(List.of(reported), reports.open(social).stream().map(p -> p.get("id")).toList());

    for (Runnable r : List.<Runnable>of(() -> reports.open(treasurer), () -> reports.remove(treasurer, reported),
        () -> reports.dismiss(treasurer, reported), () -> reports.open(alex))) {
      var e = error(r);
      assertEquals(403, e.status.value());
      assertEquals("POSITION_LIMIT", e.code);
    }
    assertEquals("GROUP_ACCESS", code(() -> posts.list(social.id(), semester)), "the posts switch opens no group feed");
  }

  @SuppressWarnings("unchecked")
  @Test void removeHidesThePostAndIsAudited() {
    UUID id = posts.post(alex.id(), semester, "Bad");
    posts.react(cal.id(), id, "🔥", true);
    reports.report(ben.id(), id, "rude");
    reports.remove(social, id);

    assertTrue(reports.open(social).isEmpty());
    for (var viewer : List.of(alex, cal)) {
      var seen = posts.list(viewer.id(), semester).getFirst();
      assertEquals(true, seen.get("removed"), "the group sees it was removed, in its place");
      assertNull(seen.get("body"));
      assertTrue(((List<Object>) seen.get("reactions")).isEmpty(), "reactions go with it");
    }
    assertEquals(1, audit("GROUP_POST_REMOVED").size());
    assertEquals("REMOVED", database.db().queryForObject("SELECT resolution FROM group_post_reports WHERE post_id=?", String.class, id));

    assertEquals("POST_REMOVED", code(() -> posts.edit(alex.id(), id, "Edited")));
    assertEquals("POST_REMOVED", code(() -> posts.react(cal.id(), id, "👍", true)));
    assertEquals("POST_REMOVED", code(() -> reports.report(cal.id(), id, null)));
    assertEquals("NOT_REPORTED", code(() -> reports.remove(social, id)), "only once");
    assertEquals(0, posts.unread(ben.id(), semester), "a removed post isn't unread");
  }

  @Test void dismissClosesTheReportsAndKeepsThePost() {
    UUID id = posts.post(alex.id(), semester, "Fine really");
    reports.report(ben.id(), id, null);
    reports.report(cal.id(), id, null);
    reports.dismiss(social, id);

    assertTrue(reports.open(social).isEmpty());
    assertEquals("Fine really", posts.list(ben.id(), semester).getFirst().get("body"));
    assertEquals(List.of("Dismissed 2 reports on group post " + id + "; the post stays."), audit("GROUP_POST_REPORTS_DISMISSED"));
    assertEquals("NOT_REPORTED", code(() -> reports.dismiss(social, id)));

    reports.report(ben.id(), id, "again");
    assertEquals(1, reports.open(social).size(), "a new report reopens it");
  }

  @Test void nobodyActsOnAPostWithoutOpenReportsOrOnTheirOwn() {
    UUID unreported = posts.post(alex.id(), semester, "Hello");
    assertEquals("NOT_REPORTED", code(() -> reports.remove(social, unreported)));
    assertEquals("NOT_REPORTED", code(() -> reports.dismiss(social, unreported)));

    var officerInGroup = officerIn("Gil Group", "social");
    var dee = database.member("Dee Member", "member");
    group("C", officerInGroup, dee);
    UUID own = posts.post(officerInGroup.id(), semester, "Mine");
    reports.report(dee.id(), own, null);
    assertEquals("OWN_POST", code(() -> reports.dismiss(officerInGroup, own)));

    UUID deleted = posts.post(alex.id(), semester, "Gone");
    reports.report(ben.id(), deleted, null);
    posts.delete(alex.id(), deleted);
    assertFalse(reports.open(social).stream().anyMatch(p -> deleted.equals(p.get("id"))), "a deleted post leaves the list");
  }
}
