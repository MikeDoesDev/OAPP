package org.orgpoints.group;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.orgpoints.officer.Positions;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;

/** Group-only aggregate progress and leadership history. Never returns event or photo details. */
@Service
public class LeadershipHistory {
  private final JdbcTemplate db;
  private final ChallengeService challenges;

  public LeadershipHistory(JdbcTemplate db, ChallengeService challenges) {
    this.db = db;
    this.challenges = challenges;
  }

  public List<Map<String,Object>> audit(UUID member, UUID semester, int offset) {
    if (!Positions.leadsChallenges(db, member, semester))
      throw new ApiException(HttpStatus.FORBIDDEN, "LEADERSHIP_ACCESS", "Leadership Officer access is required.");
    return db.queryForList("""
        SELECT a.id, a.action, a.detail, a.created_at, m.display_name AS actor_name,
               COALESCE(p.display_name, c.title, lc.title) AS subject_name
        FROM leadership_audit a JOIN members m ON m.id=a.actor_id
        LEFT JOIN members p ON p.id=a.subject_id
        LEFT JOIN leadership_challenges c ON c.id=a.subject_id
        LEFT JOIN challenge_logs l ON l.id=a.subject_id
        LEFT JOIN leadership_challenges lc ON lc.id=l.challenge_id
        WHERE a.semester_id=? ORDER BY a.created_at DESC, a.id DESC LIMIT 50 OFFSET ?
        """, semester, Math.max(0, Math.min(offset, 100000)));
  }

  public List<Map<String,Object>> results(UUID member, UUID semester) {
    return challenges.list(member, semester).stream().filter(c -> "past".equals(c.get("status")))
        .map(c -> {
          Map<String,Object> result = new LinkedHashMap<>();
          result.put("id", c.get("id")); result.put("title", c.get("title"));
          result.put("ends_on", c.get("ends_on"));
          result.put("format", c.get("format")); result.put("unit", c.get("unit"));
          result.put("scoring", c.get("scoring"));
          result.put("standings", challenges.standings(member, (UUID)c.get("id")));
          return result;
        }).toList();
  }

  public Map<String,Object> progress(UUID member, UUID semester) {
    if (!Boolean.parseBoolean(Settings.read(db, Settings.GROUP_SEES_ATTENDANCE)))
      return Map.of("visible", false, "members", List.of());
    var groups = db.queryForList("SELECT group_id FROM group_members WHERE member_id=? AND semester_id=?", member, semester);
    if (groups.isEmpty()) return Map.of("visible", false, "members", List.of());
    var rows = db.queryForList("""
        SELECT m.id, m.display_name,
          COALESCE(sum(x.points) FILTER (WHERE x.category='Service'),0) AS service,
          COALESCE(sum(x.points) FILTER (WHERE x.category='Brotherhood'),0) AS brotherhood,
          COALESCE(sum(x.points) FILTER (WHERE x.category='Leadership'),0) AS leadership
        FROM group_members g JOIN member_public_identity m ON m.id=g.member_id AND m.active
        LEFT JOIN (
          SELECT member_id, category, awarded_points AS points FROM attendance WHERE semester_id=? AND NOT revoked
          UNION ALL SELECT member_id, category, delta FROM point_adjustments WHERE semester_id=?
        ) x ON x.member_id=m.id
        WHERE g.group_id=? AND g.semester_id=? GROUP BY m.id, m.display_name ORDER BY m.display_name, m.id
        """, semester, semester, groups.getFirst().get("group_id"), semester);
    return Map.of("visible", true, "members", rows);
  }
}
