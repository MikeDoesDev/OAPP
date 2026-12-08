package org.orgpoints.members;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.group.PlacementService;
import org.orgpoints.platform.ApiException;

@Service
public class Onboarding {
  private final JdbcTemplate db;
  private final PlacementService placements;

  public Onboarding(JdbcTemplate db, PlacementService placements) {
    this.db = db;
    this.placements = placements;
  }

  public sealed interface Step permits ProfileStep, PointsStep, GroupStep {}
  public record ProfileStep(String key, String state, List<String> missing, String to) implements Step {}
  public record PointsStep(String key, String state, Instant reviewedAt, int pendingRequests, String to) implements Step {}
  public record GroupStep(String key, String state, String placement, String to) implements Step {}
  public record Summary(UUID semesterId, int completed, int total, boolean dismissed, List<Step> steps) {}

  @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
  public Summary summary(UUID member, UUID semester) {
    var rows = db.queryForList("""
        SELECT COALESCE(NULLIF(trim(p.preferred_name), ''), m.display_name) AS name,
               p.cc_year, p.major, p.grad_month, p.grad_year,
               r.reviewed_at, EXISTS (SELECT 1 FROM member_onboarding_dismissals d WHERE d.member_id=m.id) AS dismissed,
               (SELECT count(*) FROM point_requests q WHERE q.member_id=m.id
                   AND q.semester_id=s.id AND q.status='PENDING') AS pending
          FROM members m CROSS JOIN semesters s
          LEFT JOIN member_profiles p ON p.member_id=m.id
          LEFT JOIN member_points_reviews r ON r.member_id=m.id AND r.semester_id=s.id
         WHERE m.id=? AND s.id=?""", member, semester);
    if (rows.isEmpty()) throw missingSemester();
    var row = rows.getFirst();
    var missing = new ArrayList<String>();
    if (row.get("name") == null || row.get("name").toString().isBlank()) missing.add("name");
    if (row.get("cc_year") == null) missing.add("cc_year");
    if (row.get("major") == null || row.get("major").toString().isBlank()) missing.add("major");
    if (row.get("grad_month") == null) missing.add("grad_month");
    if (row.get("grad_year") == null) missing.add("grad_year");
    var timestamp = (Timestamp) row.get("reviewed_at");
    Instant reviewedAt = timestamp == null ? null : timestamp.toInstant();
    String groupState = placements.status(member, semester).state();
    boolean assigned = "ASSIGNED".equals(groupState);
    var profile = new ProfileStep("PROFILE", missing.isEmpty() ? "DONE" : "TODO", List.copyOf(missing),
        missing.isEmpty() ? "/me?edit=1" : "/me?edit=1&field=" + missing.getFirst());
    var points = new PointsStep("POINTS", reviewedAt != null ? "DONE" : "TODO", reviewedAt,
        ((Number) row.get("pending")).intValue(), "/attendance");
    String placementStep = assigned ? "DONE" : ("PENDING".equals(groupState) ? "WAITING" : "TODO");
    var group = new GroupStep("GROUP", placementStep, groupState, assigned ? "/group/challenges" : "/group");
    int completed = (missing.isEmpty() ? 1 : 0) + (reviewedAt != null ? 1 : 0) + (assigned ? 1 : 0);
    return new Summary(semester, completed, 3, Boolean.TRUE.equals(row.get("dismissed")), List.of(profile, points, group));
  }

  @Transactional
  public Summary review(UUID member, UUID semester) {
    db.update("""
        INSERT INTO member_points_reviews(member_id, semester_id)
        SELECT ?, id FROM semesters WHERE id=? ON CONFLICT DO NOTHING""", member, semester);
    return summary(member, semester);
  }

  @Transactional
  public Summary dismiss(UUID member, UUID semester, boolean dismissed) {
    if (dismissed) {
      db.update("INSERT INTO member_onboarding_dismissals(member_id) VALUES (?) ON CONFLICT DO NOTHING", member);
    } else {
      db.update("DELETE FROM member_onboarding_dismissals WHERE member_id=?", member);
    }
    return summary(member, semester);
  }

  private static ApiException missingSemester() {
    return new ApiException(HttpStatus.NOT_FOUND, "SEMESTER_NOT_FOUND", "Semester not found.");
  }
}
