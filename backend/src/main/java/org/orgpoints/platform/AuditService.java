package org.orgpoints.platform;

import java.time.LocalDate;
import java.time.ZoneId;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Read-only projection: existing audit records and durable request decisions, never copied history. */
@Service
public class AuditService {
  private final JdbcTemplate db;
  public AuditService(JdbcTemplate db) { this.db = db; }

  private static final String HISTORY = """
      WITH history AS (
        SELECT 'general' AS source, id, actor_id, member_id, semester_id, action, detail, created_at FROM audit_log
        UNION ALL
        SELECT 'points', id, actor_id, member_id, semester_id, action,
          category || ' ' || CASE WHEN delta>0 THEN '+' ELSE '' END || delta || ': ' || reason, created_at FROM point_audit
        UNION ALL
        SELECT 'leadership', l.id, l.actor_id,
          CASE WHEN l.action IN ('appoint','revoke') THEN l.subject_id ELSE cl.member_id END,
          l.semester_id, 'LEADERSHIP_' || upper(l.action), coalesce(l.detail, l.action), l.created_at
        FROM leadership_audit l LEFT JOIN challenge_logs cl ON cl.id=l.subject_id
        UNION ALL
        SELECT 'absences', r.id, r.decided_by, r.member_id, e.semester_id, 'ABSENCE_' || r.status,
          e.title || ': ' || coalesce(r.decision_note, 'Decision recorded'), r.decided_at
        FROM absence_requests r JOIN events e ON e.id=r.event_id WHERE r.decided_by IS NOT NULL
        UNION ALL
        SELECT 'requests', id, decided_by, member_id, semester_id, 'REQUEST_' || status,
          description || ': ' || coalesce(decision_note, 'Decision recorded'), decided_at
        FROM point_requests WHERE decided_by IS NOT NULL
        UNION ALL
        SELECT 'roster', r.id, r.actor_id, m.id, NULL::uuid, 'ROSTER_' || r.action,
          'Roster action: ' || r.action, r.created_at
        FROM roster_audit r LEFT JOIN members m ON m.email=r.email
      )
      """;

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Map<String, Object> search(UUID semester, UUID member, UUID actor, String action,
      LocalDate from, LocalDate to, int page, int size) {
    if (page < 0 || page > 100000 || size < 1 || size > 100 || (from != null && to != null && from.isAfter(to))) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_FILTER", "Check the date range and pagination (1–100 rows per page).");
    }
    var args = new ArrayList<Object>();
    StringBuilder where = new StringBuilder(" WHERE true");
    if (semester != null) { where.append(" AND (h.semester_id=? OR h.semester_id IS NULL)"); args.add(semester); }
    if (member != null) { where.append(" AND h.member_id=?"); args.add(member); }
    if (actor != null) { where.append(" AND h.actor_id=?"); args.add(actor); }
    if (action != null && !action.isBlank()) { where.append(" AND h.action=?"); args.add(action); }
    var zone = ZoneId.of("America/Chicago");
    if (from != null) { where.append(" AND h.created_at>=?"); args.add(Timestamp.from(from.atStartOfDay(zone).toInstant())); }
    if (to != null) { where.append(" AND h.created_at<?"); args.add(Timestamp.from(to.plusDays(1).atStartOfDay(zone).toInstant())); }
    long total = db.queryForObject(HISTORY + "SELECT count(*) FROM history h" + where, Long.class, args.toArray());
    var actions = db.queryForList(HISTORY + "SELECT DISTINCT action FROM history ORDER BY action", String.class);
    args.add(size); args.add((long) page * size);
    var rows = db.queryForList(HISTORY + """
        SELECT h.*, a.display_name AS officer_name, m.display_name AS member_name
        FROM history h LEFT JOIN members a ON a.id=h.actor_id LEFT JOIN members m ON m.id=h.member_id
        """ + where + " ORDER BY h.created_at DESC, h.source, h.id DESC LIMIT ? OFFSET ?", args.toArray());
    return Map.of("rows", rows, "total", total, "page", page, "size", size, "actions", actions);
  }
}
