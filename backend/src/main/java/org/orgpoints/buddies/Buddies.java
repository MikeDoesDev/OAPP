package org.orgpoints.buddies;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.MemberEvents;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.PacePolicy;

/**
 * Accountability buddies (docs/plan-wave-5.md T27, docs/decisions.md D19). One member invites another; once the other
 * accepts, each sees the other's category points with pace, attendance rate this semester, and next events in the
 * categories they still need, and either can send one "check in" a day. Nothing else: never requests, absences,
 * photos or history. Either can end it at any time, and the other simply sees "no buddy".
 *
 * <p>Off until officers choose otherwise ({@link Settings#BUDDIES}); while off, every endpoint answers 404. Alumni never
 * take part (D6d): they can't be invited, and an existing pair disappears when one of them graduates.
 */
@Service
public class Buddies {
  private static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  /** The most results a name search returns. */
  static final int SEARCH_LIMIT = 20;
  /** The most next events a buddy's view carries (the card shows a few). */
  static final int NEXT_EVENTS = 10;
  private static final List<String> AHEAD = List.of("OPEN", "UPCOMING");
  /** Event fields a buddy may see: what the event is and when, never the buddy's own record for it. */
  private static final List<String> EVENT_FIELDS = List.of(
      "id", "title", "category", "points", "opens_at", "closes_at", "starts_at", "ends_at", "mandatory", "all_day", "status");

  private final JdbcTemplate db;
  private final Clock clock;
  private final AttendanceService attendance;
  private final MemberEvents events;

  public Buddies(JdbcTemplate db, Clock clock, AttendanceService attendance, MemberEvents events) {
    this.db = db;
    this.clock = clock;
    this.attendance = attendance;
    this.events = events;
  }

  /**
   * Whether this member can use buddies right now: the setting allows their role, they are on the active roster, and
   * they are not an alumnus. Static so that /api/me and the notification feed can ask without depending on this service.
   */
  public static boolean available(JdbcTemplate db, UUID member) {
    String mode = Settings.read(db, Settings.BUDDIES);
    if (mode.equals("OFF")) return false;
    var rows = db.queryForList("SELECT role, active, alumni_since FROM members WHERE id = ?", member);
    if (rows.isEmpty()) return false;
    var row = rows.getFirst();
    if (!Boolean.TRUE.equals(row.get("active")) || row.get("alumni_since") != null) return false;
    return mode.equals("EVERYONE") || "officer".equals(row.get("role"));
  }

