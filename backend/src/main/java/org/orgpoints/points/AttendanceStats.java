package org.orgpoints.points;

import java.util.List;

/**
 * Attendance summary for one member (docs/superpowers/specs/2026-12-02-progress-events-gd-design.md, Phase 1).
 *
 * <ul>
 *   <li>Streak: consecutive ATTENDED mandatory events counting back from the latest. EXCUSED and WAITING events are
 *       skipped (they neither break nor extend it); anything else (MISSED, CREDIT_REMOVED) ends it. The longest
 *       streak is the best such run anywhere in the list (the semester recap shows it).</li>
 *   <li>Rate and recent: the last {@value #WINDOW} mandatory events (oldest first) and the share attended,
 *       excluding excused and waiting ones.</li>
 *   <li>Semester: every held event with check-in this semester; late counts as attended; excused and waiting are
 *       left out of the count.</li>
 * </ul>
 */
public final class AttendanceStats {
  private AttendanceStats() {}

  static final int WINDOW = 8;

  public record Summary(int held, int attended, int excused, int unexcused, int streak, int longestStreak,
                        Integer ratePercent, List<String> recent) {}

  public record Semester(int counted, int attended, Integer percent, boolean high) {}

  private static boolean skipped(String s) { return s.equals("EXCUSED") || s.equals("WAITING"); }

  private static boolean attended(String s) { return s.equals("ATTENDED") || s.equals("LATE"); }

  public static Summary of(List<String> endedMandatoryOldestFirst) {
    List<String> all = endedMandatoryOldestFirst;
    int attended = 0, excused = 0, unexcused = 0;
    for (String s : all) {
      switch (s) {
        case "ATTENDED" -> attended++;
        case "EXCUSED" -> excused++;
        case "MISSED" -> unexcused++;
        default -> { }
      }
    }
    int streak = 0;
    for (int i = all.size() - 1; i >= 0; i--) {
      String s = all.get(i);
      if (s.equals("ATTENDED")) streak++;
      else if (!skipped(s)) break;
    }
    int longest = 0, run = 0;
    for (String s : all) {
      if (s.equals("ATTENDED")) longest = Math.max(longest, ++run);
      else if (!skipped(s)) run = 0;
    }
    List<String> recent = List.copyOf(all.subList(Math.max(0, all.size() - WINDOW), all.size()));
    long countable = recent.stream().filter(s -> !skipped(s)).count();
    long attendedRecent = recent.stream().filter(s -> s.equals("ATTENDED")).count();
    Integer rate = countable == 0 ? null : (int) Math.round(100.0 * attendedRecent / countable);
    return new Summary(all.size(), attended, excused, unexcused, streak, longest, rate, recent);
  }

  /** Every held event with check-in this semester (any order). {@code highPercent}: the High attendance bar. */
  public static Semester semester(List<String> endedEvents, int highPercent) {
    int counted = 0, attended = 0;
    for (String s : endedEvents) {
      if (skipped(s)) continue;
      counted++;
      if (attended(s)) attended++;
    }
    Integer percent = counted == 0 ? null : (int) Math.round(100.0 * attended / counted);
    return new Semester(counted, attended, percent, percent != null && percent >= highPercent);
  }
}
