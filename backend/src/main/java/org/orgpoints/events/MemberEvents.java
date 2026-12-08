package org.orgpoints.events;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.points.AbsenceService;
import org.orgpoints.points.AttendanceStats;

/**
 * The semester's events as one member sees them, with that member's status for each.
 * Never exposes check-in tokens, share links or passwords: seeing an event does not let anyone check in.
 *
 * <p>Statuses: EXCUSED (mandatory, ended, approved absence), ATTENDED, LATE (checked in after the event's late cutoff), CREDIT_REMOVED (attendance revoked by an officer), OPEN (check-in window is open now),
 * UPCOMING, MISSED (a mandatory event that ended without attendance), NOT_ATTENDED (an optional event that ended),
 * CANCELLED (closed by an officer before check-in opened; never counts as missed).
 * Calendar-only events are UPCOMING, HAPPENING or ENDED: they have no check-in, so nobody attends or misses them.
 */
@Service
public class MemberEvents {
  private final JdbcTemplate db;
  private final Clock clock;
  private final Settings settings;

  public MemberEvents(JdbcTemplate db, Clock clock, Settings settings) {
    this.db = db;
    this.clock = clock;
    this.settings = settings;
  }

  public record Details(@NotNull Boolean mandatory, @Size(max = 120) String location) {}

  public Map<String, Object> list(UUID member, UUID semester) {
    Integer exists = db.queryForObject("SELECT count(*) FROM semesters WHERE id = ?", Integer.class, semester);
    if (exists == null || exists != 1) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Semester not found.");
    // A closed semester's results are final, so nobody can ask to be excused from its events.
    boolean semesterClosed = Boolean.TRUE.equals(db.queryForObject("SELECT closed_at IS NOT NULL FROM semesters WHERE id = ?", Boolean.class, semester));
    Instant now = clock.instant();
    var rows = db.queryForList("""
        SELECT e.id, e.title, e.category, e.points, e.opens_at, e.closes_at,
               COALESCE(e.starts_at, e.opens_at) AS starts_at, COALESCE(e.ends_at, e.closes_at) AS ends_at, e.closed, e.closed_at, e.mandatory, e.location, e.kind, e.all_day,
               e.late_after, (rq.event_id IS NOT NULL) AS restricted, a.awarded_points, a.revoked, a.late, a.recorded_at,
               ab.absence_id, ab.absence_status, ab.absence_note
        FROM events e
        LEFT JOIN attendance a ON a.event_id = e.id AND a.member_id = ?
        LEFT JOIN event_requirements rq ON rq.event_id = e.id
        LEFT JOIN LATERAL (
          SELECT r.id AS absence_id, r.status AS absence_status, r.decision_note AS absence_note
          FROM absence_requests r
          WHERE r.member_id = ? AND r.event_id = e.id AND r.status <> 'WITHDRAWN'
          ORDER BY r.submitted_at DESC LIMIT 1
        ) ab ON true
        WHERE e.semester_id = ?
        ORDER BY COALESCE(e.starts_at, e.opens_at), e.title""", member, member, semester);

    // Missed events with a point request still waiting show yellow (WAITING), not red, until an officer decides.
    var waitingRequests = new java.util.HashSet<>(db.queryForList(
        "SELECT event_id FROM point_requests WHERE member_id = ? AND semester_id = ? AND kind = 'EVENT' AND status = 'PENDING'",
        UUID.class, member, semester));
    var endedAll = new ArrayList<String>();
    var endedMandatory = new ArrayList<String>();
    for (var row : rows) {
      String status = status(row, now);
      row.put("status", status);
      boolean mandatory = Boolean.TRUE.equals(row.get("mandatory"));
      String absence = (String) row.get("absence_status");
      boolean liveRequest = "PENDING".equals(absence) || "APPROVED".equals(absence);
      Instant closes = ((java.sql.Timestamp) row.get("closes_at")).toInstant();
      boolean requestable = mandatory && !liveRequest && !semesterClosed
          && (status.equals("UPCOMING") || status.equals("OPEN") || status.equals("MISSED"))
          && !now.isAfter(closes.plus(AbsenceService.LATE_WINDOW));
      row.put("can_request_absence", requestable);
      row.remove("closed");
      row.remove("closed_at");
      boolean ended = !status.equals("UPCOMING") && !status.equals("OPEN") && !status.equals("CANCELLED");
      boolean checkInEvent = !"CALENDAR".equals(row.get("kind"));
      boolean waiting = (status.equals("MISSED") || status.equals("NOT_ATTENDED"))
          && ("PENDING".equals(absence) || waitingRequests.contains((UUID) row.get("id")));
      // For the attendance record, arriving late still counts as attending.
      String forRecord = waiting ? "WAITING" : status.equals("LATE") ? "ATTENDED" : status;
      if (checkInEvent && ended) endedAll.add(forRecord);
      if (mandatory && ended) endedMandatory.add(forRecord);
    }
    var stats = AttendanceStats.of(endedMandatory);
    var summary = new LinkedHashMap<String, Object>();
    summary.put("mandatoryHeld", stats.held());
    summary.put("mandatoryAttended", stats.attended());
    summary.put("excused", stats.excused());
    summary.put("unexcused", stats.unexcused());
    summary.put("streak", stats.streak());
    summary.put("longestStreak", stats.longestStreak());
    // The whole semester's mandatory events (ratePercent covers only the most recent few).
    summary.put("mandatoryPercent", AttendanceStats.semester(endedMandatory, 0).percent());
    summary.put("ratePercent", stats.ratePercent());
    summary.put("recent", stats.recent());
    int highPercent = settings.number(Settings.ATTENDANCE_HIGH_PERCENT);
    var semesterStats = AttendanceStats.semester(endedAll, highPercent);
    summary.put("semesterCounted", semesterStats.counted());
    summary.put("semesterAttended", semesterStats.attended());
    summary.put("semesterPercent", semesterStats.percent());
    summary.put("highAttendance", semesterStats.high());
    summary.put("highPercent", highPercent);
    var result = new LinkedHashMap<String, Object>();
    result.put("events", rows);
    result.put("summary", summary);
    return result;
  }

