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
import org.orgpoints.members.ProfileAccents;
import org.orgpoints.platform.ApiException;

/**
 * The Group tab: a member's accountability group, personal goals, and the group's activity feed.
 *
 * <p>Who sees what: goals, progress, comments and cheers are visible only to members of the same group for that
 * semester. Officers and Leadership Officers get no access through their role; they see a group only if they are
 * in it. Every method takes the signed-in member and checks group membership in the database before reading or
 * writing. Only a goal's owner can log progress on it, edit it, complete it or archive it.
 *
 * <p>"Only me" goals (T29, decision D21) are the exception: such a goal, with its logs, photos and comments, is shown
 * to its owner only. Every group read filters them here, in SQL, so they never reach a teammate's phone or a count;
 * a teammate who asks for one directly gets 404, as if it didn't exist. Switching it back shows everything again.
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

  /** An Only me goal, to anyone but its owner: the same answer as a goal that doesn't exist. */
  private static ApiException notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, "GOAL_NOT_FOUND", "This goal isn't available.");
  }

  private static ApiException invalid(String message) {
    return new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_GOAL", message);
  }

  /** The member's group this semester, or null when they are not in one. */
  private UUID groupOf(UUID member, UUID semester) {
    var rows = db.queryForList("SELECT group_id FROM group_members WHERE member_id = ? AND semester_id = ?", UUID.class, member, semester);
    return rows.isEmpty() ? null : rows.getFirst();
  }

  /**
   * A goal the member may see: it belongs to a group they are in, and it is shared with the group or theirs.
   * Locks the row when a change follows.
   */
  private Map<String, Object> visibleGoal(UUID member, UUID goal, boolean forUpdate) {
    var rows = db.queryForList("""
        SELECT g.* FROM personal_goals g
        JOIN leadership_groups t ON t.id = g.group_id
        JOIN group_members x ON x.group_id = t.id AND x.semester_id = t.semester_id
        WHERE g.id = ? AND x.member_id = ?""" + (forUpdate ? " FOR UPDATE OF g" : ""), goal, member);
    if (rows.isEmpty()) throw denied();
    var row = rows.getFirst();
    if (onlyMe(row) && !member.equals(row.get("member_id"))) throw notFound();
    return row;
  }

  static boolean onlyMe(Map<String, Object> goal) {
    return "ONLY_ME".equals(goal.get("visibility"));
  }

  /** A goal only its owner may change. */
  private Map<String, Object> ownGoal(UUID member, UUID goal) {
    var row = visibleGoal(member, goal, true);
    if (!member.equals(row.get("member_id"))) throw denied();
    return row;
  }

  /** Monday of the current week, Central Time: habits count from here. */
  private LocalDate weekMonday() {
    return LocalDate.now(clock.withZone(CENTRAL)).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
  }

  /** Monday 00:00 Central of the current week. */
  private Timestamp weekStart() {
    return Timestamp.from(weekMonday().atStartOfDay(CENTRAL).toInstant());
  }

  private void addUpdate(UUID goal, UUID member, String kind, Integer delta, String body) {
    db.update("INSERT INTO goal_updates (id, goal_id, member_id, body, kind, delta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        UUID.randomUUID(), goal, member, body == null || body.isBlank() ? null : body.trim(), kind, delta, Timestamp.from(clock.instant()));
  }

  // ---------------------------------------------------------------- reading

  /**
   * A group's goals as a card shows them, for a viewer: parameters are the viewer, the week's Monday, the group and
   * the viewer again. The week counts logs by their {@code logged_for} day, as the goal tracker does. Archived goals are hidden from everyone, and Only me goals from everyone but their owner.
   */
  private static final String GOALS = """
      SELECT g.id, g.member_id, m.display_name, g.title, g.kind, g.unit, g.visibility, g.color, g.emoji,
             g.target, g.progress, g.due_on, g.created_at, g.completed_at,
             (g.member_id = ?) AS mine,
             COALESCE((SELECT sum(u.delta) FROM goal_updates u
                        WHERE u.goal_id = g.id AND u.kind = 'PROGRESS' AND u.logged_for >= ?), 0)::integer AS week_progress,
             EXISTS (SELECT 1 FROM goal_updates u WHERE u.goal_id = g.id AND u.kind = 'PROGRESS') AS has_logs,
             (SELECT count(*) FROM goal_photos p WHERE p.goal_id = g.id)::integer AS photo_count
      FROM personal_goals g JOIN member_public_identity m ON m.id = g.member_id
      WHERE g.group_id = ? AND g.archived_at IS NULL AND (g.visibility = 'GROUP' OR g.member_id = ?)
      """;

  /** Everything the Group tab shows, in one request. */
  public Map<String, Object> home(UUID member, UUID semester) {
    var result = new LinkedHashMap<String, Object>();
    UUID group = groupOf(member, semester);
    result.put("assigned", group != null);
    result.put("memberId", member);
    if (group == null) return result;

    result.put("group", db.queryForMap("SELECT id, name FROM leadership_groups WHERE id = ?", group));
    // Alphabetical (D14). last_activity is when each one last logged, set or finished a goal the group can see: the
    // teammate strip's "something new" dot (T31). It is the same news the feed shows, so it reveals nothing new.
    result.put("members", db.queryForList("""
        SELECT m.id, m.display_name, m.has_photo, m.photo_revision,
               (SELECT max(u.created_at) FROM goal_updates u JOIN personal_goals g ON g.id = u.goal_id
                 WHERE u.member_id = m.id AND g.member_id = m.id AND g.group_id = x.group_id AND u.kind <> 'COMMENT'
                   AND g.archived_at IS NULL AND (g.visibility = 'GROUP' OR g.member_id = ?)) AS last_activity
        FROM member_public_identity m JOIN group_members x ON x.member_id = m.id
        WHERE x.group_id = ? ORDER BY lower(m.display_name), m.id""", member, group));
    // My goals first, then the group's; finished goals last. Archived goals are hidden from everyone, and Only me
    // goals from everyone but their owner.
    result.put("goals", db.queryForList(GOALS + """
        ORDER BY (g.member_id = ?) DESC, (g.completed_at IS NOT NULL), g.created_at DESC""", member, weekMonday(), group, member, member));
    // The feed is a group view: Only me goals stay out of it, for their owner too.
    result.put("feed", db.queryForList("""
        SELECT u.id, u.kind, u.body, u.delta, u.created_at, u.member_id, m.display_name,
               m.has_photo, m.photo_revision,
               g.id AS goal_id, g.title AS goal_title, g.kind AS goal_kind, g.unit AS goal_unit, g.target AS goal_target, g.progress AS goal_progress,
               (SELECT count(*) FROM goal_cheers c WHERE c.update_id = u.id)::integer AS cheers,
               EXISTS (SELECT 1 FROM goal_cheers c WHERE c.update_id = u.id AND c.member_id = ?) AS cheered
        FROM goal_updates u
        JOIN personal_goals g ON g.id = u.goal_id
        JOIN member_public_identity m ON m.id = u.member_id
        WHERE g.group_id = ? AND g.archived_at IS NULL AND g.visibility = 'GROUP'
        ORDER BY u.created_at DESC, u.id LIMIT ?""", member, group, FEED_LIMIT));
    return result;
  }

  /** Anyone outside the viewer's group, to the viewer: the same answer as a member who doesn't exist. */
  private static ApiException notATeammate() {
    return new ApiException(HttpStatus.NOT_FOUND, "MEMBER_NOT_FOUND", "This member isn't in your group.");
  }

  /**
   * A teammate's week (T31): their goals this week, as their cards show them, and their latest update with its cheers.
   * Only for members of the same group that semester; no role unlocks it, and Only me goals never leave their owner.
   * Goals finished before this week are left out: the sheet is about this week. No points or attendance.
   */
  public Map<String, Object> week(UUID viewer, UUID semester, UUID teammate) {
    UUID group = groupOf(viewer, semester);
    if (group == null) throw denied();
    if (!group.equals(groupOf(teammate, semester))) throw notATeammate();
    Timestamp monday = weekStart();
    var result = new LinkedHashMap<String, Object>();
    result.put("member", db.queryForMap("SELECT id, display_name, has_photo, photo_revision FROM member_public_identity WHERE id = ?", teammate));
    result.put("goals", db.queryForList(GOALS + """
        AND g.member_id = ? AND (g.completed_at IS NULL OR g.completed_at >= ?)
        ORDER BY (g.completed_at IS NOT NULL), g.created_at DESC""", viewer, weekMonday(), group, viewer, teammate, monday));
    // Their own news on a goal the viewer may see, as the feed shows it; comments are conversation, not news.
    var latest = db.queryForList("""
        SELECT u.id, u.kind, u.body, u.delta, u.created_at, u.member_id, m.display_name,
               m.has_photo, m.photo_revision,
               g.id AS goal_id, g.title AS goal_title, g.kind AS goal_kind, g.unit AS goal_unit, g.target AS goal_target, g.progress AS goal_progress,
               (SELECT count(*) FROM goal_cheers c WHERE c.update_id = u.id)::integer AS cheers,
               EXISTS (SELECT 1 FROM goal_cheers c WHERE c.update_id = u.id AND c.member_id = ?) AS cheered
        FROM goal_updates u
        JOIN personal_goals g ON g.id = u.goal_id
        JOIN member_public_identity m ON m.id = u.member_id
        WHERE g.group_id = ? AND g.member_id = ? AND u.member_id = ? AND u.kind <> 'COMMENT'
          AND g.archived_at IS NULL AND (g.visibility = 'GROUP' OR g.member_id = ?)
        ORDER BY u.created_at DESC, u.id LIMIT 1""", viewer, group, teammate, teammate, viewer);
    result.put("latest", latest.isEmpty() ? null : latest.getFirst());
    return result;
  }

  // ---------------------------------------------------------------- goals

  private static final String UNITS = "TIMES|MINUTES|MILES|PAGES";
  private static final String VISIBILITIES = "GROUP|ONLY_ME";

  /**
   * @param kind DONE (one thing to finish), COUNT (a number to reach, or a tally with no target), HABIT (an amount per week)
   * @param target required for HABIT; optional for COUNT; ignored for DONE. In the unit's stored amounts (tenths of a mile)
   * @param dueOn optional deadline
   * @param unit TIMES (the default), MINUTES, MILES or PAGES; a DONE goal is always TIMES
   * @param visibility GROUP (the default) or ONLY_ME
   * @param color optional: a profile color preset's key (ProfileAccents)
   * @param emoji optional: one emoji shown as the goal's icon
   */
  public record NewGoal(@NotBlank @Size(max = 160) String title, @NotNull @Pattern(regexp = "DONE|COUNT|HABIT") String kind,
      @Min(1) @Max(1000000) Integer target, LocalDate dueOn, @Pattern(regexp = UNITS) String unit,
      @Pattern(regexp = VISIBILITIES) String visibility, @Size(max = 20) String color, @Size(max = 16) String emoji) {}

  private static GoalUnit unitFor(String kind, String unit) {
    return kind.equals("DONE") ? GoalUnit.TIMES : GoalUnit.of(unit);
  }

  private static Integer targetFor(String kind, GoalUnit unit, Integer target) {
    switch (kind) {
      case "DONE":
        return 1;
      case "HABIT":
        if (target == null) throw invalid("Say how much a week.");
        if (target > unit.weeklyMax) throw invalid("A weekly habit can be at most " + unit.format(unit.weeklyMax) + " a week.");
        return target;
      default:
        return target;
    }
  }

  private static String colorFor(String color) {
    if (color == null || color.isBlank()) return null;
    if (!ProfileAccents.KEYS.contains(color)) throw invalid("Pick one of the colors offered.");
    return color;
  }

  /** An optional icon: emoji only (flags, skin tones and joined emoji included), no words. */
  static String emojiFor(String emoji) {
    if (emoji == null || emoji.isBlank()) return null;
    String value = emoji.strip();
    boolean onlyEmoji = value.codePoints().allMatch(c -> Character.isEmoji(c) || Character.isEmojiComponent(c));
    boolean pictured = value.codePoints().anyMatch(c -> Character.isExtendedPictographic(c) || Character.isEmojiPresentation(c));
    if (!onlyEmoji || !pictured) throw invalid("Use an emoji as the icon, or leave it empty.");
    return value;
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
    GoalUnit unit = unitFor(input.kind(), input.unit());
    db.update("""
        INSERT INTO personal_goals (id, group_id, member_id, title, kind, unit, target, due_on, visibility, color, emoji, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        id, group, member, input.title().trim(), input.kind(), unit.name(), targetFor(input.kind(), unit, input.target()), input.dueOn(),
        input.visibility() == null ? "GROUP" : input.visibility(), colorFor(input.color()), emojiFor(input.emoji()), Timestamp.from(clock.instant()));
    addUpdate(id, member, "CREATED", null, null);
    return id;
  }

  /** @param amount how much to add, in the unit's stored amounts; +1 is the common case, negative fixes a mistake */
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

  /**
   * Everything about a goal but its kind and progress. {@code unit} and {@code visibility} keep their value when left
   * out; color and emoji are replaced (empty removes them).
   */
  public record Edit(@NotBlank @Size(max = 160) String title, @Min(1) @Max(1000000) Integer target, LocalDate dueOn,
      @Pattern(regexp = UNITS) String unit, @Pattern(regexp = VISIBILITIES) String visibility,
      @Size(max = 20) String color, @Size(max = 16) String emoji) {}

  @Transactional
  public void edit(UUID member, UUID goal, Edit input) {
    var row = ownGoal(member, goal);
    String kind = (String) row.get("kind");
    GoalUnit unit = GoalUnit.of((String) row.get("unit"));
    GoalUnit wanted = input.unit() == null ? unit : unitFor(kind, input.unit());
    // A log's amount means what the unit said when it was logged, so the unit is fixed from the first one.
    if (wanted != unit && Boolean.TRUE.equals(db.queryForObject(
        "SELECT EXISTS (SELECT 1 FROM goal_updates WHERE goal_id = ? AND kind = 'PROGRESS')", Boolean.class, goal))) {
      throw invalid("The unit can't change once you've logged progress.");
    }
    db.update("UPDATE personal_goals SET title = ?, unit = ?, target = ?, due_on = ?, visibility = ?, color = ?, emoji = ? WHERE id = ?",
        input.title().trim(), wanted.name(), targetFor(kind, wanted, input.target()), input.dueOn(),
        input.visibility() == null ? row.get("visibility") : input.visibility(), colorFor(input.color()), emojiFor(input.emoji()), goal);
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
        SELECT id, title, kind, unit, target, progress, archived_at FROM personal_goals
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
