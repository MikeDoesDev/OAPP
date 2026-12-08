package org.orgpoints.group;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.Semesters;
import org.orgpoints.officer.OfficerRoleGuard;
import org.orgpoints.platform.ApiException;

/**
 * Leadership Officer appointments per semester. Only existing officers (role = officer) call these;
 * the controller enforces that. Every appoint/revoke is written to leadership_audit.
 */
@Service
public class LeadershipOfficers {
  private final JdbcTemplate db;

  public LeadershipOfficers(JdbcTemplate db) {
    this.db = db;
  }

  @Transactional
  public boolean appoint(UUID actor, UUID semester, UUID member) {
    OfficerRoleGuard.require(db, actor);
    Semesters.requireOpen(db, semester);
    db.queryForList("SELECT id FROM members WHERE id=? FOR UPDATE", member);
    Integer semesters = db.queryForObject("SELECT count(*) FROM semesters WHERE id = ?", Integer.class, semester);
    Integer active = db.queryForObject("SELECT count(*) FROM members WHERE id = ? AND active", Integer.class, member);
    if (semesters == null || semesters != 1 || active == null || active != 1) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "APPOINTMENT", "Choose an active member and an existing semester.");
    }
    int inserted = db.update("""
        INSERT INTO leadership_officers (member_id, semester_id, appointed_by)
        VALUES (?, ?, ?) ON CONFLICT DO NOTHING""", member, semester, actor);
    if (inserted == 1) audit(actor, semester, "appoint", member, null);
    return inserted == 1;
  }

  public List<Map<String, Object>> list(UUID semester) {
    return db.queryForList("""
        SELECT o.member_id, m.display_name, m.email, o.appointed_at, a.display_name AS appointed_by_name
        FROM leadership_officers o
        JOIN members m ON m.id = o.member_id
        LEFT JOIN members a ON a.id = o.appointed_by
        WHERE o.semester_id = ?
        ORDER BY m.display_name""", semester);
  }

  @Transactional
  public void revoke(UUID actor, UUID semester, UUID member) {
    OfficerRoleGuard.require(db, actor);
    Semesters.requireOpen(db, semester);
    int removed = db.update("DELETE FROM leadership_officers WHERE member_id = ? AND semester_id = ?", member, semester);
    if (removed != 1) {
      throw new ApiException(HttpStatus.NOT_FOUND, "APPOINTMENT", "That member is not a Leadership Officer this semester.");
    }
    audit(actor, semester, "revoke", member, null);
  }

  private void audit(UUID actor, UUID semester, String action, UUID subject, String detail) {
    db.update("""
        INSERT INTO leadership_audit (id, actor_id, semester_id, action, subject_id, detail)
        VALUES (?, ?, ?, ?, ?, ?)""", UUID.randomUUID(), actor, semester, action, subject, detail);
  }
}
