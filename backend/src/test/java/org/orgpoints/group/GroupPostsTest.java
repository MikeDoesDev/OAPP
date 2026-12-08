package org.orgpoints.group;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;

/** docs/mobile-ux-plan.md item 4: posts and reactions stay inside the group, like goals. */
class GroupPostsTest {
  static TestDatabase database;
  GroupPosts posts;
  UUID semester;
  MemberAccess.Member alex, ben, outsider, officer;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    posts = database.bean(GroupPosts.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    alex = database.member("Alex Member", "member");
    ben = database.member("Ben Hardy", "member");
    outsider = database.member("Omar Other", "member");
    officer = database.member("Olivia Officer", "officer");
    group("A", alex, ben);
    group("B", outsider);
  }

  private void group(String name, MemberAccess.Member... members) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, ?)", id, semester, name);
    for (var m : members) database.db().update("INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)", id, semester, m.id());
  }

  private String code(Runnable r) { return assertThrows(ApiException.class, r::run).code; }

  @SuppressWarnings("unchecked")
  @Test void aPostReachesTheGroupAndOnlyTheGroup() {
    UUID id = posts.post(alex.id(), semester, "  Lift at 6 tomorrow?  ");
    var seen = posts.list(ben.id(), semester);
    assertEquals(1, seen.size());
    assertEquals("Lift at 6 tomorrow?", seen.getFirst().get("body"));
    assertEquals(false, seen.getFirst().get("mine"));

    assertTrue(posts.list(outsider.id(), semester).isEmpty(), "another group sees only its own posts");
    assertEquals("GROUP_ACCESS", code(() -> posts.list(officer.id(), semester)), "being an officer opens nothing");
    assertEquals("GROUP_ACCESS", code(() -> posts.react(outsider.id(), id, "👍", true)));
    assertEquals("GROUP_ACCESS", code(() -> posts.post(officer.id(), semester, "hi")));

    posts.react(ben.id(), id, "🔥", true);
    posts.react(ben.id(), id, "🔥", true); // twice is once
    posts.react(alex.id(), id, "🔥", true);
    var reactions = (List<Map<String, Object>>) posts.list(alex.id(), semester).getFirst().get("reactions");
    assertEquals(1, reactions.size());
    assertEquals(2, reactions.getFirst().get("count"));
    assertEquals(true, reactions.getFirst().get("mine"));
    assertEquals(List.of("Alex Member", "Ben Hardy"), reactions.getFirst().get("names"), "oldest first, then by name");
    posts.react(ben.id(), id, "🔥", false);
    assertEquals(1, ((List<Map<String, Object>>) posts.list(alex.id(), semester).getFirst().get("reactions")).getFirst().get("count"));
    assertEquals("INVALID_POST", code(() -> posts.react(ben.id(), id, "🍕", true)));
  }

  @Test void unreadCountsOthersPostsSinceYouLastLooked() {
    assertEquals(0, posts.unread(ben.id(), semester));
    posts.post(alex.id(), semester, "First");
    database.clock().set("2026-11-10T18:01:00Z");
    posts.post(alex.id(), semester, "Second");
    assertEquals(2, posts.unread(ben.id(), semester), "nothing seen yet: every post from others counts");
    assertEquals(0, posts.unread(alex.id(), semester), "your own posts are never unread");
    assertEquals(0, posts.unread(outsider.id(), semester), "another group's posts don't count");
    assertEquals(0, posts.unread(officer.id(), semester), "no group: zero, not an error");

    database.clock().set("2026-11-10T18:02:00Z");
    posts.markSeen(ben.id(), semester);
    assertEquals(0, posts.unread(ben.id(), semester));
    database.clock().set("2026-11-10T18:03:00Z");
    UUID third = posts.post(alex.id(), semester, "Third");
    assertEquals(1, posts.unread(ben.id(), semester));
    posts.delete(alex.id(), third);
    assertEquals(0, posts.unread(ben.id(), semester), "a deleted post stops counting");

    database.clock().set("2026-11-10T17:00:00Z");
    posts.markSeen(ben.id(), semester); // an older clock never moves "seen" backwards
    assertEquals(0, posts.unread(ben.id(), semester));
    assertEquals("GROUP_ACCESS", code(() -> posts.markSeen(officer.id(), semester)));
  }

  @Test void onlyTheAuthorEditsOrDeletes() {
    UUID id = posts.post(alex.id(), semester, "First");
    assertEquals("NOT_YOURS", code(() -> posts.edit(ben.id(), id, "hijack")));
    assertEquals("NOT_YOURS", code(() -> posts.delete(ben.id(), id)));
    posts.edit(alex.id(), id, "First, edited");
    assertEquals("First, edited", posts.list(ben.id(), semester).getFirst().get("body"));
    posts.delete(alex.id(), id);
    assertTrue(posts.list(ben.id(), semester).isEmpty(), "gone for everyone");
    assertEquals("INVALID_POST", code(() -> posts.post(alex.id(), semester, "   ")));
    assertEquals("INVALID_POST", code(() -> posts.post(alex.id(), semester, "x".repeat(1001))));
  }
}