  private void requireAvailable(UUID member) {
    if (!available(db, member)) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Accountability buddies aren't switched on.");
    }
  }

  private void requireSemester(UUID semester) {
    Integer found = db.queryForObject("SELECT count(*) FROM semesters WHERE id = ?", Integer.class, semester);
    if (found == null || found != 1) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Semester not found.");
  }

  private static ApiException conflict(String message) {
    return new ApiException(HttpStatus.CONFLICT, "BUDDY_CONFLICT", message);
  }

  private static ApiException notYours() {
    return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only the two members of a buddy pair can do that.");
  }

  /** A pair, after checking the caller is one of its two members (403 for anyone else). */
  private record Pair(UUID id, UUID semester, UUID a, UUID b, String status) {
    UUID other(UUID member) { return member.equals(a) ? b : a; }
  }

  private Pair pair(UUID member, UUID pairId, boolean lock) {
    var rows = db.queryForList("SELECT id, semester_id, member_a, member_b, status FROM buddy_pairs WHERE id = ?"
        + (lock ? " FOR UPDATE" : ""), pairId);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Buddy pair not found.");
    var r = rows.getFirst();
    var pair = new Pair((UUID) r.get("id"), (UUID) r.get("semester_id"), (UUID) r.get("member_a"), (UUID) r.get("member_b"),
        (String) r.get("status"));
    if (!member.equals(pair.a()) && !member.equals(pair.b())) throw notYours();
    return pair;
  }

  /** Locks both members in a fixed order, so two invitations or acceptances at once can't pair anyone twice. */
  private void lockMembers(UUID one, UUID two) {
    db.queryForList("SELECT id FROM members WHERE id IN (?, ?) ORDER BY id FOR UPDATE", one, two);
  }

  private boolean hasBuddy(UUID member, UUID semester) {
    Integer n = db.queryForObject("""
        SELECT count(*) FROM buddy_pairs WHERE semester_id = ? AND status = 'ACTIVE' AND (member_a = ? OR member_b = ?)""",
        Integer.class, semester, member, member);
    return n != null && n > 0;
  }

  /** Name and photo only, in the same shape as the member directory. */
  private Map<String, Object> person(UUID member) {
    return db.queryForMap("SELECT id, display_name, has_photo, photo_revision FROM member_public_identity WHERE id = ?", member);
  }

  private LocalDate today() {
    return LocalDate.now(clock.withZone(CENTRAL));
  }

  /**
   * The caller's buddy situation this semester: their buddy, the invitation they sent, and invitations waiting for
   * them. A pair whose other member can no longer take part (graduated, left the roster) is left out.
   */
  public Map<String, Object> state(UUID member, UUID semester) {
    requireAvailable(member);
    requireSemester(semester);
    var out = new LinkedHashMap<String, Object>();
    out.put("alertPercent", Integer.parseInt(Settings.read(db, Settings.BUDDY_ALERT_PERCENT)));
    out.put("buddy", null);
    out.put("invited", null);
    var invitations = new ArrayList<Map<String, Object>>();
    for (var r : db.queryForList("""
        SELECT id, member_a, member_b, status, created_at, accepted_at FROM buddy_pairs
        WHERE semester_id = ? AND status <> 'ENDED' AND (member_a = ? OR member_b = ?) ORDER BY created_at""",
        semester, member, member)) {
      UUID other = member.equals(r.get("member_a")) ? (UUID) r.get("member_b") : (UUID) r.get("member_a");
      if (!available(db, other)) continue;
      var entry = new LinkedHashMap<String, Object>();
      entry.put("pairId", r.get("id"));
      entry.put("member", person(other));
      if ("ACTIVE".equals(r.get("status"))) {
        entry.put("since", r.get("accepted_at"));
        entry.put("checkedInToday", db.queryForObject(
            "SELECT count(*) FROM buddy_checkins WHERE pair_id = ? AND sent_on = ?", Integer.class, r.get("id"), today()) > 0);
        out.put("buddy", entry);
      } else if (member.equals(r.get("member_a"))) {
        out.put("invited", entry);
      } else {
        entry.put("at", r.get("created_at"));
        invitations.add(entry);
      }
    }
    out.put("invitations", invitations);
    return out;
  }

  /** Active members who could be invited, by name. Never alumni, never the caller; officers only in the officers' trial. */
  public List<Map<String, Object>> search(UUID member, String query) {
    requireAvailable(member);
    String q = query == null ? "" : query.trim();
    if (q.length() < 2) return List.of();
    String pattern = "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    boolean officersOnly = Settings.read(db, Settings.BUDDIES).equals("OFFICERS");
    return db.queryForList("""
        SELECT i.id, i.display_name, i.has_photo, i.photo_revision
        FROM members m JOIN member_public_identity i ON i.id = m.id
        WHERE m.active AND m.alumni_since IS NULL AND m.id <> ? AND (NOT ? OR m.role = 'officer')
          AND i.display_name ILIKE ?
        ORDER BY lower(i.display_name) LIMIT ?""", member, officersOnly, pattern, SEARCH_LIMIT);
  }

  /** Invites one active member. One invitation waiting at a time, and nobody who already has a buddy. */
  @Transactional
  public Map<String, Object> invite(UUID member, UUID semester, UUID invitee) {
    requireAvailable(member);
    requireSemester(semester);
    if (member.equals(invitee)) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "BUDDY_SELF", "Choose another member to be your buddy.");
    }
    if (!available(db, invitee)) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "BUDDY_UNAVAILABLE", "That member can't be invited.");
    }
    lockMembers(member, invitee);
    if (hasBuddy(member, semester)) throw conflict("You already have a buddy this semester.");
    if (hasBuddy(invitee, semester)) throw conflict("They already have a buddy this semester.");
    var waiting = db.queryForList("""
        SELECT member_a FROM buddy_pairs WHERE semester_id = ? AND status = 'PENDING'
          AND (member_a = ? OR (member_a = ? AND member_b = ?))""", UUID.class, semester, member, invitee, member);
    if (waiting.contains(invitee)) throw conflict("They've already invited you. Accept their invitation instead.");
    if (!waiting.isEmpty()) throw conflict("You already have an invitation waiting. Withdraw it to invite someone else.");
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO buddy_pairs (id, semester_id, member_a, member_b, status, invited_by) VALUES (?, ?, ?, ?, 'PENDING', ?)",
        id, semester, member, invitee, member);
    return Map.of("pairId", id);
  }

  /** The invited member accepts. Any other invitation either of them has waiting this semester quietly ends. */
  @Transactional
  public void accept(UUID member, UUID pairId) {
    requireAvailable(member);
    var pair = pair(member, pairId, true);
    if (!member.equals(pair.b())) throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Only the invited member can accept.");
    if (!pair.status().equals("PENDING")) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "This invitation isn't open any more.");
    if (!available(db, pair.a())) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "This invitation isn't open any more.");
    lockMembers(pair.a(), pair.b());
    if (hasBuddy(pair.a(), pair.semester()) || hasBuddy(pair.b(), pair.semester())) {
      throw conflict("One of you already has a buddy this semester.");
    }
    db.update("UPDATE buddy_pairs SET status = 'ACTIVE', accepted_at = now() WHERE id = ?", pair.id());
    db.update("""
        UPDATE buddy_pairs SET status = 'ENDED', ended_at = now()
        WHERE semester_id = ? AND status = 'PENDING' AND id <> ? AND (member_a IN (?, ?) OR member_b IN (?, ?))""",
        pair.semester(), pair.id(), pair.a(), pair.b(), pair.a(), pair.b());
  }

  /**
   * Ends a pair, declines an invitation or withdraws one: either member, at any time. Quiet: the other member sees
   * "no buddy", never who ended it.
   */
  @Transactional
  public void end(UUID member, UUID pairId) {
    requireAvailable(member);
    var pair = pair(member, pairId, true);
    if (pair.status().equals("ENDED")) return;
    db.update("UPDATE buddy_pairs SET status = 'ENDED', ended_at = now() WHERE id = ?", pair.id());
  }

  private Pair active(UUID member, UUID pairId, boolean lock) {
    requireAvailable(member);
    var pair = pair(member, pairId, lock);
    if (!pair.status().equals("ACTIVE") || !available(db, pair.other(member))) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "You don't have this buddy any more.");
    }
    return pair;
  }

  /**
   * What a buddy sees of the other, and nothing more: category points against the requirement with pace, attendance
   * rate this semester, and the next events in the categories they still need. Never pending requests (the progress
   * answer's "pending" is left out), absences, photos or their record for any event.
   */
  public Map<String, Object> view(UUID member, UUID pairId) {
    var pair = active(member, pairId, false);
    UUID buddy = pair.other(member);
    @SuppressWarnings("unchecked")
    var categories = (Map<String, PacePolicy.Standing>) attendance.progress(buddy, pair.semester()).get("categories");
    var list = events.list(buddy, pair.semester());
    @SuppressWarnings("unchecked")
    var summary = (Map<String, Object>) list.get("summary");
    @SuppressWarnings("unchecked")
    var rows = (List<Map<String, Object>>) list.get("events");
    var out = new LinkedHashMap<String, Object>();
    out.put("member", person(buddy));
    out.put("categories", categories);
    out.put("attendancePercent", summary.get("semesterPercent"));
    out.put("alertPercent", Integer.parseInt(Settings.read(db, Settings.BUDDY_ALERT_PERCENT)));
    out.put("nextEvents", nextEvents(rows, categories));
    return out;
  }

  /** Events still ahead that earn points in a category the buddy hasn't finished, soonest first, event fields only. */
  static List<Map<String, Object>> nextEvents(List<Map<String, Object>> rows, Map<String, PacePolicy.Standing> categories) {
    return rows.stream()
        .filter(r -> AHEAD.contains((String) r.get("status")) && !"CALENDAR".equals(r.get("kind")))
        .filter(r -> ((Number) r.get("points")).intValue() > 0)
        .filter(r -> {
          var standing = categories.get((String) r.get("category"));
          return standing != null && standing.remaining() > 0;
        })
        .sorted(Comparator.comparing((Map<String, Object> r) -> !"OPEN".equals(r.get("status")))
            .thenComparing(r -> (Timestamp) r.get("starts_at")))
        .limit(NEXT_EVENTS)
        .map(r -> {
          var event = new LinkedHashMap<String, Object>();
          EVENT_FIELDS.forEach(field -> event.put(field, r.get(field)));
          return (Map<String, Object>) event;
        })
        .toList();
  }

  /**
   * Sends the buddy an in-app notification: "<name> is checking in. Next Service event: Food bank, Thursday." At most
   * one a day (Central Time) per pair, whichever of the two sends it.
   */
  @Transactional
  public Map<String, Object> checkIn(UUID member, UUID pairId) {
    var pair = active(member, pairId, true);
    UUID buddy = pair.other(member);
    String name = (String) person(member).get("display_name");
    @SuppressWarnings("unchecked")
    var events = (List<Map<String, Object>>) view(member, pairId).get("nextEvents");
    String message = name + " is checking in.";
    if (!events.isEmpty()) {
      var e = events.getFirst();
      message += " Next " + e.get("category") + " event: " + e.get("title") + ", " + when((Timestamp) e.get("starts_at")) + ".";
    }
    if (message.length() > 300) message = message.substring(0, 299) + "…";
    int sent = db.update("""
        INSERT INTO buddy_checkins (id, pair_id, from_member, to_member, message, sent_on) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (pair_id, sent_on) DO NOTHING""", UUID.randomUUID(), pair.id(), member, buddy, message, today());
    if (sent == 0) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "BUDDY_CHECKIN_LIMIT",
          "You two have already checked in today. You can check in again tomorrow.");
    }
    return Map.of("message", message);
  }

  /** "today", "tomorrow", "Thursday" within the week, otherwise "Thursday, Dec 17" (Central Time). */
  String when(Timestamp start) {
    LocalDate day = start.toInstant().atZone(CENTRAL).toLocalDate();
    long days = ChronoUnit.DAYS.between(today(), day);
    if (days <= 0) return "today";
    if (days == 1) return "tomorrow";
    String weekday = day.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.US);
    return days < 7 ? weekday : weekday + ", " + day.format(DateTimeFormatter.ofPattern("MMM d", Locale.US));
  }
}