  /** One event row's status for one member (see the class comment); the officer attendance download uses it too. */
  public static String status(Map<String, Object> row, Instant now) {
    Instant opens = ((java.sql.Timestamp) row.get("opens_at")).toInstant();
    Instant closes = ((java.sql.Timestamp) row.get("closes_at")).toInstant();
    boolean closed = Boolean.TRUE.equals(row.get("closed"));
    if ("CALENDAR".equals(row.get("kind"))) {
      // On the calendar only: never attended or missed, just before, during or after.
      if (cancelled(closed, row.get("closed_at"), opens) || (closed && now.isBefore(opens))) return "CANCELLED";
      if (now.isBefore(opens)) return "UPCOMING";
      return now.isBefore(closes) ? "HAPPENING" : "ENDED";
    }
    if (row.get("revoked") != null) {
      if (Boolean.TRUE.equals(row.get("revoked"))) return "CREDIT_REMOVED";
      return Boolean.TRUE.equals(row.get("late")) ? "LATE" : "ATTENDED";
    }
    if (cancelled(closed, row.get("closed_at"), opens)) return "CANCELLED";
    if (now.isBefore(opens)) return closed ? "CANCELLED" : "UPCOMING";
    if (!closed && now.isBefore(closes)) return "OPEN";
    if (!Boolean.TRUE.equals(row.get("mandatory"))) return "NOT_ATTENDED";
    return "APPROVED".equals(row.get("absence_status")) ? "EXCUSED" : "MISSED";
  }

  /** Closed before check-in opened: the event was cancelled and never counts as missed. */
  public static boolean cancelled(boolean closed, Object closedAt, Instant opens) {
    return closed && closedAt != null && ((java.sql.Timestamp) closedAt).toInstant().isBefore(opens);
  }

  /** Officer edit of the member-facing details. Points, category and times are unchanged. */
  public void updateDetails(UUID event, Details details) {
    String location = EventService.cleanLocation(details.location());
    var kind = db.queryForList("SELECT kind FROM events WHERE id = ?", String.class, event);
    if (!kind.isEmpty() && kind.getFirst().equals("CALENDAR") && Boolean.TRUE.equals(details.mandatory())) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "CALENDAR_ONLY", "Make it a points event first: a calendar-only event has no check-in, so it can't be mandatory.");
    }
    if (db.update("UPDATE events SET mandatory = ?, location = ? WHERE id = ?", details.mandatory(), location, event) != 1) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    }
  }
}
