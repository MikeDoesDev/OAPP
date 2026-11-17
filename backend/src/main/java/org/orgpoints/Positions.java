package org.orgpoints;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Leadership positions: Admin, President, Vice President, Treasurer, Brotherhood, Service, Social, Fundraising.
 *
 * <p>Rules (step one of docs/next-plan.md item 4):
 * <ul>
 *   <li>Holding any position gives officer access; it is granted with the position if the member didn't have it.
 *       Removing a position leaves officer access alone (revoke that separately).</li>
 *   <li>Admin-only actions (assigning positions, granting or revoking officer access, settings, closing semesters,
 *       audit history) are open to every officer until the first Admin exists, so the first Admin can be made and
 *       nothing stops working on release day. From then on only Admins can do them.</li>
 *   <li>An Admin can't be removed by anyone else, and the last Admin can't step down.</li>
 *   <li>Every grant and removal is audited. Positions are held until an Admin changes them.</li>
 * </ul>
 */
@Service
public class Positions {
  public static final String ADMIN = "admin";
  private final JdbcTemplate db;
  private final AuditLog audit;

  public Positions(JdbcTemplate db, AuditLog audit) {
    this.db = db;
    this.audit = audit;
  }

  static boolean adminExists(JdbcTemplate db) {
    return Boolean.TRUE.equals(db.queryForObject("""
        SELECT EXISTS (SELECT 1 FROM member_positions mp JOIN members m ON m.id = mp.member_id
                       WHERE mp.position_key = 'admin' AND m.active AND m.role = 'officer')""", Boolean.class));
  }

  static boolean holds(JdbcTemplate db, UUID member, String key) {
    return Boolean.TRUE.equals(db.queryForObject(
        "SELECT EXISTS (SELECT 1 FROM member_positions WHERE member_id = ? AND position_key = ?)", Boolean.class, member, key));
  }

  /** May this officer do Admin-only things? Yes if they are Admin, or if nobody is Admin yet. */
  static boolean canAdmin(JdbcTemplate db, MemberAccess.Member member) {
    return "officer".equals(member.role()) && (holds(db, member.id(), ADMIN) || !adminExists(db));
  }

  static void requireAdmin(JdbcTemplate db, MemberAccess.Member member) {
    if (!canAdmin(db, member)) throw new ApiException(HttpStatus.FORBIDDEN, "ADMIN_REQUIRED", "Only an Admin can do this.");
  }

  public boolean canAdmin(MemberAccess.Member member) {
    return canAdmin(db, member);
  }

  public boolean adminExists() {
    return adminExists(db);
  }

  /** All positions in display order. */
  public List<Map<String, Object>> catalog() {
    return db.queryForList("SELECT key, title FROM positions ORDER BY sort");
  }

  /** Position keys each member holds, in display order. */
  public Map<UUID, List<String>> keysByMember() {
    var map = new HashMap<UUID, List<String>>();
    db.queryForList("SELECT mp.member_id, mp.position_key FROM member_positions mp JOIN positions p ON p.key = mp.position_key ORDER BY p.sort")
        .forEach(r -> map.computeIfAbsent((UUID) r.get("member_id"), k -> new ArrayList<>()).add((String) r.get("position_key")));
    return map;
  }

  public List<String> titles(UUID member) {
    return db.queryForList("""
        SELECT p.title FROM member_positions mp JOIN positions p ON p.key = mp.position_key
        WHERE mp.member_id = ? ORDER BY p.sort""", String.class, member);
  }

  /** Gives ({@code hold}) or takes away one position. Returns false when nothing changed. */
  @Transactional
  public boolean set(MemberAccess.Member actor, UUID member, String key, boolean hold) {
    // Same lock order as every other role writer: advisory lock, recheck the actor, then member rows.
    OfficerRoleGuard.require(db, actor.id());
    requireAdmin(db, actor);
    var positions = db.queryForList("SELECT title FROM positions WHERE key = ?", String.class, key);
    if (positions.isEmpty()) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_POSITION", "Choose one of the listed positions.");
    String title = positions.getFirst();
    var rows = db.queryForList("SELECT display_name, role, active FROM members WHERE id = ? FOR UPDATE", member);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Member not found.");
    var target = rows.getFirst();
    String name = (String) target.get("display_name");
    boolean held = holds(db, member, key);

    if (hold) {
      if (held) return false;
      if (!Boolean.TRUE.equals(target.get("active"))) throw new ApiException(HttpStatus.CONFLICT, "INACTIVE_MEMBER", "Choose an active member.");
      if (!"officer".equals(target.get("role"))) {
        db.update("UPDATE members SET role = 'officer' WHERE id = ?", member);
        audit.record(actor.id(), "OFFICER_GRANTED", member, null, name + " granted officer access with the " + title + " position.");
      }
      db.update("INSERT INTO member_positions (member_id, position_key, granted_by) VALUES (?, ?, ?)", member, key, actor.id());
      audit.record(actor.id(), "POSITION_GRANTED", member, null, name + " is now " + title + ".");
      return true;
    }

    if (!held) return false;
    if (ADMIN.equals(key)) {
      if (!member.equals(actor.id())) {
        throw new ApiException(HttpStatus.FORBIDDEN, "ADMIN_PROTECTED", "An Admin can't be removed by someone else. Only they can step down.");
      }
      int admins = db.queryForObject("""
          SELECT count(*) FROM member_positions mp JOIN members m ON m.id = mp.member_id
          WHERE mp.position_key = 'admin' AND m.active AND m.role = 'officer'""", Integer.class);
      if (admins <= 1) throw new ApiException(HttpStatus.CONFLICT, "LAST_ADMIN", "You're the only Admin. Make someone else Admin before stepping down.");
    }
    db.update("DELETE FROM member_positions WHERE member_id = ? AND position_key = ?", member, key);
    audit.record(actor.id(), "POSITION_REMOVED", member, null, name + " is no longer " + title + ". Officer access is unchanged.");
    return true;
  }

  /** Called when officer access is revoked: positions come with officer access, so they go with it. */
  void removeAllWithAccess(UUID actor, UUID member, String name) {
    var held = titles(member);
    if (held.isEmpty()) return;
    db.update("DELETE FROM member_positions WHERE member_id = ?", member);
    audit.record(actor, "POSITION_REMOVED", member, null, name + " is no longer " + String.join(", ", held) + " (officer access revoked).");
  }
}
