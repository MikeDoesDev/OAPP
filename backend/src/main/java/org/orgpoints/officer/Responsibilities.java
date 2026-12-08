package org.orgpoints.officer;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.GladiatorDash;

/**
 * Scoped responsibilities: Head CCA, Class Candidate Advisor (CCA) and the Gladiator Dash role (docs/decisions.md D1).
 *
 * <p>Unlike positions, these never make someone an officer. Each grants exactly what the decision log says:
 * <ul>
 *   <li>CCA: their assigned members' names, photos, class, points and attendance. Nothing else.</li>
 *   <li>Head CCA: the same for every advisor's members; appoints and removes CCAs; assigns members to advisors.</li>
 *   <li>GD Marketing / GD Logistics: one role with two titles: record Gladiator Dash calls, the Blitz and activities.</li>
 * </ul>
 * Admins (and officers with the "positions" switch) grant any of them; a Head CCA grants CCA only. Each ends at the
 * May election handover unless given another end date. Every grant, removal and assignment is audited.
 */
@Service
public class Responsibilities {
  static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  public static final List<String> ROLES = List.of("head_cca", "cca", "gd_marketing", "gd_logistics");
  public static final List<String> GD = List.of("gd_marketing", "gd_logistics");
  static final Map<String, String> TITLES = Map.of("head_cca", "Head Class Candidate Advisor", "cca", "Class Candidate Advisor",
      "gd_marketing", "GD Marketing", "gd_logistics", "GD Logistics");
  /** What each role lets someone do, in the words the grant screen shows before saving (the permission preview). */
  static final Map<String, List<String>> GRANTS = Map.of(
      "cca", List.of("See their assigned members' names, photos and class", "See those members' points and attendance this semester"),
      "head_cca", List.of("Everything a Class Candidate Advisor can see, for every advisor's members",
          "Appoint and remove Class Candidate Advisors", "Choose which members each advisor looks after"),
      "gd_marketing", List.of("Record Gladiator Dash calls, the Sponsorship Blitz and activities for every member", "Add or retire GD activities"),
      "gd_logistics", List.of("Record Gladiator Dash calls, the Sponsorship Blitz and activities for every member", "Add or retire GD activities"));
  static final String NOT_GRANTED = "No Officer Portal, roster, exports, settings, or other groups' goals";

  private final JdbcTemplate db;
  private final Clock clock;
  private final AuditLog audit;
  private final AttendanceService attendance;

  public Responsibilities(JdbcTemplate db, Clock clock, AuditLog audit, AttendanceService attendance) {
    this.db = db; this.clock = clock; this.audit = audit; this.attendance = attendance;
  }

  LocalDate today() { return LocalDate.now(clock.withZone(CENTRAL)); }

  /** The last day of May on or after today: when terms change at elections (D1c). */
  static LocalDate defaultEnd(LocalDate today) {
    LocalDate may = LocalDate.of(today.getYear(), 5, 31);
    return today.isAfter(may) ? may.plusYears(1) : may;
  }

  /** Roles a member holds today (not removed, not past their end date). */
  public Set<String> active(UUID member) {
    return new HashSet<>(db.queryForList("SELECT role FROM responsibilities WHERE member_id=? AND revoked_at IS NULL AND ends_on>=?",
        String.class, member, java.sql.Date.valueOf(today())));
  }

  public static boolean holdsAny(JdbcTemplate db, UUID member, Collection<String> roles) {
    return Boolean.TRUE.equals(db.queryForObject("""
        SELECT EXISTS (SELECT 1 FROM responsibilities WHERE member_id=? AND role = ANY (?) AND revoked_at IS NULL
          AND ends_on >= (now() AT TIME ZONE 'America/Chicago')::date)""", Boolean.class, member, roles.toArray(String[]::new)));
  }

  private boolean managesRoles(MemberAccess.Member actor) {
    return "officer".equals(actor.role()) && Positions.permissions(db, actor).contains("positions");
  }

