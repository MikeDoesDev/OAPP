package org.orgpoints.points;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Gladiator Dash requests (spec decisions 8–12). A member asks for credit for one call, the Sponsorship Blitz, or one
 * qualifying activity (a missed check-in at a Gladiator Dash event, or one not on the calendar). GD reviewers decide:
 * officers with the gd switch and holders of the GD Marketing or GD Logistics role (checked by the controller).
 *
 * <p>Approval goes through the normal records: calls +1 or Blitz done in gd_status, or a check-in at the event via
 * OfficerService.addAttendance (audited there, 0 points). Off-calendar activities count from the approved request.
 */
@Service
public class GdRequests {
  static final int MAX_PENDING = 10;
  private static final ZoneId CENTRAL = ZoneId.of("America/Chicago");

  private final JdbcTemplate db;
  private final Clock clock;
  private final AttendanceService attendance;
  private final OfficerService officers;
  private final AuditLog audit;

  public GdRequests(JdbcTemplate db, Clock clock, AttendanceService attendance, OfficerService officers, AuditLog audit) {
    this.db = db;
    this.clock = clock;
    this.attendance = attendance;
    this.officers = officers;
    this.audit = audit;
  }

  public record NewRequest(
      @NotNull UUID semesterId,
      @NotBlank @Pattern(regexp = "CALL|BLITZ|ACTIVITY") String kind,
      LocalDate happenedOn,
      @Size(max = 120) String contactName,
      @Size(max = 120) String company,
      UUID eventId,
      @Size(max = 120) String otherName,
      @Size(max = 2000) String details) {}

  public record Decision(@NotNull Boolean approve, @Size(max = 500) String note) {}

  private static ApiException bad(String message) { return new ApiException(HttpStatus.BAD_REQUEST, "GD_REQUEST", message); }
  private static ApiException conflict(String message) { return new ApiException(HttpStatus.CONFLICT, "GD_REQUEST", message); }
  private static String clean(String s) { return s == null || s.isBlank() ? null : s.trim(); }

