package org.orgpoints;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * The semester's events as one member sees them, with that member's status for each.
 * Never exposes check-in tokens, share links or passwords: seeing an event does not let anyone check in.
 *
 * <p>Statuses: ATTENDED, CREDIT_REMOVED (attendance revoked by an officer), OPEN (check-in window is open now),
 * UPCOMING, MISSED (a mandatory event that ended without attendance), NOT_ATTENDED (an optional event that ended),
 * CANCELLED (closed by an officer before check-in opened; never counts as missed).
 */
@Service
public class MemberEvents {
  private final JdbcTemplate db;
  private final Clock clock;

  public MemberEvents(JdbcTemplate db, Clock clock) {
    this.db = db;
    this.clock = clock;
  }

  public record Details(@NotNull Boolean mandatory, @Size(max = 120) String location) {}

  public Map<String, Object> list(UUID member, UUID semester) {
    Integer exists = db.queryForObject("SELECT count(*) FROM semesters WHERE id = ?", Integer.class, semester);
    if (exists == null || exists != 1) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Semester not found.");
    Instant now = clock.instant();
    var rows = db.queryForList("""
        SELECT e.id, e.title, e.category, e.points, e.opens_at, e.closes_at, e.closed, e.mandatory, e.location,
               a.awarded_points, a.revoked, a.recorded_at
        FROM events e
        LEFT JOIN attendance a ON a.event_id = e.id AND a.member_id = ?
        WHERE e.semester_id = ?
        ORDER BY e.opens_at, e.title""", member, semester);

    int mandatoryHeld = 0, mandatoryAttended = 0;
    for (var row : rows) {
      String status = status(row, now);
      row.put("status", status);
      row.remove("closed");
      boolean mandatory = Boolean.TRUE.equals(row.get("mandatory"));
      boolean ended = !status.equals("UPCOMING") && !status.equals("OPEN") && !status.equals("CANCELLED");
      if (mandatory && ended) {
        mandatoryHeld++;
        if (status.equals("ATTENDED")) mandatoryAttended++;
      }
    }
    var summary = new LinkedHashMap<String, Object>();
    summary.put("mandatoryHeld", mandatoryHeld);
    summary.put("mandatoryAttended", mandatoryAttended);
    var result = new LinkedHashMap<String, Object>();
    result.put("events", rows);
    result.put("summary", summary);
    return result;
  }

  static String status(Map<String, Object> row, Instant now) {
    Instant opens = ((java.sql.Timestamp) row.get("opens_at")).toInstant();
    Instant closes = ((java.sql.Timestamp) row.get("closes_at")).toInstant();
    boolean closed = Boolean.TRUE.equals(row.get("closed"));
    if (row.get("revoked") != null) return Boolean.TRUE.equals(row.get("revoked")) ? "CREDIT_REMOVED" : "ATTENDED";
    if (now.isBefore(opens)) return closed ? "CANCELLED" : "UPCOMING";
    if (!closed && now.isBefore(closes)) return "OPEN";
    return Boolean.TRUE.equals(row.get("mandatory")) ? "MISSED" : "NOT_ATTENDED";
  }

  /** Officer edit of the member-facing details. Points, category and times are unchanged. */
  public void updateDetails(UUID event, Details details) {
    String location = EventService.cleanLocation(details.location());
    if (db.update("UPDATE events SET mandatory = ?, location = ? WHERE id = ?", details.mandatory(), location, event) != 1) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    }
  }
}
