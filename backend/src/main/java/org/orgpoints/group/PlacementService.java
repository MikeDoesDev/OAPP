package org.orgpoints.group;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.Semesters;
import org.orgpoints.officer.OfficerRoleGuard;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiException;

@Service
public class PlacementService {
  private final JdbcTemplate db;

  public PlacementService(JdbcTemplate db) {
    this.db = db;
  }

  public record Status(String state, UUID requestId, Instant requestedAt, Instant decidedAt, String note) {}
  public record Pending(UUID id, UUID member_id, String name, String display_name, Integer cc_year, Instant requested_at) {}

  static class PlacementConflict extends ApiException {
    final String currentState;

    PlacementConflict(String code, String message, String currentState) {
      super(HttpStatus.CONFLICT, code, message);
      this.currentState = currentState;
    }
  }

  /** Reads assignment and latest request from one snapshot, including for onboarding. */
  public Status status(UUID member, UUID semester) {
    var rows = db.query("""
        SELECT m.active, gm.group_id AS current_group, r.id, r.state, r.group_id AS approved_group, r.note, r.requested_at, r.decided_at
        FROM semesters s
        LEFT JOIN members m ON m.id = ?
        LEFT JOIN group_members gm ON gm.semester_id = s.id AND gm.member_id = m.id
        LEFT JOIN LATERAL (
          SELECT id, state, group_id, note, requested_at, decided_at FROM group_placement_requests
          WHERE semester_id = s.id AND member_id = m.id ORDER BY request_order DESC LIMIT 1
        ) r ON true
        WHERE s.id = ?""", (rs, i) -> {
          if (!rs.getBoolean("active")) throw inactiveMember();
          UUID group = rs.getObject("current_group", UUID.class);
          UUID request = rs.getObject("id", UUID.class);
          String state = rs.getString("state");
          if (group != null) {
            if (!group.equals(rs.getObject("approved_group", UUID.class))) {
              return new Status("ASSIGNED", null, null, null, null);
            }
            state = "ASSIGNED";
          } else if (!"PENDING".equals(state) && !"DECLINED".equals(state)) {
            return new Status("UNASSIGNED", null, null, null, null);
          }
          var decidedAt = rs.getTimestamp("decided_at");
          return new Status(state, request, rs.getTimestamp("requested_at").toInstant(),
              decidedAt == null ? null : decidedAt.toInstant(), rs.getString("note"));
        }, member, semester);
    if (rows.isEmpty()) throw semesterMissing();
    return rows.getFirst();
  }

  @Transactional
  public Status request(UUID member, UUID semester) {
    lockOpenSemester(semester);
    lockMember(member);
    var current = status(member, semester);
    if ("PENDING".equals(current.state())) return current;
    if ("ASSIGNED".equals(current.state())) {
      throw new PlacementConflict("ALREADY_ASSIGNED", "You already have a group this semester.", current.state());
    }
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO group_placement_requests (id, semester_id, member_id) VALUES (?, ?, ?)", id, semester, member);
    return status(member, semester);
  }