  @Transactional
  public UUID submit(UUID member, NewRequest r) {
    var dates = attendance.semesterDates(r.semesterId()); // 404 if the semester does not exist
    Semesters.requireOpen(db, r.semesterId());
    Integer pending = db.queryForObject("SELECT count(*) FROM gd_requests WHERE member_id = ? AND status = 'PENDING'", Integer.class, member);
    if (pending != null && pending >= MAX_PENDING) throw conflict("You have " + MAX_PENDING + " Gladiator Dash requests waiting. Wait for a reviewer.");
    String contact = clean(r.contactName()), company = clean(r.company()), other = clean(r.otherName()), details = clean(r.details());
    LocalDate on = r.happenedOn();
    UUID event = r.eventId();

    switch (r.kind()) {
      case "CALL" -> {
        if (contact == null) throw bad("Say who you called.");
        if (details == null || details.length() < 20) throw bad("Tell us how the call went (at least 20 characters).");
        if (details.length() > 1000) throw bad("Keep it to 1000 characters.");
        event = null;
        other = null;
      }
      case "BLITZ" -> {
        if (Boolean.TRUE.equals(blitzDone(member, r.semesterId()))) throw conflict("Your Sponsorship Blitz is already recorded.");
        Integer waiting = db.queryForObject(
            "SELECT count(*) FROM gd_requests WHERE member_id = ? AND semester_id = ? AND kind = 'BLITZ' AND status = 'PENDING'",
            Integer.class, member, r.semesterId());
        if (waiting != null && waiting > 0) throw conflict("You already have a Blitz request waiting.");
        if (event == null && other == null) throw bad("Choose your Blitz run, or describe the run or companies.");
        if (event != null) requireEvent(event, r.semesterId(), "Sponsorship Blitz");
        if (details == null || details.length() < 150) throw bad("Notes on the run need at least 150 characters.");
        contact = null;
        company = null;
      }
      default -> { // ACTIVITY
        if ((event == null) == (other == null)) throw bad("Choose a Gladiator Dash event, or choose Not on the calendar and name it.");
        if (event != null) {
          var e = requireEvent(event, r.semesterId(), "Gladiator Dash");
          Instant opens = ((java.sql.Timestamp) e.get("opens_at")).toInstant();
          if (clock.instant().isBefore(opens)) throw conflict("That event hasn't started yet.");
          var existing = db.queryForList("SELECT revoked FROM attendance WHERE member_id = ? AND event_id = ?", member, event);
          if (!existing.isEmpty()) {
            throw conflict(Boolean.TRUE.equals(existing.getFirst().get("revoked"))
                ? "A reviewer removed your check-in for this event. Talk to them instead."
                : "You already checked in at this event; it counts.");
          }
          on = LocalDate.ofInstant(opens, CENTRAL);
        }
        contact = null;
        company = null;
      }
    }
    if (on == null) throw bad("Give the date.");
    if (on.isAfter(attendance.today())) throw bad("The date can't be in the future.");
    if (dates.startsOn() != null && dates.endsOn() != null && (on.isBefore(dates.startsOn()) || on.isAfter(dates.endsOn()))) {
      throw bad("The date must fall within the semester.");
    }

    UUID id = UUID.randomUUID();
    try {
      db.update("""
          INSERT INTO gd_requests (id, member_id, semester_id, kind, happened_on, contact_name, company, event_id, other_name, details)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
          id, member, r.semesterId(), r.kind(), on, contact, company, event, other, details);
    } catch (DuplicateKeyException ex) {
      throw conflict("You already have a request waiting for this event.");
    }
    return id;
  }

  private Boolean blitzDone(UUID member, UUID semester) {
    var rows = db.queryForList("SELECT blitz FROM gd_status WHERE member_id = ? AND semester_id = ?", Boolean.class, member, semester);
    return !rows.isEmpty() && Boolean.TRUE.equals(rows.getFirst());
  }

  /** The event must be in this semester, have this type, and not be cancelled. */
  private Map<String, Object> requireEvent(UUID event, UUID semester, String type) {
    var rows = db.queryForList("SELECT semester_id, category, opens_at, closed, closed_at FROM events WHERE id = ?", event);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    var e = rows.getFirst();
    if (!semester.equals(e.get("semester_id"))) throw bad("That event is in a different semester.");
    if (!type.equals(e.get("category"))) throw bad("Choose a " + type + " event.");
    Instant opens = ((java.sql.Timestamp) e.get("opens_at")).toInstant();
    if (MemberEvents.cancelled(Boolean.TRUE.equals(e.get("closed")), e.get("closed_at"), opens)) throw conflict("That event was cancelled.");
    return e;
  }

  public void withdraw(UUID member, UUID request) {
    int n = db.update("UPDATE gd_requests SET status = 'WITHDRAWN' WHERE id = ? AND member_id = ? AND status = 'PENDING'", request, member);
    if (n != 1) throw conflict("Only your own waiting requests can be withdrawn.");
  }

  @Transactional
  public void decide(MemberAccess.Member reviewer, UUID request, Decision d) {
    String note = clean(d.note());
    if (!d.approve() && note == null) throw bad("Give the member a short reason for the denial.");
    var rows = db.queryForList("SELECT * FROM gd_requests WHERE id = ? FOR UPDATE", request);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Request not found.");
    var r = rows.getFirst();
    if (!"PENDING".equals(r.get("status"))) throw conflict("That request was already decided or withdrawn.");
    UUID member = (UUID) r.get("member_id"), semester = (UUID) r.get("semester_id"), event = (UUID) r.get("event_id");
    Semesters.requireOpen(db, semester);
    String kind = (String) r.get("kind");

    if (d.approve()) {
      switch (kind) {
        case "CALL" -> db.update("""
            INSERT INTO gd_status (member_id, semester_id, calls, blitz, updated_by) VALUES (?, ?, 1, FALSE, ?)
            ON CONFLICT (member_id, semester_id)
            DO UPDATE SET calls = gd_status.calls + 1, updated_by = EXCLUDED.updated_by, updated_at = now()""",
            member, semester, reviewer.id());
        case "BLITZ" -> db.update("""
            INSERT INTO gd_status (member_id, semester_id, calls, blitz, updated_by) VALUES (?, ?, 0, TRUE, ?)
            ON CONFLICT (member_id, semester_id)
            DO UPDATE SET blitz = TRUE, updated_by = EXCLUDED.updated_by, updated_at = now()""",
            member, semester, reviewer.id());
        default -> {
          // A missed check-in: record it like an officer correction. If they checked in since, it already counts.
          if (event != null && db.queryForList("SELECT id FROM attendance WHERE member_id = ? AND event_id = ?", member, event).isEmpty()) {
            officers.addAttendance(reviewer, event, new OfficerService.Correction(request, member, semester, "Gladiator Dash request approved"));
          }
        }
      }
    }
    db.update("UPDATE gd_requests SET status = ?, decided_by = ?, decided_at = now(), decision_note = ? WHERE id = ?",
        d.approve() ? "APPROVED" : "DENIED", reviewer.id(), note, request);
    audit.record(reviewer.id(), d.approve() ? "GD_REQUEST_APPROVED" : "GD_REQUEST_DENIED", member, semester,
        "Gladiator Dash " + describe(r) + (d.approve() ? " approved." : " denied: " + note));
  }

  private String describe(Map<String, Object> r) {
    return switch ((String) r.get("kind")) {
      case "CALL" -> "call with " + r.get("contact_name");
      case "BLITZ" -> "Sponsorship Blitz";
      default -> "activity" + (r.get("other_name") != null ? " (" + r.get("other_name") + ")" : "");
    };
  }

  private static final String COLUMNS = """
      r.id, r.kind, r.happened_on, r.contact_name, r.company, r.event_id, e.title AS event_title, r.other_name, r.details,
      r.status, r.submitted_at, r.decided_at, r.decision_note, d.display_name AS decided_by_name""";

  /** The member's own requests for the semester, newest first (withdrawn ones included). */
  public List<Map<String, Object>> mine(UUID member, UUID semester) {
    return db.queryForList("""
        SELECT %s FROM gd_requests r
        LEFT JOIN events e ON e.id = r.event_id LEFT JOIN member_public_identity d ON d.id = r.decided_by
        WHERE r.member_id = ? AND r.semester_id = ?
        ORDER BY r.submitted_at DESC""".formatted(COLUMNS), member, semester);
  }

  /** Reviewer queue: waiting first (oldest first), then decisions from the last 30 days. Names only, no contact details. */
  public List<Map<String, Object>> queue(UUID semester) {
    return db.queryForList("""
        SELECT %s, m.display_name AS member_name
        FROM gd_requests r
        JOIN member_public_identity m ON m.id = r.member_id
        LEFT JOIN events e ON e.id = r.event_id LEFT JOIN member_public_identity d ON d.id = r.decided_by
        WHERE r.semester_id = ? AND r.status <> 'WITHDRAWN'
          AND (r.status = 'PENDING' OR r.decided_at > now() - interval '30 days')
        ORDER BY (r.status = 'PENDING') DESC, CASE WHEN r.status = 'PENDING' THEN r.submitted_at END ASC, r.decided_at DESC
        LIMIT 300""".formatted(COLUMNS), semester);
  }
}
