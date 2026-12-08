package org.orgpoints.group;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.platform.ApiException;

/**
 * The Group tab: a member's accountability group, personal goals, and the group's activity feed.
 *
 * <p>Who sees what: goals, progress, comments and cheers are visible only to members of the same group for that
 * semester. Officers and Leadership Officers get no access through their role; they see a group only if they are
 * in it. Every method takes the signed-in member and checks group membership in the database before reading or
 * writing. Only a goal's owner can log progress on it, edit it, complete it or archive it.
 *
 * <p>Goals never affect attendance or points.
 */
@Service
public class GoalService {
  private static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  /** Enough for a semester of activity without sending the whole history to a phone. */
  private static final int FEED_LIMIT = 60;

  private final JdbcTemplate db;
  private final Clock clock;

  public GoalService(JdbcTemplate db, Clock clock) {
    this.db = db;
    this.clock = clock;
  }

  private static ApiException denied() {
    return new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "This content is restricted to your group.");
  }

  private static ApiException invalid(String message) {
    return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_GOAL", message);
  }

  /** The member's group this semester, or null when they are not in one. */
  private UUID groupOf(UUID member, UUID semester) {
    var rows = db.queryForList("SELECT group_id FROM group_members WHERE member_id = ? AND semester_id = ?", UUID.class, member, semester);
    return rows.isEmpty() ? null : rows.getFirst();
  }

  /** A goal the member may see: it belongs to a group they are in. Locks the row when a change follows. */
  private Map<String, Object> visibleGoal(UUID member, UUID goal, boolean forUpdate) {
    var rows = db.queryForList("""
        SELECT g.* FROM personal_goals g
        JOIN leadership_groups t ON t.id = g.group_id
        JOIN group_members x ON x.group_id = t.id AND x.semester_id = t.semester_id
        WHERE g.id = ? AND x.member_id = ?""" + (forUpdate ? " FOR UPDATE OF g" : ""), goal, member);
    if (rows.isEmpty()) throw denied();
    return rows.getFirst();
  }

  /** A goal only its owner may change. */
  private Map<String, Object> ownGoal(UUID member, UUID goal) {
    var row = visibleGoal(member, goal, true);
    if (!member.equals(row.get("member_id"))) throw denied();
    return row;
  }

  /** Monday 00:00 Central of the current week: habits count from here. */
  private Timestamp weekStart() {
    LocalDate monday = LocalDate.now(clock.withZone(CENTRAL)).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    return Timestamp.from(monday.atStartOfDay(CENTRAL).toInstant());
  }

  private void addUpdate(UUID goal, UUID member, String kind, Integer delta, String body) {
    db.update("INSERT INTO goal_updates (id, goal_id, member_id, body, kind, delta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        UUID.randomUUID(), goal, member, body == null || body.isBlank() ? null : body.trim(), kind, delta, Timestamp.from(clock.instant()));
  }

  // ---------------------------------------------------------------- reading

  /** Everything the Group tab shows, in one request. */
  public Map<String, Object> home(UUID member, UUID semester) {
    var result = new LinkedHashMap<String, Object>();
    UUID group = groupOf(member, semester);
    result.put("assigned", group != null);
    result.put("memberId", member);
    if (group == null) return result;

    result.put("group", db.queryForMap("SELECT id, name FROM leadership_groups WHERE id = ?", group));
    result.put("members", db.queryForList("""
        SELECT m.id, m.display_name, m.has_photo, m.photo_revision
        FROM member_public_identity m JOIN group_members x ON x.member_id = m.id
        WHERE x.group_id = ? ORDER BY lower(m.display_name), m.id""", group));
    // My goals first, then the group's; finished goals last. Archived goals are hidden from everyone.
    result.put("goals", db.queryForList("""
        SELECT g.id, g.member_id, m.display_name, g.title, g.kind, g.target, g.progress, g.due_on, g.created_at, g.completed_at,
               (g.member_id = ?) AS mine,
               COALESCE((SELECT sum(u.delta) FROM goal_updates u
                          WHERE u.goal_id = g.id AND u.kind = 'PROGRESS' AND u.created_at >= ?), 0)::integer AS week_progress,
               (SELECT count(*) FROM goal_photos p WHERE p.goal_id = g.id)::integer AS photo_count
        FROM personal_goals g JOIN member_public_identity m ON m.id = g.member_id
        WHERE g.group_id = ? AND g.archived_at IS NULL
        ORDER BY (g.member_id = ?) DESC, (g.completed_at IS NOT NULL), g.created_at DESC""", member, weekStart(), group, member));
    result.put("feed", db.queryForList("""
        SELECT u.id, u.kind, u.body, u.delta, u.created_at, u.member_id, m.display_name,
               m.has_photo, m.photo_revision,
               g.id AS goal_id, g.title AS goal_title, g.kind AS goal_kind, g.target AS goal_target, g.progress AS goal_progress,
               (SELECT count(*) FROM goal_cheers c WHERE c.update_id = u.id)::integer AS cheers,
               EXISTS (SELECT 1 FROM goal_cheers c WHERE c.update_id = u.id AND c.member_id = ?) AS cheered
        FROM goal_updates u
        JOIN personal_goals g ON g.id = u.goal_id
        JOIN member_public_identity m ON m.id = u.member_id
        WHERE g.group_id = ? AND g.archived_at IS NULL
        ORDER BY u.created_at DESC, u.id LIMIT ?""", member, group, FEED_LIMIT));
    return result;
  }

  // ---------------------------------------------------------------- goals

  /**
   * @param kind DONE (one thing to finish), COUNT (a number to reach, or a tally with no target), HABIT (times per week)
   * @param target required for HABIT; optional for COUNT; ignored for DONE
   * @param dueOn optional deadline
   */
  public record NewGoal(@NotBlank @Size(max = 160) String title, @NotNull @Pattern(regexp = "DONE|COUNT|HABIT") String kind,
      @Min(1) @Max(1000000) Integer target, LocalDate dueOn) {}

  private static Integer targetFor(String kind, Integer target) {
    switch (kind) {
      case "DONE":
        return 1;
      case "HABIT":
        if (target == null) throw invalid("Say how many times a week.");
        if (target > 50) throw invalid("A weekly habit can be at most 50 times a week.");
        return target;
      default:
        return target;
    }
  }

  @Transactional
  public UUID create(UUID member, UUID semester, NewGoal input) {
    UUID group = groupOf(member, semester);
    if (group == null) throw denied();
    Integer active = db.queryForObject(
        "SELECT count(*) FROM personal_goals WHERE member_id = ? AND group_id = ? AND archived_at IS NULL AND completed_at IS NULL",
        Integer.class, member, group);
    if (active != null && active >= 20) throw invalid("You have 20 open goals. Finish or archive one first.");
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO personal_goals (id, group_id, member_id, title, kind, target, due_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        id, group, member, input.title().trim(), input.kind(), targetFor(input.kind(), input.target()), input.dueOn(), Timestamp.from(clock.instant()));
    addUpdate(id, member, "CREATED", null, null);
    return id;
  }

  /** @param amount how much to add; +1 is the common case, negative fixes a mistake */
  public record Log(@NotNull @Min(-1000) @Max(1000) Integer amount, @Size(max = 1000) String note) {}

  /** Adds to a goal's progress. A COUNT goal that reaches its target and a DONE goal are marked complete. */
  @Transactional
  public Map<String, Object> log(UUID member, UUID goal, Log input) {
    var row = ownGoal(member, goal);
    if (input.amount() == 0) throw invalid("Enter how much to add.");
    if (row.get("archived_at") != null) throw invalid("This goal is archived.");
    int progress = ((Number) row.get("progress")).intValue() + input.amount();
    if (progress < 0) throw invalid("Progress can't go below zero.");
    String kind = (String) row.get("kind");
    Integer target = row.get("target") == null ? null : ((Number) row.get("target")).intValue();
    if (kind.equals("DONE") && progress > 1) progress = 1;

    // Reaching the target finishes a goal; dropping back under it reopens the goal.
    // Habits repeat every week and tallies have no target, so those are only finished by hand.
    Timestamp completedAt = (Timestamp) row.get("completed_at");
    boolean hasFinishLine = !kind.equals("HABIT") && target != null;
    boolean justCompleted = false;
    if (hasFinishLine && progress >= target && completedAt == null) {
      completedAt = Timestamp.from(clock.instant());
      justCompleted = true;
    } else if (hasFinishLine && progress < target) {
      completedAt = null;
    }
    db.update("UPDATE personal_goals SET progress = ?, completed_at = ? WHERE id = ?", progress, completedAt, goal);
    addUpdate(goal, member, "PROGRESS", input.amount(), input.note());
    if (justCompleted) addUpdate(goal, member, "COMPLETED", null, null);
    return Map.of("progress", progress, "completed", completedAt != null);
  }

  public record Edit(@NotBlank @Size(max = 160) String title, @Min(1) @Max(1000000) Integer target, LocalDate dueOn) {}

  @Transactional
  public void edit(UUID member, UUID goal, Edit input) {
    var row = ownGoal(member, goal);
    Integer target = targetFor((String) row.get("kind"), input.target());
    db.update("UPDATE personal_goals SET title = ?, target = ?, due_on = ? WHERE id = ?", input.title().trim(), target, input.dueOn(), goal);
  }

  /** Mark a goal finished, or reopen it. */
  @Transactional
  public void setCompleted(UUID member, UUID goal, boolean completed) {
    var row = ownGoal(member, goal);
    boolean isComplete = row.get("completed_at") != null;
    if (isComplete == completed) return;
    db.update("UPDATE personal_goals SET completed_at = ? WHERE id = ?", completed ? Timestamp.from(clock.instant()) : null, goal);
    if (completed) addUpdate(goal, member, "COMPLETED", null, null);
  }

  /** Archive hides a goal and its activity from the group; nothing is deleted, and the owner can restore it. */
  @Transactional
  public void setArchived(UUID member, UUID goal, boolean archived) {
    ownGoal(member, goal);
    db.update("UPDATE personal_goals SET archived_at = ? WHERE id = ?", archived ? Timestamp.from(clock.instant()) : null, goal);
  }

  /** The member's own archived goals, so they can be restored. */
  public List<Map<String, Object>> archived(UUID member, UUID semester) {
    UUID group = groupOf(member, semester);
    if (group == null) return List.of();
    return db.queryForList("""
        SELECT id, title, kind, target, progress, archived_at FROM personal_goals
        WHERE member_id = ? AND group_id = ? AND archived_at IS NOT NULL ORDER BY archived_at DESC""", member, group);
  }

  // ---------------------------------------------------------------- feed

  public record Comment(@NotBlank @Size(max = 1000) String body) {}

  /** Encouragement on anyone's goal in the group. */
  @Transactional
  public void comment(UUID member, UUID goal, Comment input) {
    var row = visibleGoal(member, goal, false);
    if (row.get("archived_at") != null) throw invalid("This goal is archived.");
    addUpdate(goal, member, "COMMENT", null, input.body());
  }

  /** One cheer per member per update; cheering twice or un-cheering twice is harmless. */
  @Transactional
  public void cheer(UUID member, UUID update, boolean on) {
    var rows = db.queryForList("SELECT goal_id FROM goal_updates WHERE id = ?", UUID.class, update);
    if (rows.isEmpty()) throw denied();
    visibleGoal(member, rows.getFirst(), false);
    if (on) db.update("INSERT INTO goal_cheers (update_id, member_id) VALUES (?, ?) ON CONFLICT DO NOTHING", update, member);
    else db.update("DELETE FROM goal_cheers WHERE update_id = ? AND member_id = ?", update, member);
  }
}