  @Transactional
  public Status withdraw(UUID member, UUID semester, UUID requestId) {
    lockOpenSemester(semester);
    lockMember(member);
    var states = db.queryForList("""
        SELECT state FROM group_placement_requests WHERE id = ? AND member_id = ? AND semester_id = ?""",
        String.class, requestId, member, semester);
    if (states.isEmpty()) throw requestMissing();
    if ("PENDING".equals(states.getFirst())) {
      db.update("UPDATE group_placement_requests SET state = 'WITHDRAWN' WHERE id = ?", requestId);
    }
    return status(member, semester);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<Pending> pending(UUID actor, UUID semester) {
    requireManager(actor, semester);
    if (!Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS (SELECT 1 FROM semesters WHERE id = ?)", Boolean.class, semester))) {
      throw semesterMissing();
    }
    return db.query("""
        SELECT r.id, r.member_id, COALESCE(NULLIF(trim(p.preferred_name), ''), m.display_name) AS name,
               m.display_name, p.cc_year, r.requested_at
        FROM group_placement_requests r JOIN members m ON m.id = r.member_id
        LEFT JOIN member_profiles p ON p.member_id = m.id
        WHERE r.semester_id = ? AND r.state = 'PENDING' AND m.active
        ORDER BY r.requested_at, r.id""", (rs, i) -> new Pending(rs.getObject("id", UUID.class),
            rs.getObject("member_id", UUID.class), rs.getString("name"), rs.getString("display_name"),
            rs.getObject("cc_year", Integer.class), rs.getTimestamp("requested_at").toInstant()),
        semester);
  }

  @Transactional
  public Status decide(UUID actor, UUID requestId, boolean approve, UUID groupId, String note) {
    var requests = db.queryForList("SELECT semester_id, member_id FROM group_placement_requests WHERE id = ?", requestId);
    if (requests.isEmpty()) throw requestMissing();
    UUID semester = (UUID) requests.getFirst().get("semester_id");
    UUID member = (UUID) requests.getFirst().get("member_id");
    lockForManagement(actor, semester);
    if (approve != (groupId != null)) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_GROUP",
          approve ? "Choose a group to approve this request." : "A decline cannot include a group.");
    }
    lockMember(member);
    var current = status(member, semester);
    if (!requestId.equals(current.requestId()) || !"PENDING".equals(current.state())) {
      throw new PlacementConflict("ALREADY_DECIDED", "This request is closed. Refresh to see the current placement.", current.state());
    }
    if (approve) {
      assignAndResolve(actor, semester, member, groupId);
    } else {
      // Matches the leadership form's maxlength, including supplementary characters.
      if (note != null && note.length() > 500) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_NOTE", "Use a decline note of 500 characters or fewer.");
      }
      if (note != null && note.indexOf(0) >= 0) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_NOTE", "Remove the null character from the decline note.");
      }
      String decisionNote = note == null || note.isBlank() ? null : note.strip();
      db.update("""
          UPDATE group_placement_requests SET state = 'DECLINED', decided_by = ?, decided_at = clock_timestamp(), note = ?
          WHERE id = ?""", actor, decisionNote, requestId);
    }
    return status(member, semester);
  }

  /** Existing manager assignment, including moving a member to a different group. */
  @Transactional
  public void assign(UUID actor, UUID semester, UUID member, UUID groupId) {
    lockForManagement(actor, semester);
    lockMember(member);
    assignAndResolve(actor, semester, member, groupId);
  }

  private void assignAndResolve(UUID actor, UUID semester, UUID member, UUID groupId) {
    if (db.queryForList("SELECT id FROM leadership_groups WHERE id = ? AND semester_id = ? FOR SHARE",
        UUID.class, groupId, semester).isEmpty()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "Choose a group in this semester.");
    }
    db.update("""
        INSERT INTO group_members (group_id, semester_id, member_id) VALUES (?, ?, ?)
        ON CONFLICT (semester_id, member_id) DO UPDATE SET group_id = excluded.group_id""", groupId, semester, member);
    db.update("""
        UPDATE group_placement_requests SET state = 'APPROVED', group_id = ?, decided_by = ?,
               decided_at = clock_timestamp()
        WHERE semester_id = ? AND member_id = ? AND state = 'PENDING'""", groupId, actor, semester, member);
  }

  private void requireManager(UUID actor, UUID semester) {
    // A semester appointment can outlive roster access. Recheck inside the decision/queue transaction.
    boolean active = Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS (SELECT 1 FROM members WHERE id = ? AND active)",
        Boolean.class, actor));
    if (!active || !Positions.leadsChallenges(db, actor, semester)) {
      throw new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "Leadership manager access is required.");
    }
  }

  private void lockForManagement(UUID actor, UUID semester) {
    OfficerRoleGuard.lock(db);
    requireManager(actor, semester);
    lockOpenSemester(semester);
  }

  private void lockOpenSemester(UUID semester) {
    // A close/rollover updates this row. Hold a shared lock through commit.
    if (db.queryForList("SELECT id FROM semesters WHERE id = ? FOR SHARE", UUID.class, semester).isEmpty()) {
      throw semesterMissing();
    }
    Semesters.requireOpen(db, semester);
  }

  private void lockMember(UUID member) {
    // Serializes every placement writer even when neither a request nor a membership exists yet.
    if (db.queryForList("SELECT id FROM members WHERE id = ? AND active FOR NO KEY UPDATE", UUID.class, member).isEmpty()) {
      throw inactiveMember();
    }
  }

  private static ApiException inactiveMember() {
    return new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "An active roster member is required.");
  }

  private static ApiException semesterMissing() {
    return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Semester not found.");
  }

  private static ApiException requestMissing() {
    return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Placement request not found.");
  }

}
