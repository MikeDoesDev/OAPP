package org.orgpoints.group;

import java.sql.Date;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.orgpoints.platform.ApiException;

/**
 * The goal tracker (T32, docs/plan-wave-6.md): one member's goals over a semester, day by day, for the Day, Month and
 * Semester views of their tracker cards. One answer serves all three views. It replaces "My month" and keeps its
 * rules, which live here now:
 *
 * <ul>
 *   <li>Week: Monday to Sunday, Central Time. A log counts on its {@code logged_for} day; a correction (negative
 *       amount) counts on the day it was made.</li>
 *   <li>Target in force: the {@code goal_targets} row (V30) with the latest effective day on or before the week's
 *       Monday; before the first recorded change, the earliest. Changing a target never rewrites earlier weeks.</li>
 *   <li>A week still in progress, or the part week a goal was set in (after its Monday), is never a miss: it counts
 *       once it's on target ({@link #weekCounts}). Nothing logged is "nothing logged", never "failed", and there is no
 *       combined score across goals.</li>
 *   <li>Streaks count weeks in a row (section 2.7): a habit's weeks on target, a count goal's weeks with something
 *       logged. A week that isn't a miss by the rule above never breaks one.</li>
 *   <li>Shading (how strongly a day's dot is filled): see {@link #shade}.</li>
 * </ul>
 *
 * <p>Who may look: the member themselves, or a teammate in the same group that semester, checked here for every read.
 * Officers get nothing through their role. Only me goals are left out for anyone but their owner, and alumni get no
 * goals at all (D6d; {@code AlumniGate} turns them away first).
 */
@Service
public class GoalTracker {
  static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  /** A day's dot: nothing logged, some, or a lot (or simply "logged", for goals that count times). */
  static final int NONE = 0, SOME = 1, FULL = 2;

  private final JdbcTemplate db;
  private final Clock clock;

  public GoalTracker(JdbcTemplate db, Clock clock) {
    this.db = db;
    this.clock = clock;
  }

  /** One week of a goal. {@code kept}: on target for a habit, anything logged for a count goal. */
  record Week(LocalDate monday, int logged, Integer target, boolean kept, boolean inProgress, boolean partWeek) {}

  /**
   * Whether a habit week counts toward "weeks on target" (and so can break a streak). A week on target always counts.
   * A week still in progress, or the part week a goal was set in (after its Monday), is never a miss: it counts once on
   * target.
   */
  static boolean weekCounts(boolean onTarget, boolean inProgress, boolean partWeek) {
    return onTarget || (!inProgress && !partWeek);
  }

  /** Weeks in a row, counting back from the latest: kept weeks add one, weeks that aren't a miss are passed over. */
  static int streak(List<Week> weeks) {
    int streak = 0;
    for (int i = weeks.size() - 1; i >= 0; i--) {
      var w = weeks.get(i);
      if (w.kept()) streak++;
      else if (weekCounts(false, w.inProgress(), w.partWeek())) break;
    }
    return streak;
  }

  /**
   * How strongly a day's dot is filled. Goals that count times are filled on any day with a log. Goals in minutes,
   * miles or pages show three steps by the share of the week's target the day brought: none, some, or a lot (a quarter
   * of the week's target or more). Without a target, any amount fills the dot. A "do it once" goal has one dot, on the
   * day it was done (see {@link #tracker}).
   */
  static int shade(GoalUnit unit, int amount, Integer weekTarget) {
    if (amount <= 0) return NONE;
    if (unit == GoalUnit.TIMES || weekTarget == null || weekTarget <= 0) return FULL;
    return amount * 4 >= weekTarget ? FULL : SOME;
  }

  /**
   * A count goal's share for one week: its target spread evenly over the weeks from the one it was set in to the one
   * it's due in (or the semester's last), so a day's shade means the same for "Read 300 pages" as for a weekly habit.
   */
  static Integer weeklyShare(Integer target, LocalDate created, LocalDate until) {
    if (target == null) return null;
    long weeks = ChronoUnit.WEEKS.between(monday(created), monday(until.isBefore(created) ? created : until)) + 1;
    return (int) Math.ceil((double) target / weeks);
  }

