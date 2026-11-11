package org.orgpoints;

import java.util.ArrayList;
import java.util.List;

/**
 * Mandatory-event attendance summary for one member, from their ended mandatory events (oldest first).
 *
 * <ul>
 *   <li>Streak: consecutive ATTENDED events counting back from the most recent. EXCUSED events are skipped
 *       (they neither break nor extend it); anything else (MISSED, CREDIT_REMOVED) ends it.</li>
 *   <li>Rate: attended out of the last {@value #WINDOW} mandatory events, excluding excused ones.</li>
 *   <li>lastTen: those statuses oldest to newest, for a small visual history.</li>
 * </ul>
 */
public final class AttendanceStats {
  private AttendanceStats() {}

  static final int WINDOW = 10;

  public record Summary(int held, int attended, int excused, int unexcused, int streak,
                        Integer ratePercent, List<String> lastTen) {}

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
      else if (!s.equals("EXCUSED")) break;
    }

    List<String> lastTen = new ArrayList<>(all.subList(Math.max(0, all.size() - WINDOW), all.size()));
    long countable = lastTen.stream().filter(s -> !s.equals("EXCUSED")).count();
    long attendedRecent = lastTen.stream().filter(s -> s.equals("ATTENDED")).count();
    Integer rate = countable == 0 ? null : (int) Math.round(100.0 * attendedRecent / countable);

    return new Summary(all.size(), attended, excused, unexcused, streak, rate, List.copyOf(lastTen));
  }
}
