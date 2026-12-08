package org.orgpoints.points;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.MemberEvents;
import org.orgpoints.events.Semesters;
import org.orgpoints.platform.ApiException;

/**
 * Excused-absence requests for mandatory events.
 *
 * <p>Members request any time before a mandatory event until {@link #LATE_WINDOW} after it ends, unless they
 * already attended. The event's area decides (that chair, or President and VP; Gladiator Dash events, the gd
 * switch; events with no type, President and VP). A denial needs a note. An approved excuse turns a missed
 * mandatory event into EXCUSED; it never adds points, and real attendance always wins over an excuse.
 */
@Service
public class AbsenceService {
  public static final Duration LATE_WINDOW = Duration.ofDays(7);

  private final JdbcTemplate db;
  private final Clock clock;

  public AbsenceService(JdbcTemplate db, Clock clock) {
    this.db = db;
    this.clock = clock;
  }

  public record NewRequest(@NotNull UUID eventId, @NotBlank @Size(max = 1000) String reason) {}

  public record Decision(@NotNull Boolean approve, @Size(max = 500) String note) {}

  private static ApiException conflict(String message) {
    return new ApiException(HttpStatus.CONFLICT, "ABSENCE", message);
  }

  @Transactional
  public UUID submit(UUID member, NewRequest r) {
    var rows = db.queryForList("SELECT semester_id, mandatory, closed, closed_at, opens_at, closes_at FROM events WHERE id = ?", r.eventId());
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    var e = rows.getFirst();
    Semesters.requireOpen(db, (UUID) e.get("semester_id"));
    Instant now = clock.instant();
    Instant opens = ((java.sql.Timestamp) e.get("opens_at")).toInstant();
    Instant closes = ((java.sql.Timestamp) e.get("closes_at")).toInstant();
    if (!Boolean.TRUE.equals(e.get("mandatory"))) throw conflict("Only mandatory events need an excused absence.");
    boolean closedFlag = Boolean.TRUE.equals(e.get("closed"));
    if ((closedFlag && now.isBefore(opens)) || MemberEvents.cancelled(closedFlag, e.get("closed_at"), opens)) throw conflict("This event was cancelled.");
    if (now.isAfter(closes.plus(LATE_WINDOW))) {
      throw conflict("Requests close 7 days after the event. Talk to an officer directly.");
    }
    Integer attended = db.queryForObject(
        "SELECT count(*) FROM attendance WHERE member_id = ? AND event_id = ? AND NOT revoked", Integer.class, member, r.eventId());
    if (attended != null && attended > 0) throw conflict("You already have attendance for this event.");

    UUID id = UUID.randomUUID();
    try {
      db.update("INSERT INTO absence_requests (id, member_id, event_id, reason) VALUES (?, ?, ?, ?)",
          id, member, r.eventId(), r.reason().trim());
    } catch (DuplicateKeyException ex) {
      throw conflict("You already have a pending or approved request for this event.");
    }
    return id;
  }

  public void withdraw(UUID member, UUID request) {
    int n = db.update("UPDATE absence_requests SET status = 'WITHDRAWN' WHERE id = ? AND member_id = ? AND status = 'PENDING'",
        request, member);
    if (n != 1) throw conflict("Only your own pending requests can be withdrawn.");
  }

  @Transactional
  public void decide(UUID officer, UUID request, Decision d) {
    String note = d.note() == null || d.note().isBlank() ? null : d.note().trim();
    if (!d.approve() && note == null) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "ABSENCE", "Give the member a short reason for the denial.");
    }
    // Deciding turns Missed into Excused, so a closed semester's requests stay as they are.
    var semester = db.queryForList(
        "SELECT e.semester_id FROM absence_requests r JOIN events e ON e.id = r.event_id WHERE r.id = ?", UUID.class, request);
    if (!semester.isEmpty()) Semesters.requireOpen(db, semester.getFirst());
    int n = db.update("""
        UPDATE absence_requests SET status = ?, decided_by = ?, decided_at = now(), decision_note = ?
        WHERE id = ? AND status = 'PENDING'""",
        d.approve() ? "APPROVED" : "DENIED", officer, note, request);
    if (n != 1) throw conflict("That request was already decided or withdrawn.");
  }

  private static final String COLUMNS = """
      r.id, r.event_id, e.title, e.category, e.opens_at, e.closes_at, r.reason, r.status, r.submitted_at,
      r.decided_at, r.decision_note, d.display_name AS decided_by_name""";

  /** The member's own requests for the semester, newest first. */
  public List<Map<String, Object>> mine(UUID member, UUID semester) {
    return db.queryForList("""
        SELECT %s
        FROM absence_requests r JOIN events e ON e.id = r.event_id LEFT JOIN member_public_identity d ON d.id = r.decided_by
        WHERE r.member_id = ? AND e.semester_id = ?
        ORDER BY r.submitted_at DESC""".formatted(COLUMNS), member, semester);
  }

  /** Officer queue: pending first (oldest first), then the most recent decisions. */
  public List<Map<String, Object>> queue(UUID semester) {
    return db.queryForList("""
        SELECT %s, m.display_name AS member_name, m.email AS member_email,
               EXISTS (SELECT 1 FROM attendance a WHERE a.member_id = r.member_id AND a.event_id = r.event_id AND NOT a.revoked) AS attended
        FROM absence_requests r
        JOIN events e ON e.id = r.event_id
        JOIN members m ON m.id = r.member_id
        LEFT JOIN members d ON d.id = r.decided_by
        WHERE e.semester_id = ? AND r.status <> 'WITHDRAWN'
          AND (r.status = 'PENDING' OR r.decided_at > now() - interval '30 days')
        ORDER BY (r.status = 'PENDING') DESC, CASE WHEN r.status = 'PENDING' THEN r.submitted_at END ASC, r.decided_at DESC
        LIMIT 300""".formatted(COLUMNS), semester);
  }
}
