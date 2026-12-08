package org.orgpoints.events;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Semester lifecycle: open, closed (read-only) and starting the next one.
 *
 * <p>A closed semester keeps every record viewable, but nothing that changes its points can be saved until an
 * officer reopens it: no new events, check-ins, corrections, point requests or Gladiator Dash changes. Closing and
 * reopening are audited, so historical corrections always leave a trace.
 */
@Service
public class Semesters {
  private final JdbcTemplate db;
  private final AuditLog audit;

  public Semesters(JdbcTemplate db, AuditLog audit) {
    this.db = db;
    this.audit = audit;
  }

  /**
   * Refuses a change to a closed semester. Static so that services holding only a JdbcTemplate can call it
   * inside their own transaction.
   */
  public static void requireOpen(JdbcTemplate db, UUID semester) {
    var closed = db.queryForList("SELECT closed_at FROM semesters WHERE id = ?", semester);
    if (!closed.isEmpty() && closed.getFirst().get("closed_at") != null) {
      throw new ApiException(HttpStatus.CONFLICT, "SEMESTER_CLOSED",
          "This semester is closed, so its records are read-only. An officer can reopen it from Officer Portal > Semester.");
    }
  }

  public List<Map<String, Object>> list() {
    return db.queryForList("""
        SELECT id, name, starts_on, ends_on, academic_year, (closed_at IS NOT NULL) AS closed, closed_at
        FROM semesters ORDER BY starts_on DESC NULLS LAST, name DESC""");
  }

  @Transactional
  public void setClosed(MemberAccess.Member actor, UUID semester, boolean closed) {
    var rows = db.queryForList("SELECT name, closed_at FROM semesters WHERE id = ? FOR UPDATE", semester);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Semester not found.");
    boolean isClosed = rows.getFirst().get("closed_at") != null;
    if (isClosed == closed) return;
    if (closed) db.update("UPDATE semesters SET closed_at = now(), closed_by = ? WHERE id = ?", actor.id(), semester);
    else db.update("UPDATE semesters SET closed_at = NULL, closed_by = NULL WHERE id = ?", semester);
    audit.record(actor.id(), closed ? "SEMESTER_CLOSED" : "SEMESTER_REOPENED", null, semester,
        rows.getFirst().get("name") + (closed ? " closed: records are now read-only." : " reopened for changes."));
  }

  /**
   * @param name e.g. "Spring 2027"
   * @param copyGdActivitiesFrom copy that semester's old activity list (older clients only), or null
   * @param closePrevious also close the previous semester so it becomes read-only
   * @param previousSemester the semester to close; falls back to copyGdActivitiesFrom for older clients
   */
  public record Rollover(String name, String academicYear, LocalDate startsOn, LocalDate endsOn,
      UUID copyGdActivitiesFrom, boolean closePrevious, UUID previousSemester) {}

  /**
   * Starts the next semester in one step. The roster carries over by itself (members are not tied to a semester);
   * everyone starts at zero points. Groups, Leadership Officers and events are set up fresh.
   */
  @Transactional
  public Map<String, Object> rollover(MemberAccess.Member actor, Rollover input) {
    if (!input.endsOn().isAfter(input.startsOn())) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_DATES", "End date must follow start date.");
    }
    String name = input.name().trim();
    Integer duplicates = db.queryForObject("SELECT count(*) FROM semesters WHERE lower(name) = lower(?)", Integer.class, name);
    if (duplicates != null && duplicates > 0) {
      throw new ApiException(HttpStatus.CONFLICT, "DUPLICATE_SEMESTER", "A semester with this name already exists.");
    }
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO semesters (id, name, academic_year, starts_on, ends_on) VALUES (?, ?, ?, ?, ?)",
        id, name, input.academicYear().trim(), input.startsOn(), input.endsOn());
    int copied = 0;
    if (input.copyGdActivitiesFrom() != null) {
      copied = db.update("""
          INSERT INTO gd_activities (id, semester_id, name, created_by)
          SELECT gen_random_uuid(), ?, name, ? FROM gd_activities WHERE semester_id = ? AND active""",
          id, actor.id(), input.copyGdActivitiesFrom());
    }
    audit.record(actor.id(), "SEMESTER_CREATED", null, id,
        name + " created (" + input.startsOn() + " to " + input.endsOn() + ")"
            + (copied > 0 ? ", with " + copied + " Gladiator Dash activities copied." : "."));
    UUID previous = input.previousSemester() != null ? input.previousSemester() : input.copyGdActivitiesFrom();
    if (input.closePrevious() && previous != null) setClosed(actor, previous, true);
    var result = new LinkedHashMap<String, Object>();
    result.put("id", id);
    result.put("copiedActivities", copied);
    return result;
  }
}
