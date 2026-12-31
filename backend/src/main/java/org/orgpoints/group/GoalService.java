package org.orgpoints.group;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;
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
 * The Group tab: a member's accountability group, weekly goals, and the group's activity feed.
 *
 * <p>Weekly goals (T42, decision D27): a goal belongs to one week, Monday to Sunday in Central Time, and is a row of
 * boxes to tick: "N times this week" (1 to 14 boxes) or "Done by a day" (one box). Every week starts empty; last
 * week's goals can be copied. Until Sunday ends the week can be changed, and after that it is history. Goals from
 * before T42 have no week ({@code week_of} is null): their owner still finds them, and nothing else shows them.
 *
 * <p>Who sees what: goals, progress, comments and cheers are visible only to members of the same group for that
 * semester. Officers and Leadership Officers get no access through their role; they see a group only if they are
 * in it. Every method takes the signed-in member and checks group membership in the database before reading or
 * writing. Only a goal's owner can tick, edit or remove it.
 *
 * <p>"Only me" goals (T29, decision D21) are the exception: such a goal, with its ticks, photos and comments, is shown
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
  static final int MAX_BOXES = 14;
  private static final int MAX_GOALS_A_WEEK = 20;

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

  private LocalDate today() {
    return LocalDate.now(clock.withZone(CENTRAL));
  }

  /** Monday of the current week, Central Time. */
  private LocalDate thisMonday() {
    return today().with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
  }

  /** The member's own goal, if it can still change: one of this week's, not removed. Locks the row. */
  private Map<String, Object> ownGoalThisWeek(UUID member, UUID goal) {
    var row = ownGoal(member, goal);
    if (row.get("archived_at") != null) throw invalid("You removed this goal.");
    if (row.get("week_of") == null) throw invalid("This goal is from before weekly goals. Add it again for this week.");
    if (!((Date) row.get("week_of")).toLocalDate().equals(thisMonday())) throw invalid("That week is over, so its goals can't change.");
    return row;
  }

  private void addUpdate(UUID goal, UUID member, String kind, Integer delta, Integer box, String body) {
    db.update("INSERT INTO goal_updates (id, goal_id, member_id, body, kind, delta, box, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        UUID.randomUUID(), goal, member, body == null || body.isBlank() ? null : body.trim(), kind, delta, box, Timestamp.from(clock.instant()));
  }

  // ---------------------------------------------------------------- reading

  /**
   * One week's goals in a group, as a card shows them to a viewer: parameters are the viewer, the group, the week's
   * Monday and the viewer again. Removed goals are hidden from everyone, and Only me goals from everyone but their owner.
   * The line from g.unit to g.created_at is only for the previous frontend; it goes when RetiredGoals does.
   */
  private static final String GOALS = """
      SELECT g.id, g.member_id, m.display_name, g.title, g.kind, g.visibility, g.color, g.emoji, g.target,
             g.due_on::text AS due_on, g.completed_at, (g.member_id = ?) AS mine,
             g.unit, g.progress, g.progress AS week_progress, (g.progress > 0) AS has_logs, g.created_at,
             (SELECT string_agg(u.box::text, ',' ORDER BY u.box) FROM goal_updates u WHERE u.goal_id = g.id AND u.box IS NOT NULL) AS boxes,
             (SELECT count(*) FROM goal_photos p WHERE p.goal_id = g.id)::integer AS photo_count
      FROM personal_goals g JOIN member_public_identity m ON m.id = g.member_id
      WHERE g.group_id = ? AND g.week_of = ? AND g.archived_at IS NULL AND (g.visibility = 'GROUP' OR g.member_id = ?)
      """;

  /** Goals by member (alphabetical, D14), each in the order they were added, so a card never jumps when it's ticked. */
  private static final String GOALS_ORDER = " ORDER BY lower(m.display_name), g.member_id, g.created_at, g.id";

  /** Runs a GOALS query, with each goal's ticked boxes as a list of numbers. */
  private List<Map<String, Object>> goals(String sql, Object... parameters) {
    var rows = db.queryForList(sql, parameters);
    for (var row : rows) {
      String boxes = (String) row.get("boxes");
      row.put("boxes", boxes == null ? List.of() : Stream.of(boxes.split(",")).map(Integer::valueOf).toList());
    }
    return rows;
  }

  /**
   * Goal news as the feed shows it; the first parameter is the viewer. {@code ticked} marks a box ticked on a weekly
   * goal. A "Done by" goal's tick is left out, because its "completed" line says the same.
   */
  private static final String NEWS = """
      SELECT u.id, u.kind, u.body, u.delta, (u.box IS NOT NULL) AS ticked, u.created_at, u.member_id, m.display_name,
             m.has_photo, m.photo_revision,
             g.id AS goal_id, g.title AS goal_title, g.kind AS goal_kind, g.unit AS goal_unit, g.target AS goal_target, g.progress AS goal_progress,
             (SELECT count(*) FROM goal_cheers c WHERE c.update_id = u.id)::integer AS cheers,
             EXISTS (SELECT 1 FROM goal_cheers c WHERE c.update_id = u.id AND c.member_id = ?) AS cheered
      FROM goal_updates u
      JOIN personal_goals g ON g.id = u.goal_id
      JOIN member_public_identity m ON m.id = u.member_id
      WHERE g.archived_at IS NULL AND NOT (g.kind = 'DONE' AND u.box IS NOT NULL)
      """;

  /**
   * Last week's goals that "Copy last week's goals" would add: parameters are the member, the group and last week's
   * Monday. Leaves out goals already copied (also when the copy was renamed since, but not when it was removed) and
   * goals this week already has by title and kind.
   */
  private static final String TO_COPY = """
      FROM personal_goals g
      WHERE g.member_id = ? AND g.group_id = ? AND g.week_of = ? AND g.archived_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM personal_goals c WHERE c.copied_from = g.id AND c.archived_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM personal_goals c WHERE c.member_id = g.member_id AND c.group_id = g.group_id
                          AND c.week_of = g.week_of + 7 AND c.archived_at IS NULL AND c.kind = g.kind AND lower(c.title) = lower(g.title))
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
    LocalDate monday = thisMonday();
    result.put("weekOf", monday.toString());
    result.put("today", today().toString());
    result.put("goals", goals(GOALS + GOALS_ORDER, member, group, monday, member));
    result.put("copyable", db.queryForObject("SELECT count(*) " + TO_COPY, Integer.class, member, group, monday.minusWeeks(1)));
    // The feed is a group view: Only me goals stay out of it, for their owner too.
    result.put("feed", db.queryForList(NEWS + """
          AND g.group_id = ? AND g.visibility = 'GROUP'
        ORDER BY u.created_at DESC, u.id LIMIT ?""", member, group, FEED_LIMIT));
    return result;
  }

  /** Anyone outside the viewer's group, to the viewer: the same answer as a member who doesn't exist. */
  private static ApiException notATeammate() {
    return new ApiException(HttpStatus.NOT_FOUND, "MEMBER_NOT_FOUND", "This member isn't in your group.");
  }

  /**
   * A teammate's week (T31): who they are, their goals this week, and their latest update with its cheers. Only for
   * members of the same group that semester; no role unlocks it, and Only me goals never leave their owner. No points
   * or attendance.
   */
  public Map<String, Object> week(UUID viewer, UUID semester, UUID teammate) {
    UUID group = groupOf(viewer, semester);
    if (group == null) throw denied();
    if (!group.equals(groupOf(teammate, semester))) throw notATeammate();
    var result = new LinkedHashMap<String, Object>();
    result.put("member", db.queryForMap("SELECT id, display_name, has_photo, photo_revision FROM member_public_identity WHERE id = ?", teammate));
    result.put("goals", goals(GOALS + " AND g.member_id = ?" + GOALS_ORDER, viewer, group, thisMonday(), viewer, teammate));
    // Their own news on a goal the viewer may see, as the feed shows it; comments are conversation, not news.
    var latest = db.queryForList(NEWS + """
          AND g.group_id = ? AND g.member_id = ? AND u.member_id = ? AND u.kind <> 'COMMENT'
          AND (g.visibility = 'GROUP' OR g.member_id = ?)
        ORDER BY u.created_at DESC, u.id LIMIT 1""", viewer, group, teammate, teammate, viewer);
    result.put("latest", latest.isEmpty() ? null : latest.getFirst());
    return result;
  }

  /**
   * The member's own history: past weeks, newest first, with the boxes ticked out of all of them ("8 of 10 done"), and
   * the goals they set before weekly goals, which were never boxes and so are listed as they ended.
   */
  public Map<String, Object> history(UUID member, UUID semester) {
    UUID group = groupOf(member, semester);
    if (group == null) throw denied();
    var result = new LinkedHashMap<String, Object>();
    result.put("weeks", db.queryForList("""
        SELECT g.week_of::text AS week_of, sum(t.ticked)::integer AS done, sum(g.target)::integer AS total
        FROM personal_goals g
        CROSS JOIN LATERAL (SELECT count(*) AS ticked FROM goal_updates u WHERE u.goal_id = g.id AND u.box IS NOT NULL) t
        WHERE g.member_id = ? AND g.group_id = ? AND g.week_of < ? AND g.archived_at IS NULL
        GROUP BY g.week_of ORDER BY g.week_of DESC""", member, group, thisMonday()));
    result.put("earlier", db.queryForList("""
        SELECT g.id, g.title, g.kind, g.unit, g.visibility, g.emoji, g.target, g.progress, g.completed_at,
               (g.archived_at IS NOT NULL) AS archived, (SELECT count(*) FROM goal_photos p WHERE p.goal_id = g.id)::integer AS photo_count
        FROM personal_goals g
        WHERE g.member_id = ? AND g.group_id = ? AND g.week_of IS NULL ORDER BY g.created_at DESC, g.id""", member, group));
    return result;
  }

  // ---------------------------------------------------------------- goals

  private static final String VISIBILITIES = "GROUP|ONLY_ME";

  /**
   * A goal for this week.
   *
   * @param kind HABIT ("N times this week") or DONE ("Done by a day")
   * @param target how many times, 1 to 14; ignored for DONE, which has one box
   * @param dueDay the day it's due, 1 (Monday) to 7 (Sunday) of this week; required for DONE, ignored for HABIT. A
   *     weekday, not a date, so a phone with the wrong clock can't aim at another week
   * @param visibility GROUP (the default) or ONLY_ME
   * @param color optional: a profile color preset's key (ProfileAccents)
   * @param emoji optional: one emoji shown as the goal's icon
   * @param unit sent only by the previous frontend, whose goals aren't weekly: refused (RetiredGoals)
   */
  public record NewGoal(@NotBlank @Size(max = 160) String title, @NotNull @Pattern(regexp = "HABIT|DONE|COUNT") String kind,
      Integer target, Integer dueDay, @Pattern(regexp = VISIBILITIES) String visibility,
      @Size(max = 20) String color, @Size(max = 16) String emoji, String unit) {
    public NewGoal(String title, String kind, Integer target, Integer dueDay, String visibility, String color, String emoji) {
      this(title, kind, target, dueDay, visibility, color, emoji, null);
    }
  }

  private static int targetFor(String kind, Integer target) {
    if (kind.equals("DONE")) return 1;
    if (target == null || target < 1 || target > MAX_BOXES) throw invalid("Pick 1 to " + MAX_BOXES + " times this week.");
    return target;
  }

  private static LocalDate dueOnFor(String kind, Integer dueDay, LocalDate monday) {
    if (!kind.equals("DONE")) return null;
    if (dueDay == null || dueDay < 1 || dueDay > 7) throw invalid("Pick the day it's due, Monday to Sunday.");
    return monday.plusDays(dueDay - 1);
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

  /** The member's group, with their membership locked, so goals added at the same moment are counted one after the other. */
  private UUID groupToAddTo(UUID member, UUID semester) {
    var rows = db.queryForList("SELECT group_id FROM group_members WHERE member_id = ? AND semester_id = ? FOR UPDATE", UUID.class, member, semester);
    if (rows.isEmpty()) throw denied();
    return rows.getFirst();
  }

  /** How many more goals the member may add to a week. */
  private int roomIn(LocalDate monday, UUID member, UUID group) {
    int room = MAX_GOALS_A_WEEK - db.queryForObject(
        "SELECT count(*) FROM personal_goals WHERE member_id = ? AND group_id = ? AND week_of = ? AND archived_at IS NULL",
        Integer.class, member, group, monday);
    if (room <= 0) throw invalid("You have " + MAX_GOALS_A_WEEK + " goals this week. Remove one first.");
    return room;
  }

  @Transactional
  public UUID create(UUID member, UUID semester, NewGoal input) {
    if (input.unit() != null || input.kind().equals("COUNT")) throw RetiredGoals.updated();
    UUID group = groupToAddTo(member, semester);
    LocalDate monday = thisMonday();
    roomIn(monday, member, group);
    UUID id = UUID.randomUUID();
    db.update("""
        INSERT INTO personal_goals (id, group_id, member_id, week_of, title, kind, target, due_on, visibility, color, emoji, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        id, group, member, monday, input.title().trim(), input.kind(), targetFor(input.kind(), input.target()),
        dueOnFor(input.kind(), input.dueDay(), monday), input.visibility() == null ? "GROUP" : input.visibility(),
        colorFor(input.color()), emojiFor(input.emoji()), Timestamp.from(clock.instant()));
    addUpdate(id, member, "CREATED", null, null, null);
    return id;
  }

  /**
   * Copies last week's goals into this week with nothing ticked: title, kind, times, emoji, color, privacy and due
   * weekday. Pressing it again adds nothing. Copies are not announced in Activity: a whole group copying on a Monday
   * would push everything else out of it.
   *
   * @return how many were added
   */
  @Transactional
  public int copyLastWeek(UUID member, UUID semester) {
    UUID group = groupToAddTo(member, semester);
    LocalDate monday = thisMonday();
    var sources = db.queryForList("SELECT g.id " + TO_COPY + " ORDER BY g.created_at, g.id", UUID.class, member, group, monday.minusWeeks(1));
    if (sources.isEmpty()) return 0;
    int room = roomIn(monday, member, group);
    int copied = 0;
    for (UUID source : sources.subList(0, Math.min(room, sources.size()))) {
      // A microsecond apart, so they keep last week's order.
      copied += db.update("""
          INSERT INTO personal_goals (id, group_id, member_id, week_of, copied_from, title, kind, target, due_on, visibility, color, emoji, created_at)
          SELECT ?, group_id, member_id, week_of + 7, id, title, kind, target, due_on + 7, visibility, color, emoji, ?
          FROM personal_goals WHERE id = ?""",
          UUID.randomUUID(), Timestamp.from(clock.instant().plus(copied, ChronoUnit.MICROS)), source);
    }
    return copied;
  }

  /**
   * Ticks or unticks one box. Doing it twice is harmless. Every box ticked completes the goal; unticking one reopens
   * it and takes the tick, with its cheers, back out of Activity. A "Done by" goal can still be ticked after its day.
   */
  @Transactional
  public Map<String, Object> tick(UUID member, UUID goal, int box, boolean on) {
    var row = ownGoalThisWeek(member, goal);
    int target = ((Number) row.get("target")).intValue();
    if (box < 1 || box > target) throw invalid("This goal doesn't have that box.");
    int before = ticked(goal);
    if (on) {
      if (!db.queryForObject("SELECT EXISTS (SELECT 1 FROM goal_updates WHERE goal_id = ? AND box = ?)", Boolean.class, goal, box)) {
        addUpdate(goal, member, "PROGRESS", 1, box, null);
      }
    } else {
      removeUpdates("goal_id = ? AND box = ?", goal, box);
    }
    int done = ticked(goal);
    if (done != before) settle(member, goal, done, target);
    return Map.of("done", done, "completed", done >= target);
  }

  private int ticked(UUID goal) {
    return db.queryForObject("SELECT count(*) FROM goal_updates WHERE goal_id = ? AND box IS NOT NULL", Integer.class, goal);
  }

  /** Deletes some of a goal's own updates, with their cheers. */
  private void removeUpdates(String which, Object... parameters) {
    db.update("DELETE FROM goal_cheers WHERE update_id IN (SELECT id FROM goal_updates WHERE " + which + ")", parameters);
    db.update("DELETE FROM goal_updates WHERE " + which, parameters);
  }

  /** Brings a goal's count and "completed" in line with its boxes. */
  private void settle(UUID member, UUID goal, int done, int target) {
    boolean completed = done >= target;
    boolean was = db.queryForObject("SELECT completed_at IS NOT NULL FROM personal_goals WHERE id = ?", Boolean.class, goal);
    db.update("UPDATE personal_goals SET progress = ? WHERE id = ?", done, goal);
    if (completed == was) return;
    db.update("UPDATE personal_goals SET completed_at = ? WHERE id = ?", completed ? Timestamp.from(clock.instant()) : null, goal);
    if (completed) addUpdate(goal, member, "COMPLETED", null, null, null);
    else removeUpdates("goal_id = ? AND kind = 'COMPLETED'", goal);
  }

  /** Everything about a goal but its kind. {@code visibility} keeps its value when left out; an empty color or emoji removes it. */
  public record Edit(@NotBlank @Size(max = 160) String title, Integer target, Integer dueDay,
      @Pattern(regexp = VISIBILITIES) String visibility, @Size(max = 20) String color, @Size(max = 16) String emoji, String unit) {
    public Edit(String title, Integer target, Integer dueDay, String visibility, String color, String emoji) {
      this(title, target, dueDay, visibility, color, emoji, null);
    }
  }

  @Transactional
  public void edit(UUID member, UUID goal, Edit input) {
    if (input.unit() != null) throw RetiredGoals.updated();
    var row = ownGoalThisWeek(member, goal);
    String kind = (String) row.get("kind");
    int target = targetFor(kind, input.target());
    int done = ticked(goal);
    if (target < done) throw invalid("You've already ticked " + done + ". Untick a box first, or pick " + done + " or more.");
    db.update("UPDATE personal_goals SET title = ?, target = ?, due_on = ?, visibility = ?, color = ?, emoji = ? WHERE id = ?",
        input.title().trim(), target, dueOnFor(kind, input.dueDay(), thisMonday()),
        input.visibility() == null ? row.get("visibility") : input.visibility(), colorFor(input.color()), emojiFor(input.emoji()), goal);
    // With fewer boxes, ticks on the ones that are gone move to the first empty ones.
    for (int box : db.queryForList("SELECT box FROM goal_updates WHERE goal_id = ? AND box > ? ORDER BY box", Integer.class, goal, target)) {
      db.update("""
          UPDATE goal_updates SET box = (SELECT min(n) FROM generate_series(1, ?) n
                                          WHERE NOT EXISTS (SELECT 1 FROM goal_updates t WHERE t.goal_id = ? AND t.box = n))
          WHERE goal_id = ? AND box = ?""", target, goal, goal, box);
    }
    settle(member, goal, done, target);
  }

  /** Takes a goal out of this week, for its owner and the group. The row stays in the database. */
  @Transactional
  public void remove(UUID member, UUID goal) {
    ownGoalThisWeek(member, goal);
    db.update("UPDATE personal_goals SET archived_at = ? WHERE id = ?", Timestamp.from(clock.instant()), goal);
  }

  /** Makes any goal of the member's Only me, whatever its week: a past goal can't be edited, but it can still be hidden. */
  @Transactional
  public void hide(UUID member, UUID goal) {
    ownGoal(member, goal);
    db.update("UPDATE personal_goals SET visibility = 'ONLY_ME' WHERE id = ?", goal);
  }

  // ---------------------------------------------------------------- feed

  public record Comment(@NotBlank @Size(max = 1000) String body) {}

  /** Encouragement on anyone's goal in the group. */
  @Transactional
  public void comment(UUID member, UUID goal, Comment input) {
    var row = visibleGoal(member, goal, false);
    if (row.get("archived_at") != null) throw invalid("This goal was removed.");
    addUpdate(goal, member, "COMMENT", null, null, input.body());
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
