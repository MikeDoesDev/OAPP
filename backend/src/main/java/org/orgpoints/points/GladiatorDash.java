package org.orgpoints.points;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.Semesters;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Gladiator Dash (GD) tracking. A member completes GD with the required number of calls, the Sponsorship Blitz,
 * and the required number of different qualifying activities. The two numbers are settings (defaults 5 and 3).
 *
 * <p>Members ask for credit with Gladiator Dash requests (GdRequests); officers and the GD leads record or approve it.
 * Qualifying activities are counted: check-ins at Gladiator Dash events, approved off-calendar requests, and completions
 * from the old activity list (before December 2026). Every change is audited.
 * GD is tracked separately from Service, Brotherhood and Leadership points and never changes them.
 */
@Service
public class GladiatorDash {
  private final JdbcTemplate db;
  private final Settings settings;
  private final AuditLog audit;

  public GladiatorDash(JdbcTemplate db, Settings settings, AuditLog audit) {
    this.db = db;
    this.settings = settings;
    this.audit = audit;
  }

  /** Qualifying activities one member has done: Gladiator Dash check-ins, approved off-calendar requests, the old list. */
  private static final String DONE_ACTIVITIES = """
      SELECT 'EVENT' AS source, e.id::text AS key, e.title AS name, e.opens_at::date AS "on"
        FROM attendance a JOIN events e ON e.id = a.event_id
       WHERE a.member_id = ? AND e.semester_id = ? AND e.category = 'Gladiator Dash' AND NOT a.revoked
      UNION ALL
      SELECT 'OTHER', r.id::text, r.other_name, r.happened_on
        FROM gd_requests r
       WHERE r.member_id = ? AND r.semester_id = ? AND r.kind = 'ACTIVITY' AND r.status = 'APPROVED' AND r.event_id IS NULL
      UNION ALL
      SELECT 'LIST', ga.id::text, ga.name, NULL::date
        FROM gd_completions c JOIN gd_activities ga ON ga.id = c.activity_id
       WHERE c.member_id = ? AND ga.semester_id = ?
      ORDER BY 4 NULLS LAST, 3""";

  /** One member's checklist for a semester. Safe to show to that member, GD reviewers and officers. */
  public Map<String, Object> status(UUID member, UUID semester) {
    int callsRequired = settings.number(Settings.GD_CALLS);
    int activitiesRequired = settings.number(Settings.GD_ACTIVITIES);
    var own = db.queryForList("SELECT calls, blitz FROM gd_status WHERE member_id = ? AND semester_id = ?", member, semester);
    int calls = own.isEmpty() ? 0 : ((Number) own.getFirst().get("calls")).intValue();
    boolean blitz = !own.isEmpty() && Boolean.TRUE.equals(own.getFirst().get("blitz"));
    var activities = db.queryForList(DONE_ACTIVITIES, member, semester, member, semester, member, semester);
    // The old activity list, only for the officer form that can still tick or untick those completions.
    var legacy = db.queryForList("""
        SELECT a.id, a.name, a.active, (c.member_id IS NOT NULL) AS done
        FROM gd_activities a
        LEFT JOIN gd_completions c ON c.activity_id = a.id AND c.member_id = ?
        WHERE a.semester_id = ? AND (a.active OR c.member_id IS NOT NULL)
        ORDER BY lower(a.name)""", member, semester);
    int done = activities.size();
    var result = new LinkedHashMap<String, Object>();
    result.put("calls", calls);
    result.put("callsRequired", callsRequired);
    result.put("blitz", blitz);
    result.put("activitiesDone", done);
    result.put("activitiesRequired", activitiesRequired);
    result.put("activities", activities);
    result.put("legacyActivities", legacy);
    result.put("complete", calls >= callsRequired && blitz && done >= activitiesRequired);
    return result;
  }

  /** Whether each member has completed GD this semester, for member lists. One query per list. */
  public Map<UUID, Boolean> completeByMember(UUID semester) {
    int callsRequired = settings.number(Settings.GD_CALLS);
    int activitiesRequired = settings.number(Settings.GD_ACTIVITIES);
    var result = new HashMap<UUID, Boolean>();
    db.queryForList("""
        SELECT m.id, COALESCE(s.calls, 0) AS calls, COALESCE(s.blitz, FALSE) AS blitz,
               (SELECT count(DISTINCT a.event_id) FROM attendance a JOIN events e ON e.id = a.event_id
                 WHERE a.member_id = m.id AND e.semester_id = ? AND e.category = 'Gladiator Dash' AND NOT a.revoked)
             + (SELECT count(*) FROM gd_requests r
                 WHERE r.member_id = m.id AND r.semester_id = ? AND r.kind = 'ACTIVITY' AND r.status = 'APPROVED' AND r.event_id IS NULL)
             + (SELECT count(*) FROM gd_completions c JOIN gd_activities ga ON ga.id = c.activity_id
                 WHERE c.member_id = m.id AND ga.semester_id = ?) AS done
        FROM members m LEFT JOIN gd_status s ON s.member_id = m.id AND s.semester_id = ?""",
        semester, semester, semester, semester)
        .forEach(row -> result.put((UUID) row.get("id"),
            ((Number) row.get("calls")).intValue() >= callsRequired
                && Boolean.TRUE.equals(row.get("blitz"))
                && ((Number) row.get("done")).intValue() >= activitiesRequired));
    return result;
  }

