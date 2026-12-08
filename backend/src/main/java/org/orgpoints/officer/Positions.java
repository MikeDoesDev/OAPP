package org.orgpoints.officer;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Leadership positions: Admin, President, Vice President, Treasurer, Brotherhood, Service, Social, Fundraising.
 *
 * <p>Rules (step one of docs/next-plan.md item 4):
 * <ul>
 *   <li>Positions are how officers are made: giving any position grants officer access, and taking away the last one
 *       ends it (never the last officer). Officers from before positions keep access until an Admin edits them.</li>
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

  public static boolean adminExists(JdbcTemplate db) {
    return Boolean.TRUE.equals(db.queryForObject("""
        SELECT EXISTS (SELECT 1 FROM member_positions mp JOIN members m ON m.id = mp.member_id
                       WHERE mp.position_key = 'admin' AND m.active AND m.role = 'officer')""", Boolean.class));
  }

  static boolean holds(JdbcTemplate db, UUID member, String key) {
    return Boolean.TRUE.equals(db.queryForObject(
        "SELECT EXISTS (SELECT 1 FROM member_positions WHERE member_id = ? AND position_key = ?)", Boolean.class, member, key));
  }

  /** May this officer do Admin-only things? Yes if they are Admin, or if nobody is Admin yet. */
  public static boolean canAdmin(JdbcTemplate db, MemberAccess.Member member) {
    return "officer".equals(member.role()) && (holds(db, member.id(), ADMIN) || !adminExists(db));
  }

  public static void requireAdmin(JdbcTemplate db, MemberAccess.Member member) {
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
    if (ADMIN.equals(key)) requireAdmin(db, actor);
    else requirePermission(db, actor, "positions", "assigning positions");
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
    // Positions are how officers are made, so taking away the last one ends officer access too.
    boolean lastPosition = !Boolean.TRUE.equals(db.queryForObject(
        "SELECT EXISTS (SELECT 1 FROM member_positions WHERE member_id = ?)", Boolean.class, member));
    if (lastPosition && "officer".equals(target.get("role"))) {
      if (Boolean.TRUE.equals(target.get("active")) && db.queryForObject(
          "SELECT count(*) FROM members WHERE active AND role = 'officer'", Integer.class) <= 1) {
        throw new ApiException(HttpStatus.CONFLICT, "LAST_OFFICER", "Keep at least one officer. Give someone else a position first.");
      }
      db.update("UPDATE members SET role = 'member' WHERE id = ?", member);
      audit.record(actor.id(), "POSITION_REMOVED", member, null, name + " is no longer " + title + ". With no position left, their officer access ended.");
      audit.record(actor.id(), "OFFICER_REVOKED", member, null, name + " had officer access revoked (no position left).");
      return true;
    }
    audit.record(actor.id(), "POSITION_REMOVED", member, null, name + " is no longer " + title + ".");
    return true;
  }

  // ---- What each position can do (step two) ----

  /** Every switch, in the order Settings shows them. */
  public static final List<String> PERMISSIONS = List.of(
      "events_all", "events_brotherhood", "events_service", "events_leadership",
      "requests_all", "requests_brotherhood", "requests_service", "requests_leadership",
      "points_correct", "gd", "posts", "challenges", "roster", "semesters", "positions", "finance");
  static final java.util.Set<String> ALL = java.util.Set.copyOf(PERMISSIONS);
  /**
   * Switches officers get without a position saying so (before the first Admin, or while they have no position).
   * Never "challenges": running groups and challenges was always a separate grant, so it only comes from an Admin, a
   * position whose switch is on, or a per-semester Leadership Officer appointment. Never "finance" either: it shows
   * members' Venmo and Zelle details, so it only comes from an Admin or a position whose switch is on (Treasurer).
   */
  static final java.util.Set<String> IMPLICIT = PERMISSIONS.stream()
      .filter(p -> !p.equals("challenges") && !p.equals("finance"))
      .collect(java.util.stream.Collectors.toUnmodifiableSet());
  static final java.util.Set<String> NO_POSITION = IMPLICIT.stream().filter(p -> !p.equals("positions")).collect(java.util.stream.Collectors.toUnmodifiableSet());

  /**
   * What this member may do. Admins: everything. Before any Admin exists: everything (nothing is enforced yet).
   * Officers with no position: every tool except assigning positions, so nobody loses access until an Admin gives
   * them a position. Otherwise the
   * union of their positions' switches. Members: nothing.
   */
  public static java.util.Set<String> permissions(JdbcTemplate db, MemberAccess.Member member) {
    if (!"officer".equals(member.role())) return java.util.Set.of();
    if (holds(db, member.id(), ADMIN)) return ALL;
    var explicit = java.util.Set.copyOf(db.queryForList("""
        SELECT DISTINCT pp.permission FROM position_permissions pp JOIN member_positions mp ON mp.position_key = pp.position_key
        WHERE mp.member_id = ?""", String.class, member.id()));
    if (!adminExists(db)) {
      var all = new java.util.HashSet<>(IMPLICIT);
      all.addAll(explicit);
      return java.util.Set.copyOf(all);
    }
    // No position yet: every officer tool except assigning positions, which would get around the Admin.
    boolean anyPosition = Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS (SELECT 1 FROM member_positions WHERE member_id = ?)", Boolean.class, member.id()));
    return anyPosition ? explicit : NO_POSITION;
  }

  public static ApiException notInPosition(String what) {
    return new ApiException(HttpStatus.FORBIDDEN, "POSITION_LIMIT", "Your position doesn't include " + what + ". Ask an Admin if you need it.");
  }

  public static void requirePermission(JdbcTemplate db, MemberAccess.Member member, String permission, String what) {
    if (!permissions(db, member).contains(permission)) throw notInPosition(what);
  }

  /**
   * May run events of this type: events_all; a point type's own switch (Service, Brotherhood, Leadership); Gladiator
   * Dash and Sponsorship Blitz with the gd switch (spec decision 14). Typeless check-in events (meetings): events_all.
   */
  static boolean canEventCategory(java.util.Set<String> perms, String category) {
    if (perms.contains("events_all")) return true;
    if (category == null) return false;
    if (category.equals("Gladiator Dash") || category.equals("Sponsorship Blitz")) return perms.contains("gd");
    return perms.contains("events_" + category.toLowerCase());
  }

  public static void requireEventCategory(JdbcTemplate db, MemberAccess.Member member, String category) {
    if (!canEventCategory(permissions(db, member), category)) throw notInPosition(category == null ? "running events" : category + " events");
  }

  /**
   * May change this event: events_all; a calendar-only event, any events switch (the edit itself checks the category
   * it is given); a points event, its category's switch.
   */
  public static void requireEvent(JdbcTemplate db, MemberAccess.Member member, UUID event) {
    var perms = permissions(db, member);
    if (perms.contains("events_all")) return;
    var rows = db.queryForList("SELECT kind, category FROM events WHERE id = ?", event);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    var e = rows.getFirst();
    if ("CALENDAR".equals(e.get("kind")) ? perms.stream().anyMatch(p -> p.startsWith("events_")) : canEventCategory(perms, (String) e.get("category"))) return;
    throw notInPosition(e.get("category") == null ? "running events" : e.get("category") + " events");
  }

  public static void requireAttendanceEvent(JdbcTemplate db, MemberAccess.Member member, UUID attendance) {
    var events = db.queryForList("SELECT event_id FROM attendance WHERE id = ?", UUID.class, attendance);
    if (events.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Attendance not found.");
    requireEvent(db, member, events.getFirst());
  }

  /** May decide this point request: requests_all, or the request's category switch. */
  public static void requirePointRequest(JdbcTemplate db, MemberAccess.Member member, UUID request) {
    var perms = permissions(db, member);
    if (perms.contains("requests_all")) return;
    var rows = db.queryForList("SELECT COALESCE(r.category, e.category) FROM point_requests r LEFT JOIN events e ON e.id = r.event_id WHERE r.id = ?", String.class, request);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Point request not found.");
    String category = rows.getFirst();
    if (canDecidePointRequest(perms, category)) return;
    throw notInPosition(category == null ? "deciding point requests" : "deciding " + category + " point requests");
  }

  /** May decide a point request in this category: requests_all, or the category's own switch. */
  static boolean canDecidePointRequest(java.util.Set<String> perms, String category) {
    return perms.contains("requests_all") || (category != null && perms.contains("requests_" + category.toLowerCase()));
  }

  /** May decide requests in this area: requests_all; a point type's own switch; Gladiator Dash and Blitz with gd. */
  static boolean canDecideArea(java.util.Set<String> perms, String category) {
    if (perms.contains("requests_all")) return true;
    if (category == null) return false;
    if (category.equals("Gladiator Dash") || category.equals("Sponsorship Blitz")) return perms.contains("gd");
    return perms.contains("requests_" + category.toLowerCase());
  }

  /** May decide this excused absence: by the event's area (spec decision 16). No type: requests_all only. */
  public static void requireAbsence(JdbcTemplate db, MemberAccess.Member member, UUID request) {
    var rows = db.queryForList("SELECT e.category FROM absence_requests r JOIN events e ON e.id = r.event_id WHERE r.id = ?", String.class, request);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Absence request not found.");
    String category = rows.getFirst();
    if (canDecideArea(permissions(db, member), category)) return;
    throw notInPosition(category == null ? "deciding absences for meetings" : "deciding " + category + " absences");
  }

  /** Each position (Admin first) with its switches, for the Settings screen. */
  public List<Map<String, Object>> matrix() {
    var on = new HashMap<String, List<String>>();
    db.queryForList("SELECT position_key, permission FROM position_permissions")
        .forEach(r -> on.computeIfAbsent((String) r.get("position_key"), k -> new ArrayList<>()).add((String) r.get("permission")));
    var out = new ArrayList<Map<String, Object>>();
    for (var p : catalog()) {
      String key = (String) p.get("key");
      var row = new java.util.LinkedHashMap<String, Object>(p);
      row.put("permissions", ADMIN.equals(key) ? PERMISSIONS : PERMISSIONS.stream().filter(x -> on.getOrDefault(key, List.of()).contains(x)).toList());
      row.put("locked", ADMIN.equals(key));
      out.add(row);
    }
    return out;
  }

  /** Admin only: turn one switch on or off for one position. Audited. */
  @Transactional
  public boolean setPermission(MemberAccess.Member actor, String position, String permission, boolean on) {
    OfficerRoleGuard.require(db, actor.id());
    requireAdmin(db, actor);
    if (ADMIN.equals(position)) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "ADMIN_HAS_ALL", "Admin always has every permission.");
    var titles = db.queryForList("SELECT title FROM positions WHERE key = ?", String.class, position);
    if (titles.isEmpty()) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_POSITION", "Choose one of the listed positions.");
    if (!PERMISSIONS.contains(permission)) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PERMISSION", "Choose one of the listed permissions.");
    int changed = on
        ? db.update("INSERT INTO position_permissions (position_key, permission) VALUES (?, ?) ON CONFLICT DO NOTHING", position, permission)
        : db.update("DELETE FROM position_permissions WHERE position_key = ? AND permission = ?", position, permission);
    if (changed == 0) return false;
    audit.record(actor.id(), "POSITION_PERMISSION_CHANGED", null, null, titles.getFirst() + (on ? " can now " : " can no longer ") + DESCRIBE.get(permission) + ".");
    return true;
  }

  public static final Map<String, String> DESCRIBE = Map.ofEntries(
      Map.entry("events_all", "run events in every category"), Map.entry("events_brotherhood", "run Brotherhood events"),
      Map.entry("events_service", "run Service events"), Map.entry("events_leadership", "run Leadership events"),
      Map.entry("requests_all", "decide every point request and excused absence"),
      Map.entry("requests_brotherhood", "decide Brotherhood point requests and absences"),
      Map.entry("requests_service", "decide Service point requests and absences"),
      Map.entry("requests_leadership", "decide Leadership point requests and absences"),
      Map.entry("challenges", "run groups and challenges (Leadership Officer)"),
      Map.entry("points_correct", "correct points (adjustments and removed credit)"), Map.entry("gd", "record Gladiator Dash, review GD requests and decide absences for Gladiator Dash events"),
      Map.entry("posts", "post to the bulletin, polls and documents"), Map.entry("roster", "manage the roster and Leadership Officers"),
      Map.entry("semesters", "set up semesters"), Map.entry("positions", "assign positions other than Admin"),
      Map.entry("finance", "review reimbursements and mark them paid"));

  /**
   * Leadership Officer powers for a semester (groups, publishing challenges, reviewing entries, leadership history):
   * a Leadership Officer appointment for that semester, or an active officer who is Admin or holds a position whose
   * "challenges" switch is on (the Leadership position by default), in every semester.
   */
  public static boolean leadsChallenges(JdbcTemplate db, UUID member, UUID semester) {
    return Boolean.TRUE.equals(db.queryForObject("""
        SELECT EXISTS (SELECT 1 FROM leadership_officers WHERE member_id = ? AND semester_id = ?)
            OR EXISTS (SELECT 1 FROM members m WHERE m.id = ? AND m.active AND m.role = 'officer' AND (
                 EXISTS (SELECT 1 FROM member_positions mp WHERE mp.member_id = m.id AND mp.position_key = 'admin')
                 OR EXISTS (SELECT 1 FROM member_positions mp JOIN position_permissions pp ON pp.position_key = mp.position_key
                            WHERE mp.member_id = m.id AND pp.permission = 'challenges')))""",
        Boolean.class, member, semester, member));
  }

  /** Called when officer access is revoked: positions come with officer access, so they go with it. */
  void removeAllWithAccess(UUID actor, UUID member, String name) {
    var held = titles(member);
    if (held.isEmpty()) return;
    db.update("DELETE FROM member_positions WHERE member_id = ?", member);
    audit.record(actor, "POSITION_REMOVED", member, null, name + " is no longer " + String.join(", ", held) + " (officer access revoked).");
  }
}
