package org.orgpoints.officer;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.Semesters;
import org.orgpoints.group.LeadershipOfficers;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/** Organization officers remain members.role; Leadership Officers remain semester appointments. */
@Service
public class OfficerRoles {
  private final JdbcTemplate db;
  private final AuditLog audit;
  private final LeadershipOfficers leadership;
  private final Positions positions;

  public OfficerRoles(JdbcTemplate db, AuditLog audit, LeadershipOfficers leadership, Positions positions) {
    this.db = db;
    this.audit = audit;
    this.leadership = leadership;
    this.positions = positions;
  }

  public List<Map<String, Object>> list(UUID semester) {
    var held = positions.keysByMember();
    var rows = db.queryForList("""
        SELECT m.id, m.display_name, m.role, m.active,
          EXISTS(SELECT 1 FROM leadership_officers l WHERE l.member_id=m.id AND l.semester_id=?) AS leadership
        FROM members m ORDER BY lower(m.display_name), m.id""", semester);
    rows.forEach(r -> r.put("positions", held.getOrDefault((UUID) r.get("id"), List.of())));
    return rows;
  }

  @Transactional
  public boolean change(UUID actor, UUID member, String role, UUID semester, boolean grant) {
    // Acquire before any member row locks. All role writers share this transaction-scoped lock.
    // Recheck the actor after waiting: a concurrent revocation must not leave stale authority.
    OfficerRoleGuard.require(db, actor);
    var rows = db.queryForList("SELECT role, active, display_name FROM members WHERE id=? FOR UPDATE", member);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Member not found.");
    var target = rows.getFirst();
    if (grant && !Boolean.TRUE.equals(target.get("active"))) {
      throw new ApiException(HttpStatus.CONFLICT, "INACTIVE_MEMBER", "Choose an active member.");
    }
    if ("leadership".equals(role)) {
      if (semester == null) throw new ApiException(HttpStatus.BAD_REQUEST, "SEMESTER_REQUIRED", "Choose a semester.");
      Semesters.requireOpen(db, semester);
      if (grant) return leadership.appoint(actor, semester, member);
      leadership.revoke(actor, semester, member);
      return true;
    }
    if (!"officer".equals(role)) throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_ROLE", "Choose an officer role.");
    var actorRow = db.queryForMap("SELECT id, display_name, role FROM members WHERE id = ?", actor);
    Positions.requireAdmin(db, new MemberAccess.Member(actor, (String) actorRow.get("display_name"), (String) actorRow.get("role")));
    if (!grant && Positions.holds(db, member, Positions.ADMIN)) {
      throw new ApiException(HttpStatus.CONFLICT, "ADMIN_PROTECTED", "Admins keep officer access. Only they can step down from Admin, and then their access can be revoked.");
    }
    boolean isOfficer = "officer".equals(target.get("role"));
    if (isOfficer == grant) return false;
    if (!grant && Boolean.TRUE.equals(target.get("active")) && db.queryForObject(
        "SELECT count(*) FROM members WHERE active AND role='officer'", Integer.class) <= 1) {
      throw new ApiException(HttpStatus.CONFLICT, "LAST_OFFICER", "Keep at least one active officer. Grant another member access first.");
    }
    db.update("UPDATE members SET role=? WHERE id=?", grant ? "officer" : "member", member);
    if (!grant) positions.removeAllWithAccess(actor, member, (String) target.get("display_name"));
    audit.record(actor, grant ? "OFFICER_GRANTED" : "OFFICER_REVOKED", member, null,
        target.get("display_name") + (grant ? " granted officer access." : " had officer access revoked."));
    return true;
  }
}
