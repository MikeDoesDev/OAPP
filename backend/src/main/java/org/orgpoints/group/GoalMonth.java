package org.orgpoints.group;

import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.orgpoints.platform.ApiException;

/**
 * "My month": a member's own goals over one calendar month (docs/product-plan.md §7, decision D5). Owner only:
 * officers, Leadership Officers and group members never see it. Computed per request from the logs.
 *
 * <ul>
 *   <li>Month: a calendar month in Central Time. The current month is partial ("26 of 30 days").</li>
 *   <li>Week: Monday to Sunday, Central. A week belongs to the month that contains its Thursday, so each week counts
 *       once a year. Weeks that haven't started, or that ended before the goal existed, are left out.</li>
 *   <li>Target in force: the goal_targets row (V30) with the latest effective day on or before the week's Monday
 *       (habits) or the month's last day (counts). Changing a target never rewrites earlier weeks.</li>
 *   <li>A log counts on its logged_for day. A correction (negative amount) counts on the day it was made.</li>
 *   <li>Nothing logged is "nothing logged", never "failed". There is no combined score across goal kinds.</li>
 *   <li>A goal can be set on any day (T29): a part week (set after its Monday) counts only if it's on target, never as
 *       a miss.</li>
 *   <li>Amounts are in the goal's unit, as stored (tenths for miles; see {@link GoalUnit}).</li>
 * </ul>
 */
@Service
public class GoalMonth {
  static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  private final JdbcTemplate db;
  private final Clock clock;

  public GoalMonth(JdbcTemplate db, Clock clock) { this.db = db; this.clock = clock; }

  /** The ISO-style weeks (Monday starts) whose Thursday falls in the month. */
  static List<LocalDate> weekStarts(YearMonth month) {
    var weeks = new ArrayList<LocalDate>();
    LocalDate monday = month.atDay(1).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    for (; !monday.isAfter(month.atEndOfMonth()); monday = monday.plusWeeks(1)) {
      if (YearMonth.from(monday.plusDays(3)).equals(month)) weeks.add(monday);
    }
    return weeks;
  }

  /**
   * Whether a habit week counts toward "weeks on target" (and, later, streaks). A week on target always counts. A week
   * still in progress, or the part week a goal was set in (after its Monday), is never a miss: it counts once on target.
   */
  static boolean weekCounts(boolean onTarget, boolean inProgress, boolean partWeek) {
    return onTarget || (!inProgress && !partWeek);
  }

