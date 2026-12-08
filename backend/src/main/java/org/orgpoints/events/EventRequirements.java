package org.orgpoints.events;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.points.GladiatorDash;

/**
 * Point requirements for restricted events, e.g. "Semi Formal: 6 Service, 3 Brotherhood and 4 Leadership by Dec 1,
 * and Gladiator Dash complete".
 *
 * <p>What counts toward a requirement: credit from events in the same semester that happened (opened) on or before
 * the deadline day, including attendance an officer added later for such an event; and officer point adjustments
 * made by the end of the deadline day. Gladiator Dash uses the member's current record. After the deadline the
 * category numbers therefore stop moving; an officer who wants to count a later correction moves the deadline,
 * which is audited.
 *
 * <p>Who sees what: a member sees only their own status. Officers see everyone's (the qualifying list).
 */
@Service
public class EventRequirements {
  private static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  static final List<String> CATEGORIES = List.of("Service", "Brotherhood", "Leadership");

  private final JdbcTemplate db;
  private final Clock clock;
  private final GladiatorDash gladiatorDash;
  private final AuditLog audit;

  public EventRequirements(JdbcTemplate db, Clock clock, GladiatorDash gladiatorDash, AuditLog audit) {
    this.db = db;
    this.clock = clock;
    this.gladiatorDash = gladiatorDash;
    this.audit = audit;
  }

  /** The last instant that counts: the end of the deadline day in Central Time. */
  static Instant cutoff(LocalDate deadline) {
    return deadline.plusDays(1).atStartOfDay(CENTRAL).toInstant();
  }

  // ---------------------------------------------------------------- officers set it

  /**
   * @param serviceMin minimum Service points (0 for none), likewise brotherhoodMin and leadershipMin
   * @param gdRequired Gladiator Dash must also be complete
   * @param deadline points must be earned by the end of this day
   * @param blockCheckIn refuse check-in to members who don't qualify; off means they are only flagged for officers
   * @param note optional words members see, e.g. "Required to buy a Semi ticket"
   */
  public record Requirement(@NotNull @Min(0) @Max(1000) Integer serviceMin, @NotNull @Min(0) @Max(1000) Integer brotherhoodMin,
      @NotNull @Min(0) @Max(1000) Integer leadershipMin, @NotNull Boolean gdRequired, @NotNull LocalDate deadline,
      @NotNull Boolean blockCheckIn, @Size(max = 300) String note) {}

  private Map<String, Object> event(UUID event, boolean lock) {
    var rows = db.queryForList("SELECT id, title, semester_id, opens_at FROM events WHERE id = ?" + (lock ? " FOR UPDATE" : ""), event);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    return rows.getFirst();
  }

  private static String describe(Requirement r) {
    var parts = new ArrayList<String>();
    if (r.serviceMin() > 0) parts.add(r.serviceMin() + " Service");
    if (r.brotherhoodMin() > 0) parts.add(r.brotherhoodMin() + " Brotherhood");
    if (r.leadershipMin() > 0) parts.add(r.leadershipMin() + " Leadership");
    if (r.gdRequired()) parts.add("Gladiator Dash");
    return String.join(", ", parts) + " by " + r.deadline() + (r.blockCheckIn() ? "; check-in blocked for members who don't qualify" : "");
  }

