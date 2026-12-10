package org.orgpoints.group;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Reported group posts (T38, docs/decisions.md D25).
 *
 * <p>A member reports a post in their own group (not their own), with an optional reason. Nobody in the group learns
 * who reported it, or that it was reported. Officers with the "posts" switch see only posts with open reports, and
 * either remove the post (it stays in place as "Removed by an officer") or dismiss the reports. Nothing else in any
 * group becomes visible to officers. Every report, removal and dismissal goes to the audit log.
 */
@Service
public class PostReports {
  static final int REASON_LIMIT = 280;
  private static final String WHAT = "reviewing reported group posts";
  private final JdbcTemplate db;
  private final Clock clock;
  private final AuditLog audit;
  private final GroupPosts posts;

  public PostReports(JdbcTemplate db, Clock clock, AuditLog audit, GroupPosts posts) {
    this.db = db;
    this.clock = clock;
    this.audit = audit;
    this.posts = posts;
  }

  /** Reports a post in the member's group. Reporting again replaces the reason and reopens a dismissed report. */
  @Transactional
  public void report(UUID member, UUID post, String reason) {
    var p = posts.visible(member, post);
    if (member.equals(p.get("member_id"))) {
      throw new ApiException(HttpStatus.FORBIDDEN, "OWN_POST", "You can't report your own post. Edit or delete it instead.");
    }
    String text = reason == null ? "" : reason.trim();
    if (text.length() > REASON_LIMIT) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_REPORT", "Keep the reason under " + REASON_LIMIT + " characters.");
    }
    db.update("""
        INSERT INTO group_post_reports (post_id, member_id, reason, created_at) VALUES (?, ?, ?, ?)
        ON CONFLICT (post_id, member_id) DO UPDATE
        SET reason = EXCLUDED.reason, created_at = EXCLUDED.created_at, resolved_at = NULL, resolved_by = NULL, resolution = NULL""",
        post, member, text.isEmpty() ? null : text, now());
    audit.record(member, "GROUP_POST_REPORTED", null, (UUID) p.get("semester_id"), "Reported group post " + post + ".");
  }

  /** Posts with open reports, newest report first: the post, its author, group and semester, and the open reports. */
  public List<Map<String, Object>> open(MemberAccess.Member officer) {
    Positions.requirePermission(db, officer, "posts", WHAT);
    var rows = db.queryForList("""
        SELECT p.id, p.body, p.created_at, p.edited_at, p.member_id, a.display_name AS author, g.name AS group_name,
               s.name AS semester_name, max(r.created_at) AS reported_at
        FROM group_posts p
        JOIN group_post_reports r ON r.post_id = p.id AND r.resolved_at IS NULL
        JOIN member_public_identity a ON a.id = p.member_id
        JOIN leadership_groups g ON g.id = p.group_id
        JOIN semesters s ON s.id = p.semester_id
        WHERE p.deleted_at IS NULL AND p.removed_at IS NULL
        GROUP BY p.id, a.display_name, g.name, s.name
        ORDER BY reported_at DESC, p.id""");
    for (var row : rows) {
      row.put("reports", db.queryForList("""
          SELECT r.reason, r.created_at, i.display_name AS reporter
          FROM group_post_reports r JOIN member_public_identity i ON i.id = r.member_id
          WHERE r.post_id = ? AND r.resolved_at IS NULL ORDER BY r.created_at, lower(i.display_name)""", row.get("id")));
    }
    return rows;
  }

  /** How many posts wait for review (the Requests badge). */
  public static long waiting(JdbcTemplate db) {
    Long n = db.queryForObject("""
        SELECT count(DISTINCT p.id) FROM group_posts p JOIN group_post_reports r ON r.post_id = p.id AND r.resolved_at IS NULL
        WHERE p.deleted_at IS NULL AND p.removed_at IS NULL""", Long.class);
    return n == null ? 0 : n;
  }

  /** Removes a reported post for everyone (soft) and closes its reports. */
  @Transactional
  public void remove(MemberAccess.Member officer, UUID post) {
    var p = reported(officer, post);
    db.update("UPDATE group_posts SET removed_at = ?, removed_by = ? WHERE id = ?", now(), officer.id(), post);
    int n = resolve(officer, post, "REMOVED");
    audit.record(officer.id(), "GROUP_POST_REMOVED", (UUID) p.get("member_id"), (UUID) p.get("semester_id"),
        "Removed group post " + post + " after " + reports(n) + ".");
  }

  /** Closes a post's reports and leaves the post as it is. */
  @Transactional
  public void dismiss(MemberAccess.Member officer, UUID post) {
    var p = reported(officer, post);
    int n = resolve(officer, post, "DISMISSED");
    audit.record(officer.id(), "GROUP_POST_REPORTS_DISMISSED", (UUID) p.get("member_id"), (UUID) p.get("semester_id"),
        "Dismissed " + reports(n) + " on group post " + post + "; the post stays.");
  }

  /** A post an officer may act on: it has open reports, still shows, and isn't their own. */
  private Map<String, Object> reported(MemberAccess.Member officer, UUID post) {
    Positions.requirePermission(db, officer, "posts", WHAT);
    var rows = db.queryForList("""
        SELECT p.member_id, p.semester_id FROM group_posts p
        WHERE p.id = ? AND p.deleted_at IS NULL AND p.removed_at IS NULL
          AND EXISTS (SELECT 1 FROM group_post_reports r WHERE r.post_id = p.id AND r.resolved_at IS NULL)
        FOR UPDATE""", post);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_REPORTED", "This post has no open reports. Someone may have handled it already.");
    if (officer.id().equals(rows.getFirst().get("member_id"))) {
      throw new ApiException(HttpStatus.FORBIDDEN, "OWN_POST", "Another officer needs to review reports on your own post.");
    }
    return rows.getFirst();
  }

  private int resolve(MemberAccess.Member officer, UUID post, String resolution) {
    return db.update("UPDATE group_post_reports SET resolved_at = ?, resolved_by = ?, resolution = ? WHERE post_id = ? AND resolved_at IS NULL",
        now(), officer.id(), resolution, post);
  }

  private static String reports(int n) { return n + (n == 1 ? " report" : " reports"); }

  private Timestamp now() { return Timestamp.from(clock.instant()); }
}
