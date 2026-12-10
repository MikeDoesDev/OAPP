package org.orgpoints.group;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.platform.ApiException;

/**
 * Posts in a member's group, with reactions (docs/mobile-ux-plan.md item 4).
 *
 * <p>Same privacy as goals (see {@link GoalService}): a member reads and writes only the group they're in for that
 * semester. Being an officer or Leadership Officer opens nothing extra. Authors edit or delete their own posts; a
 * deleted post disappears for everyone. A post an officer removed after a report ({@link PostReports}) stays in place
 * as "Removed by an officer", without its text or reactions, and can't be changed. Never affects points.
 */
@Service
public class GroupPosts {
  static final List<String> REACTIONS = List.of("👍", "❤️", "🔥", "💪", "😂");
  private static final int LIMIT = 60;
  private final JdbcTemplate db;
  private final Clock clock;

  public GroupPosts(JdbcTemplate db, Clock clock) { this.db = db; this.clock = clock; }

  private static ApiException denied() { return new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "This content is restricted to your group."); }
  private static ApiException invalid(String m) { return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_POST", m); }

  private UUID groupOf(UUID member, UUID semester) {
    var rows = db.queryForList("SELECT group_id FROM group_members WHERE member_id=? AND semester_id=?", UUID.class, member, semester);
    if (rows.isEmpty()) throw denied();
    return rows.getFirst();
  }

  /** A post the member may see and act on: in a group they're in for the post's semester, and not removed. */
  Map<String, Object> visible(UUID member, UUID post) {
    var rows = db.queryForList("""
        SELECT p.* FROM group_posts p JOIN group_members x ON x.group_id=p.group_id AND x.semester_id=p.semester_id
        WHERE p.id=? AND x.member_id=? AND p.deleted_at IS NULL""", post, member);
    if (rows.isEmpty()) throw denied();
    if (rows.getFirst().get("removed_at") != null) throw new ApiException(HttpStatus.CONFLICT, "POST_REMOVED", "An officer removed this post.");
    return rows.getFirst();
  }

  private static String clean(String body) {
    String b = body == null ? "" : body.trim();
    if (b.isEmpty()) throw invalid("Write something first.");
    if (b.length() > 1000) throw invalid("Keep a post under 1,000 characters.");
    return b;
  }

  /**
   * The group's posts this semester, newest first, with reactions (counts, who, and whether you reacted). A removed
   * post keeps its place with {@code removed: true} and no text or reactions.
   */
  public List<Map<String, Object>> list(UUID member, UUID semester) {
    UUID group = groupOf(member, semester);
    var posts = db.queryForList("""
        SELECT p.id, p.member_id, i.display_name, i.has_photo, i.photo_revision, p.body, p.created_at, p.edited_at, p.removed_at
        FROM group_posts p JOIN member_public_identity i ON i.id=p.member_id
        WHERE p.group_id=? AND p.semester_id=? AND p.deleted_at IS NULL ORDER BY p.created_at DESC, p.id LIMIT ?""", group, semester, LIMIT);
    for (var p : posts) {
      p.put("mine", member.equals(p.get("member_id")));
      p.put("removed", p.remove("removed_at") != null);
      if ((Boolean) p.get("removed")) {
        p.put("body", null);
        p.put("reactions", List.of());
        continue;
      }
      var reactions = new ArrayList<Map<String, Object>>();
      for (String emoji : REACTIONS) {
        var who = db.queryForList("""
            SELECT r.member_id, i.display_name FROM group_post_reactions r JOIN member_public_identity i ON i.id=r.member_id
            WHERE r.post_id=? AND r.emoji=? ORDER BY r.created_at, lower(i.display_name)""", p.get("id"), emoji);
        if (who.isEmpty()) continue;
        reactions.add(Map.of("emoji", emoji, "count", who.size(), "mine", who.stream().anyMatch(w -> member.equals(w.get("member_id"))),
            "names", who.stream().map(w -> w.get("display_name")).toList()));
      }
      p.put("reactions", reactions);
    }
    return posts;
  }

  @Transactional
  public UUID post(UUID member, UUID semester, String body) {
    UUID group = groupOf(member, semester);
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO group_posts(id,group_id,semester_id,member_id,body,created_at) VALUES (?,?,?,?,?,?)",
        id, group, semester, member, clean(body), Timestamp.from(clock.instant()));
    return id;
  }

  @Transactional
  public void edit(UUID member, UUID post, String body) {
    var p = visible(member, post);
    if (!member.equals(p.get("member_id"))) throw new ApiException(HttpStatus.FORBIDDEN, "NOT_YOURS", "You can only edit your own posts.");
    db.update("UPDATE group_posts SET body=?, edited_at=? WHERE id=?", clean(body), Timestamp.from(clock.instant()), post);
  }

  @Transactional
  public void delete(UUID member, UUID post) {
    var p = visible(member, post);
    if (!member.equals(p.get("member_id"))) throw new ApiException(HttpStatus.FORBIDDEN, "NOT_YOURS", "You can only delete your own posts.");
    db.update("UPDATE group_posts SET deleted_at=? WHERE id=?", Timestamp.from(clock.instant()), post);
  }

  /**
   * How many posts from others arrived in the member's group since they last opened Activity (V37). Zero, not an
   * error, for someone without a group, since the app asks on every screen.
   */
  public int unread(UUID member, UUID semester) {
    var groups = db.queryForList("SELECT group_id FROM group_members WHERE member_id=? AND semester_id=?", UUID.class, member, semester);
    if (groups.isEmpty()) return 0;
    Integer n = db.queryForObject("""
        SELECT count(*) FROM group_posts p
        WHERE p.group_id=? AND p.semester_id=? AND p.deleted_at IS NULL AND p.removed_at IS NULL AND p.member_id<>?
          AND p.created_at > coalesce((SELECT seen_at FROM group_post_reads WHERE member_id=? AND semester_id=?), '-infinity'::timestamptz)""",
        Integer.class, groups.getFirst(), semester, member, member, semester);
    return n == null ? 0 : n;
  }

  /** The member has seen their group's posts up to now. Never moves backwards. */
  @Transactional
  public void markSeen(UUID member, UUID semester) {
    groupOf(member, semester);
    db.update("""
        INSERT INTO group_post_reads(member_id,semester_id,seen_at) VALUES (?,?,?)
        ON CONFLICT (member_id,semester_id) DO UPDATE SET seen_at=GREATEST(group_post_reads.seen_at, EXCLUDED.seen_at)""",
        member, semester, Timestamp.from(clock.instant()));
  }

  /** Adds or removes one reaction. Adding twice is the same as adding once. */
  @Transactional
  public void react(UUID member, UUID post, String emoji, boolean on) {
    if (!REACTIONS.contains(emoji)) throw invalid("Choose one of the reactions.");
    visible(member, post);
    if (on) db.update("INSERT INTO group_post_reactions(post_id,member_id,emoji,created_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING",
        post, member, emoji, Timestamp.from(clock.instant()));
    else db.update("DELETE FROM group_post_reactions WHERE post_id=? AND member_id=? AND emoji=?", post, member, emoji);
  }
}