  @Transactional
  public void set(MemberAccess.Member actor, UUID eventId, Requirement r) {
    var event = event(eventId, true);
    Semesters.requireOpen(db, (UUID) event.get("semester_id"));
    if (r.serviceMin() + r.brotherhoodMin() + r.leadershipMin() == 0 && !r.gdRequired()) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "EMPTY_REQUIREMENT", "Set at least one minimum, or require Gladiator Dash.");
    }
    LocalDate eventDay = ((Timestamp) event.get("opens_at")).toInstant().atZone(CENTRAL).toLocalDate();
    if (r.deadline().isAfter(eventDay)) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "DEADLINE_AFTER_EVENT", "The deadline must be on or before the day of the event.");
    }
    String note = r.note() == null || r.note().isBlank() ? null : r.note().trim();
    boolean existed = !db.queryForList("SELECT event_id FROM event_requirements WHERE event_id = ?", eventId).isEmpty();
    db.update("""
        INSERT INTO event_requirements (event_id, service_min, brotherhood_min, leadership_min, gd_required, deadline, block_check_in, note, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, now())
        ON CONFLICT (event_id) DO UPDATE SET service_min = EXCLUDED.service_min, brotherhood_min = EXCLUDED.brotherhood_min,
          leadership_min = EXCLUDED.leadership_min, gd_required = EXCLUDED.gd_required, deadline = EXCLUDED.deadline,
          block_check_in = EXCLUDED.block_check_in, note = EXCLUDED.note, updated_by = EXCLUDED.updated_by, updated_at = now()""",
        eventId, r.serviceMin(), r.brotherhoodMin(), r.leadershipMin(), r.gdRequired(), r.deadline(), r.blockCheckIn(), note, actor.id());
    audit.record(actor.id(), existed ? "REQUIREMENT_CHANGED" : "REQUIREMENT_SET", null, (UUID) event.get("semester_id"),
        event.get("title") + ": requires " + describe(r) + ".");
  }

  @Transactional
  public void remove(MemberAccess.Member actor, UUID eventId) {
    var event = event(eventId, true);
    Semesters.requireOpen(db, (UUID) event.get("semester_id"));
    if (db.update("DELETE FROM event_requirements WHERE event_id = ?", eventId) == 1) {
      audit.record(actor.id(), "REQUIREMENT_REMOVED", null, (UUID) event.get("semester_id"), event.get("title") + " is open to everyone again.");
    }
  }

  // ---------------------------------------------------------------- reading

  /** The requirement on one event, or null. */
  public Map<String, Object> of(UUID eventId) {
    var rows = db.queryForList("""
        SELECT r.event_id, r.service_min, r.brotherhood_min, r.leadership_min, r.gd_required, r.deadline, r.block_check_in, r.note,
               r.updated_at, m.display_name AS updated_by_name
        FROM event_requirements r JOIN members m ON m.id = r.updated_by WHERE r.event_id = ?""", eventId);
    return rows.isEmpty() ? null : rows.getFirst();
  }

  /** Points per member and category that count toward a requirement with this cutoff. One query for everyone. */
  private Map<UUID, Map<String, Integer>> creditsBy(UUID semester, Instant cutoff, UUID onlyMember) {
    Timestamp at = Timestamp.from(cutoff);
    var args = new ArrayList<Object>();
    args.add(semester);
    args.add(at);
    if (onlyMember != null) args.add(onlyMember);
    args.add(semester);
    args.add(at);
    if (onlyMember != null) args.add(onlyMember);
    String sql = "SELECT member_id, category, sum(points)::integer AS points FROM ("
        // Attendance counts when its event happened by the cutoff, even if an officer recorded it later.
        + " SELECT a.member_id, a.category, a.awarded_points AS points FROM attendance a JOIN events e ON e.id = a.event_id"
        + " WHERE a.semester_id = ? AND NOT a.revoked AND e.opens_at < ?" + (onlyMember == null ? "" : " AND a.member_id = ?")
        + " UNION ALL"
        // Officer adjustments count when they were made by the cutoff.
        + " SELECT member_id, category, delta AS points FROM point_adjustments"
        + " WHERE semester_id = ? AND created_at < ?" + (onlyMember == null ? "" : " AND member_id = ?")
        + ") credit GROUP BY member_id, category";
    var result = new HashMap<UUID, Map<String, Integer>>();
    db.queryForList(sql, args.toArray()).forEach(row -> result.computeIfAbsent((UUID) row.get("member_id"), k -> new HashMap<>())
        .put((String) row.get("category"), ((Number) row.get("points")).intValue()));
    return result;
  }

  /** One member's standing against one requirement, in the shape both members and officers read. */
  private Map<String, Object> standing(Map<String, Object> req, Map<String, Integer> credits, boolean gdComplete) {
    var categories = new ArrayList<Map<String, Object>>();
    boolean qualifies = true;
    for (String category : CATEGORIES) {
      int min = ((Number) req.get(category.toLowerCase() + "_min")).intValue();
      if (min == 0) continue;
      int earned = credits == null ? 0 : credits.getOrDefault(category, 0);
      int short_ = Math.max(0, min - earned);
      if (short_ > 0) qualifies = false;
      var row = new LinkedHashMap<String, Object>();
      row.put("category", category);
      row.put("required", min);
      row.put("earned", earned);
      row.put("short", short_);
      categories.add(row);
    }
    boolean gdRequired = Boolean.TRUE.equals(req.get("gd_required"));
    if (gdRequired && !gdComplete) qualifies = false;
    var result = new LinkedHashMap<String, Object>();
    result.put("categories", categories);
    result.put("gdRequired", gdRequired);
    result.put("gdComplete", gdComplete);
    result.put("qualifies", qualifies);
    return result;
  }

  private Map<String, Object> describeRequirement(Map<String, Object> req) {
    LocalDate deadline = ((java.sql.Date) req.get("deadline")).toLocalDate();
    var result = new LinkedHashMap<String, Object>();
    result.put("deadline", deadline);
    result.put("deadlinePassed", !clock.instant().isBefore(cutoff(deadline)));
    result.put("blockCheckIn", req.get("block_check_in"));
    result.put("note", req.get("note"));
    result.put("serviceMin", req.get("service_min"));
    result.put("brotherhoodMin", req.get("brotherhood_min"));
    result.put("leadershipMin", req.get("leadership_min"));
    result.put("gdRequired", req.get("gd_required"));
    return result;
  }

  /** Every restricted event in a semester with the member's own standing. Safe to show to that member. */
  public List<Map<String, Object>> mine(UUID member, UUID semester) {
    var rows = db.queryForList("""
        SELECT r.*, e.id AS event_id, e.title, e.opens_at, e.location, e.category AS event_category
        FROM event_requirements r JOIN events e ON e.id = r.event_id
        WHERE e.semester_id = ? AND NOT (e.closed AND e.closed_at IS NOT NULL AND e.closed_at < e.opens_at)
        ORDER BY e.opens_at""", semester);
    boolean gdComplete = rows.stream().anyMatch(r -> Boolean.TRUE.equals(r.get("gd_required")))
        && Boolean.TRUE.equals(gladiatorDash.status(member, semester).get("complete"));
    var result = new ArrayList<Map<String, Object>>();
    for (var req : rows) {
      Instant cut = cutoff(((java.sql.Date) req.get("deadline")).toLocalDate());
      var item = new LinkedHashMap<String, Object>();
      item.put("eventId", req.get("event_id"));
      item.put("title", req.get("title"));
      item.put("opensAt", req.get("opens_at"));
      item.put("location", req.get("location"));
      item.putAll(describeRequirement(req));
      item.put("standing", standing(req, creditsBy(semester, cut, member).get(member), gdComplete));
      result.add(item);
    }
    return result;
  }

  /** Whether one member qualifies for one event right now; null when the event has no requirement. */
  public Boolean qualifies(UUID member, UUID eventId) {
    var req = of(eventId);
    if (req == null) return null;
    UUID semester = (UUID) event(eventId, false).get("semester_id");
    Instant cut = cutoff(((java.sql.Date) req.get("deadline")).toLocalDate());
    boolean gd = Boolean.TRUE.equals(req.get("gd_required")) && Boolean.TRUE.equals(gladiatorDash.status(member, semester).get("complete"));
    return (Boolean) standing(req, creditsBy(semester, cut, member).get(member), gd).get("qualifies");
  }

  /**
   * Refuses check-in when the event blocks members who don't qualify and this member doesn't. Members who already
   * have attendance for the event are never refused (the check-in then reports "already checked in").
   */
  public void requireAllowed(UUID member, String token) {
    var rows = db.queryForList("SELECT id FROM events WHERE token_hash = ? OR share_token = ?", UUID.class, EventService.hash(token), token);
    if (rows.isEmpty()) return; // the check-in itself reports an unavailable link
    UUID eventId = rows.getFirst();
    var req = of(eventId);
    if (req == null || !Boolean.TRUE.equals(req.get("block_check_in"))) return;
    if (!db.queryForList("SELECT id FROM attendance WHERE member_id = ? AND event_id = ?", member, eventId).isEmpty()) return;
    if (Boolean.FALSE.equals(qualifies(member, eventId))) {
      throw new ApiException(HttpStatus.FORBIDDEN, "NOT_QUALIFIED", refusal(member, eventId));
    }
  }

  /** The words a member reads when check-in is refused. */
  public String refusal(UUID member, UUID eventId) {
    var req = of(eventId);
    var mineList = mine(member, (UUID) event(eventId, false).get("semester_id"));
    var item = mineList.stream().filter(i -> eventId.equals(i.get("eventId"))).findFirst().orElse(null);
    if (req == null || item == null) return "You don't meet this event's point requirement.";
    @SuppressWarnings("unchecked")
    var standing = (Map<String, Object>) item.get("standing");
    @SuppressWarnings("unchecked")
    var categories = (List<Map<String, Object>>) standing.get("categories");
    var missing = new ArrayList<String>();
    for (var c : categories) if (((Number) c.get("short")).intValue() > 0) missing.add(c.get("short") + " more " + c.get("category"));
    if (Boolean.TRUE.equals(standing.get("gdRequired")) && !Boolean.TRUE.equals(standing.get("gdComplete"))) missing.add("Gladiator Dash complete");
    return "Check-in for this event is limited to members who met its point requirement by " + item.get("deadline")
        + ". You needed " + String.join(", ", missing) + ". If this looks wrong, ask an officer.";
  }

  /** Officers: every active member against one event's requirement, closest to qualifying first. */
  public Map<String, Object> qualifying(UUID eventId) {
    var req = of(eventId);
    if (req == null) throw new ApiException(HttpStatus.NOT_FOUND, "NO_REQUIREMENT", "This event has no point requirement.");
    UUID semester = (UUID) event(eventId, false).get("semester_id");
    Instant cut = cutoff(((java.sql.Date) req.get("deadline")).toLocalDate());
    var credits = creditsBy(semester, cut, null);
    var gd = Boolean.TRUE.equals(req.get("gd_required")) ? gladiatorDash.completeByMember(semester) : Map.<UUID, Boolean>of();
    var members = new ArrayList<Map<String, Object>>();
    int count = 0;
    for (var m : db.queryForList("SELECT id, display_name, email FROM members WHERE active ORDER BY lower(display_name), id")) {
      UUID id = (UUID) m.get("id");
      var s = standing(req, credits.get(id), Boolean.TRUE.equals(gd.get(id)));
      if (Boolean.TRUE.equals(s.get("qualifies"))) count++;
      var row = new LinkedHashMap<String, Object>(m);
      row.putAll(s);
      @SuppressWarnings("unchecked")
      int totalShort = ((List<Map<String, Object>>) s.get("categories")).stream().mapToInt(c -> ((Number) c.get("short")).intValue()).sum();
      row.put("totalShort", totalShort);
      members.add(row);
    }
    members.sort((a, b) -> {
      int q = Boolean.compare(Boolean.TRUE.equals(b.get("qualifies")), Boolean.TRUE.equals(a.get("qualifies")));
      return q != 0 ? q : Integer.compare((int) a.get("totalShort"), (int) b.get("totalShort"));
    });
    var result = new LinkedHashMap<String, Object>(describeRequirement(req));
    result.put("qualifyingCount", count);
    result.put("memberCount", members.size());
    result.put("members", members);
    return result;
  }
}
