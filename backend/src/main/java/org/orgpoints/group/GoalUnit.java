package org.orgpoints.group;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.Locale;

/**
 * What a goal counts (T29). Amounts are stored as whole numbers in the unit's smallest step: tenths for miles, so a
 * 3.1-mile run is 31; one for the others. The frontend has the same list and wording in
 * {@code frontend/src/lib/units.ts}; change both together.
 */
public enum GoalUnit {
  TIMES(1, "time", "times", 50),
  MINUTES(1, "min", "min", 5000),
  MILES(10, "mi", "mi", 1000),
  PAGES(1, "page", "pages", 5000);

  /** Stored amounts per whole unit. */
  public final int scale;
  private final String one;
  private final String many;
  /** The largest weekly habit target, in stored amounts: 50 times, 5,000 minutes, 100 miles, 5,000 pages. */
  public final int weeklyMax;

  GoalUnit(int scale, String one, String many, int weeklyMax) {
    this.scale = scale;
    this.one = one;
    this.many = many;
    this.weeklyMax = weeklyMax;
  }

  /** The stored value, or TIMES when there is none (goals made before units). */
  public static GoalUnit of(String stored) {
    return stored == null ? TIMES : valueOf(stored);
  }

  /** A stored amount in words: "1 time", "15 min", "2.5 mi", "5,000 pages". */
  public String format(int amount) {
    BigDecimal value = BigDecimal.valueOf(amount, scale == 10 ? 1 : 0);
    NumberFormat number = NumberFormat.getNumberInstance(Locale.US);
    number.setMaximumFractionDigits(1);
    return number.format(value) + " " + (value.abs().compareTo(BigDecimal.ONE) == 0 ? one : many);
  }
}
