package org.orgpoints.points;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.MemberEvents;
import org.orgpoints.events.Semesters;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.OfficerService;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

/**
 * Member point requests, reviewed by officers. QR check-in stays the normal way to earn credit; this covers
 * what it can't: a forgotten check-in (EVENT) or other activity such as off-site service (OTHER).
 *
 * <p>Approval goes through the existing officer correction paths (OfficerService.addAttendance / adjust) with the
 * request id as the idempotency key, so credit is audited like any officer correction and cannot be applied twice.
 */
@Service
public class PointRequestService {
  static final Duration EVENT_WINDOW = Duration.ofDays(14);
  public static final int MAX_PENDING = 10;

  private final JdbcTemplate db;
  private final Clock clock;
  private final OfficerService officers;
  private final AttendanceService attendance;
  private final PhotoProcessor photos;

  public PointRequestService(JdbcTemplate db, Clock clock, OfficerService officers, AttendanceService attendance, PhotoProcessor photos) {
    this.db = db;
    this.clock = clock;
    this.officers = officers;
    this.attendance = attendance;
    this.photos = photos;
  }

  public record NewRequest(
      @NotNull UUID semesterId,
      @NotBlank @Pattern(regexp = "EVENT|OTHER") String kind,
      UUID eventId,
      @Pattern(regexp = "Service|Brotherhood|Leadership") String category,
      @Min(1) @Max(10) Integer points,
      LocalDate activityDate,
      @NotBlank @Size(max = 1000) String description,
      UUID witnessId) {}

  public record Decision(@NotNull Boolean approve, @Min(1) @Max(10) Integer points, @Size(max = 500) String note) {}

  private static ApiException conflict(String message) {
    return new ApiException(HttpStatus.CONFLICT, "POINT_REQUEST", message);
  }