  private static ApiException forbidden(String message) { return new ApiException(HttpStatus.FORBIDDEN, "RESPONSIBILITY_LIMIT", message); }
  private static ApiException invalid(String message) { return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_RESPONSIBILITY", message); }

  /** Who can give or take away this role: Admin / "positions" officers for any, a Head CCA for CCA only. */
  private void requireGranter(MemberAccess.Member actor, String role) {
    if (managesRoles(actor)) return;
    if ("cca".equals(role) && active(actor.id()).contains("head_cca")) return;
    throw forbidden("cca".equals(role) ? "Only the Head CCA or an Admin can appoint Class Candidate Advisors."
        : "Only an Admin can give this role.");
  }

  /** Every open grant, for the Roles screen and the Head CCA. */
  public List<Map<String, Object>> list() {
    var rows = db.queryForList("""
        SELECT r.member_id, m.display_name, r.role, r.ends_on, r.granted_at, g.display_name AS granted_by_name
        FROM responsibilities r JOIN member_public_identity m ON m.id=r.member_id LEFT JOIN member_public_identity g ON g.id=r.granted_by
        WHERE r.revoked_at IS NULL ORDER BY r.role, lower(m.display_name)""");
    for (var r : rows) {
      r.put("title", TITLES.get((String) r.get("role")));
      r.put("expired", ((java.sql.Date) r.get("ends_on")).toLocalDate().isBefore(today()));
    }
    return rows;
  }

  /** The permission preview: what a role grants and what it doesn't. */
  public static Map<String, Object> describe() {
    var out = new LinkedHashMap<String, Object>();
    for (String role : ROLES) out.put(role, Map.of("title", TITLES.get(role), "grants", GRANTS.get(role), "notGranted", NOT_GRANTED));
    return out;
  }

  @Transactional
  public void set(MemberAccess.Member actor, UUID member, String role, boolean hold, LocalDate endsOn) {
    if (!ROLES.contains(role)) throw invalid("Unknown role.");
    requireGranter(actor, role);
    var target = db.queryForList("SELECT active FROM members WHERE id=? FOR UPDATE", member);
    if (target.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Member not found.");
    String name = db.queryForObject("SELECT display_name FROM member_public_identity WHERE id=?", String.class, member);
    if (hold) {
      if (!Boolean.TRUE.equals(target.getFirst().get("active"))) throw invalid("Only active members can be given a role.");
      LocalDate end = endsOn == null ? defaultEnd(today()) : endsOn;
      if (end.isBefore(today())) throw invalid("Pick an end date that hasn't passed.");
      if (end.isAfter(today().plusYears(2))) throw invalid("A role can last at most two years before someone renews it.");
      // A lapsed grant is closed first, so the person can be given the role again.
      db.update("UPDATE responsibilities SET revoked_at=?, revoked_by=? WHERE member_id=? AND role=? AND revoked_at IS NULL AND ends_on<?",
          Timestamp.from(clock.instant()), actor.id(), member, role, java.sql.Date.valueOf(today()));
      int changed = db.update("UPDATE responsibilities SET ends_on=? WHERE member_id=? AND role=? AND revoked_at IS NULL", java.sql.Date.valueOf(end), member, role);
      if (changed == 0) db.update("INSERT INTO responsibilities(id,member_id,role,ends_on,granted_by,granted_at) VALUES (?,?,?,?,?,?)",
          UUID.randomUUID(), member, role, java.sql.Date.valueOf(end), actor.id(), Timestamp.from(clock.instant()));
      audit.record(actor.id(), changed == 0 ? "RESPONSIBILITY_GRANTED" : "RESPONSIBILITY_RENEWED", member, null, name + ": " + TITLES.get(role) + " until " + end);
    } else {
      int n = db.update("UPDATE responsibilities SET revoked_at=?, revoked_by=? WHERE member_id=? AND role=? AND revoked_at IS NULL",
          Timestamp.from(clock.instant()), actor.id(), member, role);
      if (n == 0) return;
      // An advisor who steps down no longer has members; they show as unassigned for the Head CCA to place again.
      if (role.equals("cca") || role.equals("head_cca")) {
        if (!active(member).contains("cca") && !active(member).contains("head_cca")) db.update("DELETE FROM cca_assignments WHERE cca_id=?", member);
      }
      audit.record(actor.id(), "RESPONSIBILITY_REMOVED", member, null, name + ": no longer " + TITLES.get(role));
    }
  }

  /** The Head CCA (or an Admin) puts a member with an advisor, or (ccaId null) takes them off. */
  @Transactional
  public void assign(MemberAccess.Member actor, UUID member, UUID ccaId) {
    if (!managesRoles(actor) && !active(actor.id()).contains("head_cca")) throw forbidden("Only the Head CCA or an Admin can assign members to advisors.");
    String name = db.queryForObject("SELECT display_name FROM member_public_identity WHERE id=?", String.class, member);
    if (ccaId == null) {
      if (db.update("DELETE FROM cca_assignments WHERE member_id=?", member) > 0)
        audit.record(actor.id(), "CCA_UNASSIGNED", member, null, name + " no longer has an advisor");
      return;
    }
    var advisorRoles = active(ccaId);
    if (!advisorRoles.contains("cca") && !advisorRoles.contains("head_cca")) throw invalid("Choose someone who is a Class Candidate Advisor.");
    if (member.equals(ccaId)) throw invalid("An advisor can't be their own advisor.");
    Boolean active = db.queryForObject("SELECT active FROM members WHERE id=?", Boolean.class, member);
    if (!Boolean.TRUE.equals(active)) throw invalid("Only active members can be assigned.");
    db.update("""
        INSERT INTO cca_assignments(member_id,cca_id,assigned_by,assigned_at) VALUES (?,?,?,?)
        ON CONFLICT (member_id) DO UPDATE SET cca_id=EXCLUDED.cca_id, assigned_by=EXCLUDED.assigned_by, assigned_at=EXCLUDED.assigned_at""",
        member, ccaId, actor.id(), Timestamp.from(clock.instant()));
    String advisor = db.queryForObject("SELECT display_name FROM member_public_identity WHERE id=?", String.class, ccaId);
    audit.record(actor.id(), "CCA_ASSIGNED", member, null, name + " is now with " + advisor);
  }

  /** One member as an advisor sees them: identity, class, and this semester's points. Never contact details. */
  private Map<String, Object> memberCard(UUID member, UUID semester) {
    var card = new LinkedHashMap<String, Object>(db.queryForMap("""
        SELECT m.id, i.display_name, i.photo_revision, EXISTS (SELECT 1 FROM member_photos ph WHERE ph.member_id=m.id) AS has_photo,
          p.cc_year, p.grad_year
        FROM members m JOIN member_public_identity i ON i.id=m.id LEFT JOIN member_profiles p ON p.member_id=m.id
        WHERE m.id=?""", member));
    if (semester != null) {
      card.put("categories", attendance.progress(member, semester).get("categories"));
      card.put("checkIns", db.queryForObject("SELECT count(*) FROM attendance WHERE member_id=? AND semester_id=? AND NOT revoked", Integer.class, member, semester));
      card.put("lastCheckIn", db.queryForObject("SELECT max(recorded_at) FROM attendance WHERE member_id=? AND semester_id=? AND NOT revoked", Timestamp.class, member, semester));
    }
    return card;
  }

  /**
   * "Your responsibilities": only what the viewer's roles allow. A member with none gets an empty list; nothing here
   * is ever wider than the decision log's scope (D1).
   */
  public Map<String, Object> workspace(MemberAccess.Member viewer, UUID semester) {
    var roles = active(viewer.id());
    var out = new LinkedHashMap<String, Object>();
    out.put("roles", db.queryForList("""
        SELECT role, ends_on FROM responsibilities WHERE member_id=? AND revoked_at IS NULL AND ends_on>=? ORDER BY role""",
        viewer.id(), java.sql.Date.valueOf(today())).stream().map(r -> {
          var m = new LinkedHashMap<String, Object>(r);
          m.put("title", TITLES.get((String) r.get("role")));
          m.put("grants", GRANTS.get((String) r.get("role")));
          return (Map<String, Object>) m;
        }).toList());
    if (roles.contains("cca") || roles.contains("head_cca")) {
      out.put("myMembers", db.queryForList("SELECT member_id FROM cca_assignments a JOIN members m ON m.id=a.member_id WHERE a.cca_id=? AND m.active",
          UUID.class, viewer.id()).stream().map(id -> memberCard(id, semester)).toList());
    }
    if (roles.contains("head_cca") || managesRoles(viewer)) {
      var advisors = new ArrayList<Map<String, Object>>();
      for (var a : db.queryForList("""
          SELECT DISTINCT r.member_id, i.display_name FROM responsibilities r JOIN member_public_identity i ON i.id=r.member_id
          WHERE r.role IN ('cca','head_cca') AND r.revoked_at IS NULL AND r.ends_on>=? ORDER BY i.display_name""", java.sql.Date.valueOf(today()))) {
        var advisor = new LinkedHashMap<String, Object>(a);
        advisor.put("members", db.queryForList("SELECT member_id FROM cca_assignments a JOIN members m ON m.id=a.member_id WHERE a.cca_id=? AND m.active",
            UUID.class, a.get("member_id")).stream().map(id -> memberCard(id, semester)).toList());
        advisors.add(advisor);
      }
      out.put("advisors", advisors);
    }
    out.put("gd", roles.stream().anyMatch(GD::contains));
    return out;
  }

  /** Members' Gladiator Dash checklists, for the GD role's screen. Names and GD progress only. */
  public List<Map<String, Object>> gdMembers(UUID semester, GladiatorDash gladiatorDash) {
    var rows = db.queryForList("""
        SELECT m.id, i.display_name FROM members m JOIN member_public_identity i ON i.id=m.id WHERE m.active ORDER BY lower(i.display_name), m.id""");
    for (var r : rows) r.put("gd", gladiatorDash.status((UUID) r.get("id"), semester));
    return rows;
  }
}