  public Map<String, Object> month(UUID member, YearMonth month) {
    LocalDate today = LocalDate.now(clock.withZone(CENTRAL));
    if (month.isAfter(YearMonth.from(today))) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_MONTH", "That month hasn't started yet.");
    LocalDate first = month.atDay(1), last = month.atEndOfMonth();
    boolean partial = month.equals(YearMonth.from(today));
    var goals = db.queryForList("""
        SELECT id, title, kind, unit, color, emoji, target, (created_at AT TIME ZONE 'America/Chicago')::date AS created_on,
          (completed_at AT TIME ZONE 'America/Chicago')::date AS completed_on, (archived_at AT TIME ZONE 'America/Chicago')::date AS archived_on
        FROM personal_goals WHERE member_id=? AND (created_at AT TIME ZONE 'America/Chicago')::date <= ?
          AND (archived_at IS NULL OR (archived_at AT TIME ZONE 'America/Chicago')::date >= ?)
        ORDER BY kind, lower(title), id""", member, java.sql.Date.valueOf(last), java.sql.Date.valueOf(first));
    var out = new ArrayList<Map<String, Object>>();
    int completed = 0, weeksOnTarget = 0, weeksCounted = 0;
    String steadiest = null;
    double steadiestShare = -1;
    int habits = 0;
    for (var g : goals) {
      UUID id = (UUID) g.get("id");
      String kind = (String) g.get("kind");
      LocalDate created = ((java.sql.Date) g.get("created_on")).toLocalDate();
      LocalDate completedOn = g.get("completed_on") == null ? null : ((java.sql.Date) g.get("completed_on")).toLocalDate();
      var row = new LinkedHashMap<String, Object>();
      row.put("id", id);
      row.put("title", g.get("title"));
      row.put("kind", kind);
      row.put("unit", g.get("unit"));
      row.put("color", g.get("color"));
      row.put("emoji", g.get("emoji"));
      row.put("startedThisMonth", !created.isBefore(first));
      if (completedOn != null && !completedOn.isBefore(first) && !completedOn.isAfter(last)) { completed++; row.put("completedThisMonth", true); }
      switch (kind) {
        case "DONE" -> row.put("status", completedOn == null ? "OPEN" : completedOn.isBefore(first) ? "DONE_EARLIER" : completedOn.isAfter(last) ? "OPEN" : "DONE_THIS_MONTH");
        case "COUNT" -> {
          row.put("logged", sum(id, first, last));
          row.put("cumulative", sum(id, LocalDate.of(1970, 1, 1), last));
          row.put("target", targetOn(id, last, (Integer) g.get("target")));
          var weekly = new ArrayList<Map<String, Object>>();
          for (LocalDate monday : weekStarts(month)) {
            if (monday.isAfter(today) || monday.plusDays(6).isBefore(created)) continue;
            weekly.add(Map.of("weekOf", monday.toString(), "logged", sum(id, monday, monday.plusDays(6))));
          }
          row.put("weeks", weekly);
        }
        case "HABIT" -> {
          habits++;
          var weeks = new ArrayList<Map<String, Object>>();
          int hit = 0, counted = 0;
          for (LocalDate monday : weekStarts(month)) {
            if (monday.isAfter(today) || monday.plusDays(6).isBefore(created)) continue;
            int logged = sum(id, monday, monday.plusDays(6));
            Integer target = targetOn(id, monday, (Integer) g.get("target"));
            boolean onTarget = target != null && logged >= target;
            boolean inProgress = !monday.plusDays(6).isBefore(today);
            boolean partWeek = created.isAfter(monday); // set after its Monday
            var w = new LinkedHashMap<String, Object>();
            w.put("weekOf", monday.toString());
            w.put("logged", logged);
            w.put("target", target);
            w.put("onTarget", onTarget);
            w.put("inProgress", inProgress);
            w.put("partWeek", partWeek);
            weeks.add(w);
            if (weekCounts(onTarget, inProgress, partWeek)) counted++;
            if (onTarget) hit++;
          }
          row.put("weeks", weeks);
          row.put("weeksOnTarget", hit);
          row.put("weeksCounted", counted);
          weeksOnTarget += hit;
          weeksCounted += counted;
          if (counted > 0 && (double) hit / counted > steadiestShare) { steadiestShare = (double) hit / counted; steadiest = (String) g.get("title"); }
        }
        default -> { }
      }
      out.add(row);
    }
    var result = new LinkedHashMap<String, Object>();
    result.put("month", month.toString());
    result.put("partial", partial);
    result.put("daysSoFar", partial ? today.getDayOfMonth() : month.lengthOfMonth());
    result.put("daysInMonth", month.lengthOfMonth());
    result.put("goals", out);
    var summary = new LinkedHashMap<String, Object>();
    summary.put("completed", completed);
    summary.put("habitWeeksOnTarget", weeksOnTarget);
    summary.put("habitWeeksCounted", weeksCounted);
    summary.put("steadiestHabit", habits >= 2 ? steadiest : null);
    result.put("summary", summary);
    return result;
  }

  /** Amounts logged for days in [from, to]. Comments carry no amount. */
  private int sum(UUID goal, LocalDate from, LocalDate to) {
    Integer n = db.queryForObject("SELECT COALESCE(sum(delta),0) FROM goal_updates WHERE goal_id=? AND kind='PROGRESS' AND logged_for BETWEEN ? AND ?",
        Integer.class, goal, java.sql.Date.valueOf(from), java.sql.Date.valueOf(to));
    return n == null ? 0 : n;
  }

  /** The target that applied on {@code day}; before the first recorded change, the earliest one. */
  private Integer targetOn(UUID goal, LocalDate day, Integer fallback) {
    var rows = db.queryForList("SELECT target FROM goal_targets WHERE goal_id=? AND effective_from<=? ORDER BY effective_from DESC LIMIT 1",
        Integer.class, goal, java.sql.Date.valueOf(day));
    if (!rows.isEmpty()) return rows.getFirst();
    var earliest = db.queryForList("SELECT target FROM goal_targets WHERE goal_id=? ORDER BY effective_from LIMIT 1", Integer.class, goal);
    return earliest.isEmpty() ? fallback : earliest.getFirst();
  }
}