  private static ApiException bad(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "POINT_REQUEST", message);
  }

  @Transactional
  public UUID submit(UUID member, NewRequest r) {
    var dates = attendance.semesterDates(r.semesterId()); // 404 if the semester does not exist
    Semesters.requireOpen(db, r.semesterId());
    Integer pending = db.queryForObject(
        "SELECT count(*) FROM point_requests WHERE member_id = ? AND status = 'PENDING'", Integer.class, member);
    if (pending != null && pending >= MAX_PENDING) throw conflict("You have " + MAX_PENDING + " pending requests. Wait for an officer to review them.");
    if (r.witnessId() != null) {
      Integer ok = db.queryForObject("SELECT count(*) FROM members WHERE id = ? AND role = 'officer' AND active", Integer.class, r.witnessId());
      if (ok == null || ok != 1) throw bad("Choose an officer from the list, or leave it blank.");
    }
    String description = r.description().trim();
    UUID id = UUID.randomUUID();

    if (r.kind().equals("EVENT")) {
      if (r.eventId() == null) throw bad("Choose the event you attended.");
      var rows = db.queryForList("SELECT semester_id, opens_at, closes_at, closed, closed_at, kind, category FROM events WHERE id = ?", r.eventId());
      if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
      var e = rows.getFirst();
      if (!r.semesterId().equals(e.get("semester_id"))) throw bad("That event is in a different semester.");
      if ("CALENDAR".equals(e.get("kind"))) throw conflict("That event is on the calendar only and has no points.");
      if ("Gladiator Dash".equals(e.get("category")) || "Sponsorship Blitz".equals(e.get("category"))) {
        throw conflict("Gladiator Dash and Blitz events don't earn points. Ask for credit on the Gladiator Dash card in Progress.");
      }
      Instant now = clock.instant();
      Instant opens = ((java.sql.Timestamp) e.get("opens_at")).toInstant();
      Instant closes = ((java.sql.Timestamp) e.get("closes_at")).toInstant();
      if (MemberEvents.cancelled(Boolean.TRUE.equals(e.get("closed")), e.get("closed_at"), opens)) throw conflict("This event was cancelled.");
      if (now.isBefore(opens)) throw conflict(Boolean.TRUE.equals(e.get("closed")) ? "This event was cancelled." : "This event hasn't started yet.");
      if (now.isAfter(closes.plus(EVENT_WINDOW))) throw conflict("Requests for an event close 14 days after it ends. Talk to an officer directly.");
      var existing = db.queryForList("SELECT revoked FROM attendance WHERE member_id = ? AND event_id = ?", member, r.eventId());
      if (!existing.isEmpty()) {
        throw conflict(Boolean.TRUE.equals(existing.getFirst().get("revoked"))
            ? "An officer removed your credit for this event. Talk to an officer instead."
            : "You already have credit for this event.");
      }
      try {
        db.update("""
            INSERT INTO point_requests (id, member_id, semester_id, kind, event_id, description, witness_id)
            VALUES (?, ?, ?, 'EVENT', ?, ?, ?)""", id, member, r.semesterId(), r.eventId(), description, r.witnessId());
      } catch (DuplicateKeyException ex) {
        throw conflict("You already have a pending request for this event.");
      }
      return id;
    }

    if (r.category() == null || r.points() == null || r.activityDate() == null) {
      throw bad("Choose a category, points and the date of the activity.");
    }
    if (r.activityDate().isAfter(attendance.today())) throw bad("The activity date can't be in the future.");
    if (dates.startsOn() != null && dates.endsOn() != null
        && (r.activityDate().isBefore(dates.startsOn()) || r.activityDate().isAfter(dates.endsOn()))) {
      throw bad("The activity date must fall within the semester.");
    }
    db.update("""
        INSERT INTO point_requests (id, member_id, semester_id, kind, category, points, activity_date, description, witness_id)
        VALUES (?, ?, ?, 'OTHER', ?, ?, ?, ?, ?)""",
        id, member, r.semesterId(), r.category(), r.points(), r.activityDate(), description, r.witnessId());
    return id;
  }

  /** One optional proof photo per request, added by its owner while it is pending. */
  @Transactional
  public void attachPhoto(UUID member, UUID request, byte[] upload) {
    var rows = db.queryForList("SELECT member_id, status FROM point_requests WHERE id = ? FOR UPDATE", request);
    if (rows.isEmpty() || !member.equals(rows.getFirst().get("member_id"))) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You can only add proof to your own requests.");
    }
    if (!"PENDING".equals(rows.getFirst().get("status"))) throw conflict("This request was already reviewed.");
    Integer has = db.queryForObject("SELECT count(*) FROM point_request_photos WHERE request_id = ?", Integer.class, request);
    if (has != null && has > 0) throw conflict("This request already has a photo.");
    db.update("INSERT INTO point_request_photos (request_id, image) VALUES (?, ?)", request, photos.normalize(upload));
  }

  /** Proof photos are visible to the requesting member and to officers, never to other members. */
  public byte[] photo(MemberAccess.Member viewer, UUID request) {
    var rows = db.queryForList("""
        SELECT p.image, r.member_id FROM point_request_photos p JOIN point_requests r ON r.id = p.request_id
        WHERE p.request_id = ?""", request);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No photo for this request.");
    boolean allowed = viewer.role().equals("officer") || viewer.id().equals(rows.getFirst().get("member_id"));
    if (!allowed) throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Proof photos are visible to officers and the requester only.");
    return (byte[]) rows.getFirst().get("image");
  }

  public void withdraw(UUID member, UUID request) {
    int n = db.update("UPDATE point_requests SET status = 'WITHDRAWN' WHERE id = ? AND member_id = ? AND status = 'PENDING'", request, member);
    if (n != 1) throw conflict("Only your own pending requests can be withdrawn.");
  }

  @Transactional
  public void decide(MemberAccess.Member officer, UUID request, Decision d) {
    var rows = db.queryForList("SELECT * FROM point_requests WHERE id = ? FOR UPDATE", request);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Request not found.");
    var r = rows.getFirst();
    if (!"PENDING".equals(r.get("status"))) throw conflict("That request was already reviewed or withdrawn.");
    // Officer setting: when members name an officer who can confirm, only that officer may decide.
    UUID named = (UUID) r.get("witness_id");
    if (named != null && !named.equals(officer.id()) && Settings.read(db, Settings.REQUEST_REVIEWER).equals("NAMED_OFFICER")) {
      String name = db.queryForObject("SELECT display_name FROM members WHERE id = ?", String.class, named);
      throw new ApiException(HttpStatus.FORBIDDEN, "NOT_THE_NAMED_OFFICER", "The member asked " + name + " to confirm this request, so only they can decide it.");
    }
    String note = d.note() == null || d.note().isBlank() ? null : d.note().trim();

    if (!d.approve()) {
      if (note == null) throw bad("Give the member a short reason for the denial.");
      db.update("UPDATE point_requests SET status = 'DENIED', decided_by = ?, decided_at = now(), decision_note = ? WHERE id = ?",
          officer.id(), note, request);
      return;
    }

    UUID member = (UUID) r.get("member_id");
    UUID semester = (UUID) r.get("semester_id");
    String reason = "Point request: " + truncate((String) r.get("description"), 460);
    int awarded;
    if ("EVENT".equals(r.get("kind"))) {
      UUID event = (UUID) r.get("event_id");
      officers.addAttendance(officer, event, new OfficerService.Correction(request, member, semester, reason));
      awarded = db.queryForObject("SELECT points FROM events WHERE id = ?", Integer.class, event);
    } else {
      awarded = d.points() != null ? d.points() : ((Number) r.get("points")).intValue();
      officers.adjust(officer, new OfficerService.Adjustment(request, member, semester, (String) r.get("category"), awarded, reason));
    }
    db.update("""
        UPDATE point_requests SET status = 'APPROVED', decided_by = ?, decided_at = now(), decision_note = ?, approved_points = ?
        WHERE id = ?""", officer.id(), note, awarded, request);
  }

  private static String truncate(String s, int max) {
    return s.length() <= max ? s : s.substring(0, max - 1) + "…";
  }

  private static final String COLUMNS = """
      r.id, r.kind, r.event_id, e.title AS event_title, e.opens_at AS event_opens_at,
      COALESCE(r.category, e.category) AS category, COALESCE(r.points, e.points) AS points,
      r.activity_date, r.description, r.status, r.submitted_at, r.decided_at, r.decision_note, r.approved_points,
      w.display_name AS witness_name, d.display_name AS decided_by_name,
      EXISTS (SELECT 1 FROM point_request_photos p WHERE p.request_id = r.id) AS has_photo""";

  private static final String FROM = """
      FROM point_requests r
      LEFT JOIN events e ON e.id = r.event_id
      LEFT JOIN member_public_identity w ON w.id = r.witness_id
      LEFT JOIN member_public_identity d ON d.id = r.decided_by""";

  public List<Map<String, Object>> mine(UUID member, UUID semester) {
    return db.queryForList("SELECT %s %s WHERE r.member_id = ? AND r.semester_id = ? ORDER BY r.submitted_at DESC"
        .formatted(COLUMNS, FROM), member, semester);
  }

  /** Officer queue: pending oldest first, then decisions from the last 30 days. */
  public List<Map<String, Object>> queue(UUID semester) {
    return db.queryForList("""
        SELECT %s, m.display_name AS member_name, m.email AS member_email
        %s JOIN members m ON m.id = r.member_id
        WHERE r.semester_id = ? AND r.status <> 'WITHDRAWN'
          AND (r.status = 'PENDING' OR r.decided_at > now() - interval '30 days')
        ORDER BY (r.status = 'PENDING') DESC, CASE WHEN r.status = 'PENDING' THEN r.submitted_at END ASC, r.decided_at DESC
        LIMIT 300""".formatted(COLUMNS, FROM), semester);
  }

  /** Active officers a member can name as able to confirm the activity. */
  public List<Map<String, Object>> officerNames() {
    return db.queryForList("SELECT id, display_name FROM member_public_identity WHERE role = 'officer' AND active ORDER BY display_name, id");
  }
}
