package org.orgpoints.members;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Alumni (docs/decisions.md D6-D7). Graduating keeps a member's history, ends their place on the active roster and
 * any officer role or responsibility, and lets them keep signing in to the directory, the map and their own profile.
 */
@Service
public class Alumni {
  static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  /** A fixed list keeps filters useful (D6b). */
  public static final List<String> INDUSTRIES = List.of(
      "Accounting", "Aerospace and defense", "Agriculture", "Architecture and construction", "Banking and finance", "Consulting",
      "Education", "Energy: oil and gas", "Energy: power and renewables", "Engineering services", "Government and public service",
      "Healthcare", "Hospitality", "Insurance", "Law", "Manufacturing", "Marketing and media", "Military", "Nonprofit",
      "Real estate", "Retail and consumer goods", "Sales", "Software and technology", "Sports and recreation",
      "Transportation and logistics", "Other");
  private static final Pattern EMAIL = Pattern.compile("^[^@\\s]{1,64}@[^@\\s]{1,185}\\.[^@\\s]{2,}$");

  private final JdbcTemplate db;
  private final Clock clock;
  private final AuditLog audit;

  public Alumni(JdbcTemplate db, Clock clock, AuditLog audit) { this.db = db; this.clock = clock; this.audit = audit; }

  LocalDate today() { return LocalDate.now(clock.withZone(CENTRAL)); }

  public static boolean isAlumnus(JdbcTemplate db, UUID member) {
    return Boolean.TRUE.equals(db.queryForObject("SELECT NOT active AND alumni_since IS NOT NULL FROM members WHERE id=?", Boolean.class, member));
  }

  private static ApiException invalid(String message) { return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_ALUMNI", message); }

  /**
   * Members whose graduation month has passed and who are still on the active roster: the list officers confirm in bulk
   * at the May handover (D6a). Officers aren't offered until their positions are handed over.
   */
  public List<Map<String, Object>> graduates() {
    LocalDate today = today();
    return db.queryForList("""
        SELECT m.id, i.display_name, p.grad_month, p.grad_year, m.role,
          EXISTS (SELECT 1 FROM member_positions mp WHERE mp.member_id=m.id) AS has_position
        FROM members m JOIN member_public_identity i ON i.id=m.id JOIN member_profiles p ON p.member_id=m.id
        WHERE m.active AND p.grad_year IS NOT NULL AND (p.grad_year < ? OR (p.grad_year = ? AND p.grad_month <= ?))
        ORDER BY p.grad_year, p.grad_month, lower(i.display_name)""", today.getYear(), today.getYear(), today.getMonthValue());
  }

  /** Makes these members alumni. Officers with positions are refused: hand their positions over first. */
  @Transactional
  public int graduate(MemberAccess.Member actor, List<UUID> members) {
    if (members == null || members.isEmpty()) throw invalid("Choose at least one member.");
    if (members.size() > 300) throw invalid("Graduate at most 300 members at a time.");
    int done = 0;
    for (UUID id : new LinkedHashSet<>(members)) {
      var rows = db.queryForList("SELECT active, role, alumni_since FROM members WHERE id=? FOR UPDATE", id);
      if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Member not found.");
      var m = rows.getFirst();
      if (!Boolean.TRUE.equals(m.get("active"))) continue;
      boolean positions = Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS (SELECT 1 FROM member_positions WHERE member_id=?)", Boolean.class, id));
      if ("officer".equals(m.get("role")) || positions) {
        String name = db.queryForObject("SELECT display_name FROM member_public_identity WHERE id=?", String.class, id);
        throw new ApiException(HttpStatus.CONFLICT, "STILL_AN_OFFICER", name + " is still an officer. Hand over their positions first, then graduate them.");
      }
      db.update("UPDATE members SET active=FALSE, alumni_since=? WHERE id=?", java.sql.Date.valueOf(today()), id);
      db.update("UPDATE responsibilities SET revoked_at=?, revoked_by=? WHERE member_id=? AND revoked_at IS NULL", Timestamp.from(clock.instant()), actor.id(), id);
      db.update("DELETE FROM cca_assignments WHERE member_id=? OR cca_id=?", id, id);
      history(id, "BECAME_ALUMNUS", actor.id(), null);
      done++;
    }
    audit.record(actor.id(), "MEMBERS_GRADUATED", null, null, done + (done == 1 ? " member is" : " members are") + " now alumni");
    return done;
  }

  /** A returning member: back on the active roster; past semesters are unchanged. */
  @Transactional
  public void returnToRoster(MemberAccess.Member actor, UUID member) {
    if (db.update("UPDATE members SET active=TRUE, alumni_since=NULL WHERE id=? AND alumni_since IS NOT NULL", member) == 0)
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "That person isn't an alumnus.");
    history(member, "RETURNED", actor.id(), null);
    audit.record(actor.id(), "ALUMNUS_RETURNED", member, null, "Back on the active roster");
  }

