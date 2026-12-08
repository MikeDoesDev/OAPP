package org.orgpoints.points;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Semester pace for one category: a guide for members and officers, never an official standing.
 *
 * <p>"Expected by today" spreads the requirement evenly across the semester's dates. A member is
 * ON_TRACK at or above that line. Below it, they are AT_RISK when catching up needs more than
 * {@link #AT_RISK_RATE} times the normal weekly rate, or when fewer than {@link #FINAL_DAYS} days
 * remain; otherwise BEHIND. Today counts as time still available to earn points.
 */
public final class PacePolicy {
  private PacePolicy() {}

  /** Category requirements in display order. */
  public static final Map<String, Integer> REQUIREMENTS;
  static {
    var m = new LinkedHashMap<String, Integer>();
    m.put("Service", 6);
    m.put("Brotherhood", 3);
    m.put("Leadership", 4);
    REQUIREMENTS = Collections.unmodifiableMap(m);
  }

  static final double AT_RISK_RATE = 1.5;
  static final int FINAL_DAYS = 14;

  /**
   * @param status one of COMPLETE, ON_TRACK, BEHIND, AT_RISK, NOT_STARTED, ENDED_SHORT, NO_DATES
   * @param expectedByToday points an even pace would have reached by today (one decimal)
   * @param perWeekToCatchUp points per week needed from today to finish on time (one decimal)
   * @param daysLeft days from today until the semester's last day (0 on the last day and after)
   * @param dueOn the semester's last day, or null without dates
   */
  public record Pace(String status, double expectedByToday, double perWeekToCatchUp, int daysLeft, LocalDate dueOn) {}

  /** Earned/required totals with pace, as returned to members and officers. */
  public record Standing(int earned, int required, int remaining, Pace pace) {}

  public static Standing standing(int earned, int required, LocalDate start, LocalDate end, LocalDate today) {
    return new Standing(earned, required, Math.max(0, required - earned), pace(earned, required, start, end, today));
  }

  public static Pace pace(int earned, int required, LocalDate start, LocalDate end, LocalDate today) {
    if (start == null || end == null || end.isBefore(start)) return new Pace("NO_DATES", 0, 0, 0, null);
    int remaining = Math.max(0, required - earned);
    int daysLeft = (int) Math.max(0, ChronoUnit.DAYS.between(today, end));
    double totalDays = ChronoUnit.DAYS.between(start, end) + 1;
    double normalPerWeek = required / (totalDays / 7.0);

    if (remaining == 0) return new Pace("COMPLETE", round(required), 0, daysLeft, end);
    if (today.isBefore(start)) return new Pace("NOT_STARTED", 0, round(normalPerWeek), daysLeft, end);
    if (today.isAfter(end)) return new Pace("ENDED_SHORT", round(required), 0, 0, end);

    double elapsedDays = ChronoUnit.DAYS.between(start, today) + 1;
    double expected = required * elapsedDays / totalDays;
    double weeksLeft = (daysLeft + 1) / 7.0;
    double perWeek = remaining / weeksLeft;

    String status;
    if (earned >= expected - 1e-9) status = "ON_TRACK";
    else if (perWeek > normalPerWeek * AT_RISK_RATE || daysLeft < FINAL_DAYS) status = "AT_RISK";
    else status = "BEHIND";
    return new Pace(status, round(expected), round(perWeek), daysLeft, end);
  }

  private static double round(double value) {
    return Math.round(value * 10) / 10.0;
  }
}