  /** The target that applied on {@code day}; before the first recorded change, the earliest; with no history, the goal's own. */
  static Integer targetOn(TreeMap<LocalDate, Integer> history, LocalDate day, Integer fallback) {
    if (history == null || history.isEmpty()) return fallback;
    var entry = history.floorEntry(day);
    return entry != null ? entry.getValue() : history.firstEntry().getValue();
  }

  static LocalDate monday(LocalDate day) {
    return day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
  }

  private static ApiException denied() {
    return new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "This content is restricted to your group.");
  }

  /** Anyone outside the viewer's group: the same answer as a member who doesn't exist, as a teammate's week gives. */
  private static ApiException notATeammate() {
    return new ApiException(HttpStatus.NOT_FOUND, "MEMBER_NOT_FOUND", "This member isn't in your group.");
  }

  private UUID groupOf(UUID member, UUID semester) {
    var rows = db.queryForList("SELECT group_id FROM group_members WHERE member_id = ? AND semester_id = ?", UUID.class, member, semester);
    return rows.isEmpty() ? null : rows.getFirst();
  }

  private static LocalDate date(Object value) {
    return value == null ? null : ((Date) value).toLocalDate();
  }

  /**
   * A member's tracker for a semester, as {@code viewer} may see it.
   *
   * @param member whose goals; the viewer themselves, or a teammate in the same group that semester
   */
  public Map<String, Object> tracker(UUID viewer, UUID semester, UUID member) {
    // Alumni never see goals (D6d). AlumniGate stops them at the door; this holds even if a route slips past it.
    if (!Boolean.TRUE.equals(db.queryForObject("SELECT active FROM members WHERE id = ?", Boolean.class, viewer))) throw denied();
    UUID group = groupOf(viewer, semester);
    if (group == null) throw denied();
    if (!group.equals(groupOf(member, semester))) throw notATeammate();

    LocalDate today = LocalDate.now(clock.withZone(CENTRAL));
    var term = db.queryForMap("SELECT starts_on, ends_on FROM semesters WHERE id = ?", semester);
    // The same goals the Group tab shows: not archived, and Only me goals for their owner only.
    String visible = " WHERE g.member_id = ? AND g.group_id = ? AND g.archived_at IS NULL AND (g.visibility = 'GROUP' OR g.member_id = ?)";
    var goals = db.queryForList("""
        SELECT g.id, g.title, g.kind, g.unit, g.visibility, g.color, g.emoji, g.target, g.progress, g.due_on,
               (g.created_at AT TIME ZONE 'America/Chicago')::date AS created_on,
               (g.completed_at AT TIME ZONE 'America/Chicago')::date AS completed_on,
               (SELECT count(*) FROM goal_photos p WHERE p.goal_id = g.id)::integer AS photo_count
        FROM personal_goals g""" + visible
        + " ORDER BY (g.completed_at IS NOT NULL), g.created_at DESC", member, group, viewer);
    var amounts = new HashMap<UUID, TreeMap<LocalDate, Integer>>();
    db.query("SELECT u.goal_id, u.logged_for, sum(u.delta)::integer FROM goal_updates u JOIN personal_goals g ON g.id = u.goal_id"
        + visible + " AND u.kind = 'PROGRESS' GROUP BY u.goal_id, u.logged_for",
        rs -> { amounts.computeIfAbsent(rs.getObject(1, UUID.class), k -> new TreeMap<>()).put(rs.getDate(2).toLocalDate(), rs.getInt(3)); },
        member, group, viewer);
    var targets = new HashMap<UUID, TreeMap<LocalDate, Integer>>();
    db.query("SELECT t.goal_id, t.effective_from, t.target FROM goal_targets t JOIN personal_goals g ON g.id = t.goal_id"
        + visible,
        rs -> { targets.computeIfAbsent(rs.getObject(1, UUID.class), k -> new TreeMap<>()).put(rs.getDate(2).toLocalDate(), (Integer) rs.getObject(3)); },
        member, group, viewer);

    // The semester's dates; a semester without them runs from its first goal to today.
    LocalDate first = date(term.get("starts_on"));
    if (first == null) first = goals.stream().map(g -> date(g.get("created_on"))).min(LocalDate::compareTo).orElse(today);
    LocalDate last = date(term.get("ends_on"));
    if (last == null || last.isBefore(first)) last = today.isBefore(first) ? first : today;

    var out = new ArrayList<Map<String, Object>>();
    for (var g : goals) {
      UUID id = (UUID) g.get("id");
      String kind = (String) g.get("kind");
      GoalUnit unit = GoalUnit.of((String) g.get("unit"));
      Integer target = (Integer) g.get("target");
      LocalDate created = date(g.get("created_on"));
      LocalDate completed = date(g.get("completed_on"));
      var logs = amounts.getOrDefault(id, new TreeMap<>());
      Integer share = kind.equals("COUNT") ? weeklyShare(target, created, g.get("due_on") == null ? last : date(g.get("due_on"))) : null;

      // Weeks from the semester's first (or the goal's, if later) up to this one, and none that haven't started.
      var weeks = new ArrayList<Week>();
      if (!kind.equals("DONE")) {
        for (LocalDate mon = monday(first.isAfter(created) ? first : created); !mon.isAfter(today) && !mon.isAfter(last); mon = mon.plusWeeks(1)) {
          int logged = logs.subMap(mon, true, mon.plusDays(6), true).values().stream().mapToInt(Integer::intValue).sum();
          Integer weekTarget = kind.equals("HABIT") ? targetOn(targets.get(id), mon, target) : share;
          boolean kept = kind.equals("HABIT") ? weekTarget != null && logged >= weekTarget : logged > 0;
          weeks.add(new Week(mon, logged, weekTarget, kept, !mon.plusDays(6).isBefore(today), created.isAfter(mon)));
        }
      }
      var byMonday = new HashMap<LocalDate, Week>();
      weeks.forEach(w -> byMonday.put(w.monday(), w));

      // Each day with something logged: its amount and shade. A "do it once" goal has one full dot, on its done day.
      var days = new TreeMap<String, Map<String, Object>>();
      if (kind.equals("DONE")) {
        if (completed != null) days.put(completed.toString(), Map.of("amount", 1, "shade", FULL));
      } else {
        logs.forEach((day, amount) -> {
          var week = byMonday.get(monday(day));
          int level = shade(unit, amount, week == null ? (kind.equals("HABIT") ? targetOn(targets.get(id), monday(day), target) : share) : week.target());
          if (amount != 0) days.put(day.toString(), Map.of("amount", amount, "shade", level));
        });
      }

      var row = new LinkedHashMap<String, Object>();
      row.put("id", id);
      row.put("title", g.get("title"));
      row.put("kind", kind);
      row.put("unit", unit.name());
      row.put("visibility", g.get("visibility"));
      row.put("color", g.get("color"));
      row.put("emoji", g.get("emoji"));
      row.put("target", target);
      row.put("progress", g.get("progress"));
      row.put("dueOn", g.get("due_on") == null ? null : date(g.get("due_on")).toString());
      row.put("createdOn", created.toString());
      row.put("completedOn", completed == null ? null : completed.toString());
      row.put("photoCount", g.get("photo_count"));
      row.put("streak", kind.equals("DONE") ? 0 : streak(weeks));
      if (kind.equals("HABIT")) {
        row.put("weeksOnTarget", (int) weeks.stream().filter(Week::kept).count());
        row.put("weeksCounted", (int) weeks.stream().filter(w -> weekCounts(w.kept(), w.inProgress(), w.partWeek())).count());
      }
      row.put("weeks", weeks.stream().map(w -> {
        var week = new LinkedHashMap<String, Object>();
        week.put("weekOf", w.monday().toString());
        week.put("logged", w.logged());
        week.put("target", w.target());
        week.put("kept", w.kept());
        week.put("inProgress", w.inProgress());
        week.put("partWeek", w.partWeek());
        return week;
      }).toList());
      row.put("days", days);
      out.add(row);
    }

    var result = new LinkedHashMap<String, Object>();
    result.put("member", member);
    result.put("mine", member.equals(viewer));
    result.put("startsOn", first.toString());
    result.put("endsOn", last.toString());
    result.put("today", today.toString());
    result.put("goals", out);
    return result;
  }
}