  void history(UUID member, String change, UUID actor, String note) {
    db.update("INSERT INTO membership_history(id,member_id,change,actor_id,note,created_at) VALUES (?,?,?,?,?,?)",
        UUID.randomUUID(), member, change, actor, note, Timestamp.from(clock.instant()));
  }

  public record WorkInput(String employer, String jobTitle, String industry, String metroId, String contactEmail,
      Boolean contactEmailVisible, Boolean mentoring, Boolean careerQuestions) {}

  public Map<String, Object> work(UUID member) {
    var rows = db.queryForList("SELECT employer, job_title, industry, metro_id, contact_email, contact_email_visible, mentoring, career_questions, confirmed_at FROM member_work WHERE member_id=?", member);
    var out = new LinkedHashMap<String, Object>();
    out.put("work", rows.isEmpty() ? null : rows.getFirst());
    out.put("industries", INDUSTRIES);
    out.put("metros", db.queryForList("SELECT id, name, state FROM metros ORDER BY name"));
    return out;
  }

  private static String clean(String value, int max, String label) {
    if (value == null || value.isBlank()) return null;
    String v = value.trim();
    if (v.length() > max) throw invalid(label + " must be at most " + max + " characters.");
    return v;
  }

  /** Saving also confirms the profile is current ("last confirmed"). */
  public void saveWork(UUID member, WorkInput in) {
    String employer = clean(in.employer(), 120, "Employer"), title = clean(in.jobTitle(), 120, "Job title");
    String industry = clean(in.industry(), 60, "Industry");
    if (industry != null && !INDUSTRIES.contains(industry)) throw invalid("Choose an industry from the list.");
    String metro = clean(in.metroId(), 40, "Work city");
    if (metro != null && !Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS (SELECT 1 FROM metros WHERE id=?)", Boolean.class, metro)))
      throw invalid("Choose a work city from the list.");
    String email = clean(in.contactEmail(), 254, "Contact email");
    if (email != null && !EMAIL.matcher(email).matches()) throw invalid("Enter a valid contact email.");
    db.update("""
        INSERT INTO member_work(member_id,employer,job_title,industry,metro_id,contact_email,contact_email_visible,mentoring,career_questions,confirmed_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT (member_id) DO UPDATE SET employer=EXCLUDED.employer, job_title=EXCLUDED.job_title, industry=EXCLUDED.industry,
          metro_id=EXCLUDED.metro_id, contact_email=EXCLUDED.contact_email, contact_email_visible=EXCLUDED.contact_email_visible,
          mentoring=EXCLUDED.mentoring, career_questions=EXCLUDED.career_questions, confirmed_at=EXCLUDED.confirmed_at""",
        member, employer, title, industry, metro, email, !Boolean.FALSE.equals(in.contactEmailVisible()),
        Boolean.TRUE.equals(in.mentoring()), Boolean.TRUE.equals(in.careerQuestions()), Timestamp.from(clock.instant()));
  }

  /**
   * Where alumni work, by metro (D7: US only). Only people who chose a work city, and only alumni. Coordinates are the
   * metro's, never a person's.
   */
  public List<Map<String, Object>> map() {
    var metros = db.queryForList("""
        SELECT mt.id, mt.name, mt.state, mt.lat, mt.lon, count(*) AS people
        FROM member_work w JOIN members m ON m.id=w.member_id JOIN metros mt ON mt.id=w.metro_id
        WHERE m.alumni_since IS NOT NULL AND NOT m.active
        GROUP BY mt.id ORDER BY people DESC, mt.name""");
    for (var metro : metros) {
      metro.put("members", db.queryForList("""
          SELECT i.id, i.display_name, w.employer, w.job_title, w.industry
          FROM member_work w JOIN members m ON m.id=w.member_id JOIN member_public_identity i ON i.id=m.id
          WHERE w.metro_id=? AND m.alumni_since IS NOT NULL AND NOT m.active ORDER BY lower(i.display_name)""", metro.get("id")));
    }
    return metros;
  }
}