  public List<Map<String, Object>> activities(UUID semester) {
    return db.queryForList("""
        SELECT a.id, a.name, a.active, (SELECT count(*) FROM gd_completions c WHERE c.activity_id = a.id) AS completions
        FROM gd_activities a WHERE a.semester_id = ? ORDER BY a.active DESC, lower(a.name)""", semester);
  }

  public record NewActivity(@NotBlank @Size(max = 120) String name) {}

  @Transactional
  public UUID addActivity(MemberAccess.Member actor, UUID semester, NewActivity input) {
    Semesters.requireOpen(db, semester);
    String name = input.name().trim();
    Integer exists = db.queryForObject(
        "SELECT count(*) FROM gd_activities WHERE semester_id = ? AND lower(trim(name)) = lower(?)", Integer.class, semester, name);
    if (exists != null && exists > 0) {
      throw new ApiException(HttpStatus.CONFLICT, "DUPLICATE_ACTIVITY", "That activity is already on this semester's list.");
    }
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO gd_activities (id, semester_id, name, created_by) VALUES (?, ?, ?, ?)", id, semester, name, actor.id());
    audit.record(actor.id(), "GD_ACTIVITY_ADDED", null, semester, "Gladiator Dash qualifying activity added: " + name);
    return id;
  }

  /** Retire (or bring back) an activity. Retiring never removes completions already recorded. */
  @Transactional
  public void setActivityActive(MemberAccess.Member actor, UUID activity, boolean active) {
    var rows = db.queryForList("SELECT semester_id, name, active FROM gd_activities WHERE id = ? FOR UPDATE", activity);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Activity not found.");
    UUID semester = (UUID) rows.getFirst().get("semester_id");
    Semesters.requireOpen(db, semester);
    if (Boolean.valueOf(active).equals(rows.getFirst().get("active"))) return;
    db.update("UPDATE gd_activities SET active = ? WHERE id = ?", active, activity);
    audit.record(actor.id(), active ? "GD_ACTIVITY_RESTORED" : "GD_ACTIVITY_RETIRED", null, semester,
        "Gladiator Dash qualifying activity " + (active ? "restored: " : "retired: ") + rows.getFirst().get("name"));
  }

  /**
   * An officer's full record for one member: calls made, Blitz done, and exactly which activities are complete.
   *
   * @param reason why the record is being changed; kept in the audit log
   */
  public record Update(@NotNull @Min(0) @Max(1000) Integer calls, @NotNull Boolean blitz, @NotNull List<UUID> activityIds,
      @NotBlank @Size(max = 500) String reason) {}

  @Transactional
  public Map<String, Object> update(MemberAccess.Member actor, UUID member, UUID semester, Update input) {
    Semesters.requireOpen(db, semester);
    if (db.queryForList("SELECT id FROM members WHERE id = ? FOR UPDATE", member).isEmpty()) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Member not found.");
    }
    var before = status(member, semester);
    var changes = new ArrayList<String>();

    int calls = input.calls();
    boolean blitz = input.blitz();
    if (calls != (int) before.get("calls")) changes.add("calls " + before.get("calls") + " → " + calls);
    if (blitz != (boolean) before.get("blitz")) changes.add("Sponsorship Blitz " + (blitz ? "completed" : "not completed"));
    db.update("""
        INSERT INTO gd_status (member_id, semester_id, calls, blitz, updated_by) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (member_id, semester_id)
        DO UPDATE SET calls = EXCLUDED.calls, blitz = EXCLUDED.blitz, updated_by = EXCLUDED.updated_by, updated_at = now()""",
        member, semester, calls, blitz, actor.id());

    var semesterActivities = new HashMap<UUID, Map<String, Object>>();
    db.queryForList("SELECT id, name, active FROM gd_activities WHERE semester_id = ?", semester)
        .forEach(a -> semesterActivities.put((UUID) a.get("id"), a));
    Set<UUID> wanted = new HashSet<>(input.activityIds());
    for (UUID id : wanted) {
      if (!semesterActivities.containsKey(id)) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_ACTIVITY", "Choose activities from this semester's list.");
      }
    }
    Set<UUID> current = new HashSet<>(db.queryForList("""
        SELECT c.activity_id FROM gd_completions c JOIN gd_activities a ON a.id = c.activity_id
        WHERE c.member_id = ? AND a.semester_id = ?""", UUID.class, member, semester));
    for (UUID id : wanted) {
      if (current.contains(id)) continue;
      if (!Boolean.TRUE.equals(semesterActivities.get(id).get("active"))) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "RETIRED_ACTIVITY", "That activity has been retired and can't be newly recorded.");
      }
      db.update("INSERT INTO gd_completions (member_id, activity_id, recorded_by) VALUES (?, ?, ?)", member, id, actor.id());
      changes.add("completed " + semesterActivities.get(id).get("name"));
    }
    for (UUID id : current) {
      if (wanted.contains(id)) continue;
      db.update("DELETE FROM gd_completions WHERE member_id = ? AND activity_id = ?", member, id);
      changes.add("removed " + semesterActivities.get(id).get("name"));
    }

    if (!changes.isEmpty()) {
      audit.record(actor.id(), "GD_UPDATED", member, semester,
          "Gladiator Dash: " + String.join("; ", changes) + ". Reason: " + input.reason().trim());
    }
    return status(member, semester);
  }
}
