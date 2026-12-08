package org.orgpoints.officer;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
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
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.platform.Csv;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.GladiatorDash;
import org.orgpoints.points.PacePolicy;

/**
 * The officer screens' CSV downloads: one event's attendance and the semester's member points. Each holds what the
 * screen it comes from shows (sign-in emails included, as on those screens) and is written to the audit log.
 */
@Service
public class OfficerExports {
  private static final Map<String, String> STATUS = Map.of(
      "ATTENDED", "Attended", "LATE", "Late", "CREDIT_REMOVED", "Revoked", "EXCUSED", "Excused", "MISSED", "Missed");
  /** The words the Member points screen uses for pace (frontend Pace.tsx). */
  private static final Map<String, String> PACE = Map.of(
      "COMPLETE", "Complete", "ON_TRACK", "On track", "BEHIND", "A little behind", "AT_RISK", "At risk",
      "NOT_STARTED", "Not started", "ENDED_SHORT", "Semester ended", "NO_DATES", "");

  private final JdbcTemplate db;
  private final Clock clock;
  private final OfficerService officers;
  private final AttendanceService attendance;
  private final GladiatorDash gladiatorDash;
  private final AuditLog audit;

  public OfficerExports(JdbcTemplate db, Clock clock, OfficerService officers, AttendanceService attendance,
      GladiatorDash gladiatorDash, AuditLog audit) {
    this.db = db;
    this.clock = clock;
    this.officers = officers;
    this.attendance = attendance;
    this.gladiatorDash = gladiatorDash;
    this.audit = audit;
  }

  /**
   * Everyone with a check-in record (attended, late or revoked) and, once a mandatory event has ended, every active
   * member without one (excused or missed). Statuses follow the member's own Events list (MemberEvents.status).
   */
  @Transactional
  public Csv attendance(MemberAccess.Member officer, UUID eventId) {
    var events = db.queryForList("SELECT title, semester_id, COALESCE(starts_at, opens_at) AS starts_at FROM events WHERE id = ?", eventId);
    if (events.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    var event = events.getFirst();
    String title = (String) event.get("title");
    var csv = new Csv(Csv.fileName("attendance", title, Csv.centralDate(event.get("starts_at"))),
        "Member", "Email", "Status", "Checked in (Central)", "Points", "How recorded");
    Instant now = clock.instant();
    db.queryForList("""
        SELECT m.display_name, m.email, a.recorded_at, a.awarded_points, a.revoked, a.late, a.source,
               e.opens_at, e.closes_at, e.closed, e.closed_at, e.mandatory, e.kind,
               CASE WHEN EXISTS (SELECT 1 FROM absence_requests r WHERE r.member_id = m.id AND r.event_id = e.id AND r.status = 'APPROVED')
                 THEN 'APPROVED' END AS absence_status
        FROM events e CROSS JOIN members m
        LEFT JOIN attendance a ON a.event_id = e.id AND a.member_id = m.id
        WHERE e.id = ? AND (a.id IS NOT NULL OR (e.mandatory AND m.active))
        ORDER BY lower(m.display_name), m.id""", eventId).forEach(row -> {
      String status = STATUS.get(MemberEvents.status(row, now));
      if (status == null) return; // still upcoming or open, or cancelled: nobody has missed it yet
      boolean credit = Boolean.FALSE.equals(row.get("revoked"));
      String how = row.get("source") == null ? null : "officer".equals(row.get("source")) ? "Officer-added" : "Member check-in";
      csv.row(row.get("display_name"), row.get("email"), status, Csv.centralTime(row.get("recorded_at")),
          credit ? row.get("awarded_points") : 0, how);
    });
    audit.record(officer.id(), "DATA_EXPORTED", null, (UUID) event.get("semester_id"),
        "Downloaded attendance for " + title + " as CSV (" + csv.rows() + " rows).");
    return csv;
  }

  /** Every member's category totals with pace, unexcused absences and Gladiator Dash, as on the Member points screen. */
  @Transactional
  public Csv memberPoints(MemberAccess.Member officer, UUID semester) {
    var names = db.queryForList("SELECT name FROM semesters WHERE id = ?", String.class, semester);
    if (names.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Semester not found.");
    var headers = new ArrayList<>(List.of("Member", "Email", "Active"));
    PacePolicy.REQUIREMENTS.keySet().forEach(c -> headers.addAll(List.of(c + " earned", c + " required", c + " pace")));
    headers.addAll(List.of("Unexcused absences", "Gladiator Dash"));
    var csv = new Csv(Csv.fileName("member-points", names.getFirst(), attendance.today().toString()), headers.toArray(String[]::new));
    var gd = gladiatorDash.completeByMember(semester);
    for (var m : officers.members(semester)) {
      var cells = new ArrayList<Object>();
      Collections.addAll(cells, m.get("display_name"), m.get("email"), Boolean.TRUE.equals(m.get("active")) ? "Yes" : "No");
      PacePolicy.REQUIREMENTS.forEach((category, required) -> {
        String key = category.toLowerCase(Locale.ROOT);
        Collections.addAll(cells, m.get(key), required, PACE.get((String) m.get(key + "_pace")));
      });
      Collections.addAll(cells, m.get("unexcused"), Boolean.TRUE.equals(gd.get((UUID) m.get("id"))) ? "Complete" : "In progress");
      csv.row(cells.toArray());
    }
    audit.record(officer.id(), "DATA_EXPORTED", null, semester,
        "Downloaded member points for " + names.getFirst() + " as CSV (" + csv.rows() + " rows).");
    return csv;
  }
}
