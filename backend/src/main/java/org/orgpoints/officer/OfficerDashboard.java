package org.orgpoints.officer;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class OfficerDashboard {
  private final JdbcTemplate db;
  private final OfficerService officers;
  private final Clock clock;
  public OfficerDashboard(JdbcTemplate db, OfficerService officers, Clock clock) {
    this.db = db; this.officers = officers; this.clock = clock;
  }

  public Map<String, Object> summary(UUID semester) {
    var now = Timestamp.from(clock.instant());
    var result = new LinkedHashMap<String, Object>();
    result.put("atRisk", officers.members(semester).stream().filter(m -> Boolean.TRUE.equals(m.get("active")))
        .filter(m -> "AT_RISK".equals(m.get("service_pace")) || "AT_RISK".equals(m.get("brotherhood_pace"))
            || "AT_RISK".equals(m.get("leadership_pace")))
        .map(m -> Map.of("id", m.get("id"), "display_name", m.get("display_name"), "unexcused", m.get("unexcused"))).toList());
    result.put("pendingAbsences", db.queryForObject("SELECT count(*) FROM absence_requests r JOIN events e ON e.id=r.event_id WHERE e.semester_id=? AND r.status='PENDING'", Long.class, semester));
    result.put("pendingRequests", db.queryForObject("SELECT count(*) FROM point_requests WHERE semester_id=? AND status='PENDING'", Long.class, semester));
    result.put("pendingJoins", db.queryForObject("SELECT count(*) FROM join_requests WHERE status='pending'", Long.class));
    result.put("upcoming", db.queryForList("""
        SELECT id, title, opens_at, location FROM events WHERE semester_id=? AND mandatory AND NOT closed
        AND opens_at>=? AND opens_at<? ORDER BY opens_at, id""", semester, now, Timestamp.from(clock.instant().plus(Duration.ofDays(7)))));
    var last = db.queryForList("""
        SELECT e.id, e.title, e.opens_at,
          (SELECT count(*) FROM attendance a WHERE a.event_id=e.id AND NOT a.revoked) AS attended
        FROM events e WHERE e.semester_id=? AND e.kind='POINTS' AND e.opens_at<=? AND (e.closed OR e.closes_at<=?)
          AND NOT (e.closed AND e.closed_at IS NOT NULL AND e.closed_at<e.opens_at)
        ORDER BY e.opens_at DESC, e.id LIMIT 1""", semester, now, now);
    result.put("lastEvent", last.isEmpty() ? null : last.getFirst());
    return result;
  }
}
