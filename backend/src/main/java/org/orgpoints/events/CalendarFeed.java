package org.orgpoints.events;

import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

/**
 * Reads an iCalendar (.ics) file, such as a Google Calendar's iCal address, into calendar import items.
 *
 * <p>Repeating events are expanded into one item per occurrence, named the way Google names them, so a sync matches
 * events already imported from Google: a one-off event is its UID without "@google.com"; an occurrence is
 * {@code <id>_<original start>}, where the start is {@code yyyyMMdd'T'HHmmss'Z'} in UTC, or {@code yyyyMMdd} for an
 * all-day event. A changed occurrence (RECURRENCE-ID) replaces the one it changes; a cancelled one is left out.
 *
 * <p>Supported repeat rules: DAILY, WEEKLY, MONTHLY and YEARLY with INTERVAL, COUNT, UNTIL, BYDAY (with an ordinal
 * for monthly and yearly, e.g. 1TU or -1FR), BYMONTHDAY, BYMONTH and WKST, plus EXDATE. A series using anything else
 * is skipped and counted, never guessed. Occurrences stop at {@code horizon}.
 */
final class CalendarFeed {
  private CalendarFeed() {}

  static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  private static final DateTimeFormatter UTC_KEY = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
  private static final DateTimeFormatter DATE_KEY = DateTimeFormatter.BASIC_ISO_DATE;
  private static final int MAX_OCCURRENCES = 1000;

  record Parsed(List<CalendarImport.Item> items, int skippedSeries, String calendarName) {}

  /** One property line: NAME;PARAM=V:value. */
  record Prop(String name, Map<String, String> params, String value) {}

  /** A point in time from DTSTART and friends: a timed instant in a zone, or an all-day date. */
  record When(LocalDateTime local, ZoneId zone, boolean allDay) {
    Instant instant() {
      return local.atZone(zone).toInstant();
    }

    String key() {
      return allDay ? DATE_KEY.format(local.toLocalDate()) : UTC_KEY.format(instant());
    }
  }

  static Parsed parse(String ics, Instant horizon) {
    var events = new ArrayList<Map<String, List<Prop>>>();
    String calendarName = null;
    Map<String, List<Prop>> current = null;
    int depth = 0; // nested blocks inside a VEVENT (VALARM) are ignored
    for (String line : unfold(ics)) {
      if (line.isEmpty()) continue;
      Prop p = prop(line);
      if (p == null) continue;
      if (p.name().equals("BEGIN")) {
        if (current != null) depth++;
        else if (p.value().equalsIgnoreCase("VEVENT")) current = new LinkedHashMap<>();
        continue;
      }
      if (p.name().equals("END")) {
        if (current != null && depth > 0) depth--;
        else if (current != null && p.value().equalsIgnoreCase("VEVENT")) {
          events.add(current);
          current = null;
        }
        continue;
      }
      if (current != null && depth == 0) current.computeIfAbsent(p.name(), k -> new ArrayList<>()).add(p);
      else if (current == null && p.name().equals("X-WR-CALNAME")) calendarName = text(p.value());
    }

    // Changed or cancelled occurrences, by series and the occurrence they replace.
    var overrides = new HashMap<String, Map<String, Map<String, List<Prop>>>>();
    var masters = new ArrayList<Map<String, List<Prop>>>();
    for (var e : events) {
      if (first(e, "UID") == null || first(e, "DTSTART") == null) continue;
      Prop rid = first(e, "RECURRENCE-ID");
      if (rid == null) masters.add(e);
      else overrides.computeIfAbsent(first(e, "UID").value(), k -> new HashMap<>()).put(when(rid).key(), e);
    }

    var items = new ArrayList<CalendarImport.Item>();
    int skipped = 0;
    var seen = new java.util.HashSet<String>();
    for (var e : masters) {
      String uid = first(e, "UID").value();
      String id = googleId(uid);
      Prop rrule = first(e, "RRULE");
      if (rrule == null) {
        if (!cancelled(e)) add(items, seen, id, e);
        continue;
      }
      // "This and following" edits in Google start a new series named <id>_R<date>; its occurrences keep the original id.
      String seriesId = id.replaceFirst("_R\\d{8}(T\\d{6})?$", "");
      When start = when(first(e, "DTSTART"));
      List<When> occurrences;
      try {
        occurrences = expand(start, rrule.value(), horizon);
      } catch (IllegalArgumentException unsupported) {
        skipped++;
        continue;
      }
      var excluded = new java.util.HashSet<String>();
      for (Prop ex : e.getOrDefault("EXDATE", List.of())) {
        for (String v : ex.value().split(",")) excluded.add(when(new Prop("EXDATE", ex.params(), v)).key());
      }
      var changed = overrides.getOrDefault(uid, Map.of());
      Duration length = length(e, start);
      for (When o : occurrences) {
        String key = o.key();
        if (excluded.contains(key)) continue;
        var override = changed.get(key);
        if (override != null) {
          if (!cancelled(override)) add(items, seen, seriesId + "_" + key, override);
          continue;
        }
        Instant s = o.allDay() ? o.local().toLocalDate().atStartOfDay(CENTRAL).toInstant() : o.instant();
        Instant end = o.allDay()
            ? o.local().toLocalDate().plusDays(Math.max(1, length.toDays())).atStartOfDay(CENTRAL).toInstant()
            : s.plus(length);
        items.add(new CalendarImport.Item(seriesId + "_" + key, title(e), s, end, o.allDay(), location(e)));
        seen.add(seriesId + "_" + key);
      }
      // A changed occurrence moved outside the rule (or past the horizon of the rule) still counts.
      for (var entry : changed.entrySet()) {
        String key = entry.getKey();
        if (!seen.contains(seriesId + "_" + key) && !excluded.contains(key) && !cancelled(entry.getValue())
            && when(first(entry.getValue(), "DTSTART")).instant().isBefore(horizon)) {
          add(items, seen, seriesId + "_" + key, entry.getValue());
        }
      }
    }
    return new Parsed(items, skipped, calendarName);
  }

  private static void add(List<CalendarImport.Item> items, Set<String> seen, String id, Map<String, List<Prop>> e) {
    if (!seen.add(id)) return;
    When start = when(first(e, "DTSTART"));
    Duration length = length(e, start);
    Instant s = start.allDay() ? start.local().toLocalDate().atStartOfDay(CENTRAL).toInstant() : start.instant();
    Instant end = start.allDay()
        ? start.local().toLocalDate().plusDays(Math.max(1, length.toDays())).atStartOfDay(CENTRAL).toInstant()
        : s.plus(length);
    items.add(new CalendarImport.Item(id, title(e), s, end, start.allDay(), location(e)));
  }

  /** How long the event lasts: DTEND minus DTSTART, else DURATION, else a day (all-day) or nothing. */
  private static Duration length(Map<String, List<Prop>> e, When start) {
    Prop end = first(e, "DTEND");
    if (end != null) {
      When w = when(end);
      if (start.allDay()) return Duration.ofDays(ChronoUnit.DAYS.between(start.local().toLocalDate(), w.local().toLocalDate()));
      return Duration.between(start.instant(), w.instant());
    }
    Prop duration = first(e, "DURATION");
    if (duration != null) {
      try {
        return Duration.parse(duration.value().replace("P0D", "PT0S").replaceFirst("^P(\\d+)W$", "P$1D").replaceFirst("^P(\\d+)D$", "P$1DT0S"));
      } catch (RuntimeException ignored) {
        // fall through to the default
      }
    }
    return start.allDay() ? Duration.ofDays(1) : Duration.ZERO;
  }

  private static boolean cancelled(Map<String, List<Prop>> e) {
    Prop status = first(e, "STATUS");
    return status != null && status.value().equalsIgnoreCase("CANCELLED");
  }

  private static String title(Map<String, List<Prop>> e) {
    Prop p = first(e, "SUMMARY");
    return p == null ? null : text(p.value());
  }

  private static String location(Map<String, List<Prop>> e) {
    Prop p = first(e, "LOCATION");
    return p == null ? null : text(p.value());
  }

  static String googleId(String uid) {
    return uid.endsWith("@google.com") ? uid.substring(0, uid.length() - "@google.com".length()) : uid;
  }

  private static Prop first(Map<String, List<Prop>> e, String name) {
    var list = e.get(name);
    return list == null || list.isEmpty() ? null : list.getFirst();
  }

  /** Joins folded lines (a line starting with a space or tab continues the one before). */
  static List<String> unfold(String ics) {
    var out = new ArrayList<String>();
    for (String raw : ics.split("\r\n|\n|\r", -1)) {
      if (!raw.isEmpty() && (raw.charAt(0) == ' ' || raw.charAt(0) == '\t') && !out.isEmpty()) {
        out.set(out.size() - 1, out.getLast() + raw.substring(1));
      } else {
        out.add(raw);
      }
    }
    return out;
  }

  static Prop prop(String line) {
    // The value starts after the first colon that isn't inside a quoted parameter.
    boolean quoted = false;
    int colon = -1;
    for (int i = 0; i < line.length(); i++) {
      char c = line.charAt(i);
      if (c == '"') quoted = !quoted;
      else if (c == ':' && !quoted) {
        colon = i;
        break;
      }
    }
    if (colon < 0) return null;
    String[] head = line.substring(0, colon).split(";");
    var params = new HashMap<String, String>();
    for (int i = 1; i < head.length; i++) {
      int eq = head[i].indexOf('=');
      if (eq > 0) params.put(head[i].substring(0, eq).toUpperCase(), head[i].substring(eq + 1).replace("\"", ""));
    }
    return new Prop(head[0].toUpperCase(), params, line.substring(colon + 1));
  }

  /** Undoes iCalendar text escaping; line breaks become spaces (titles and places are one line here). */
  static String text(String v) {
    var sb = new StringBuilder();
    for (int i = 0; i < v.length(); i++) {
      char c = v.charAt(i);
      if (c == '\\' && i + 1 < v.length()) {
        char n = v.charAt(++i);
        sb.append(n == 'n' || n == 'N' ? ' ' : n);
      } else {
        sb.append(c);
      }
    }
    return sb.toString().trim();
  }

  static When when(Prop p) {
    String v = p.value().trim();
    if ("DATE".equalsIgnoreCase(p.params().get("VALUE")) || v.length() == 8) {
      return new When(LocalDate.parse(v, DATE_KEY).atStartOfDay(), CENTRAL, true);
    }
    LocalDateTime local = LocalDateTime.parse(v.replace("Z", ""), DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss"));
    if (v.endsWith("Z")) return new When(local, ZoneOffset.UTC, false);
    String tz = p.params().get("TZID");
    ZoneId zone = CENTRAL;
    if (tz != null) {
      try {
        zone = ZoneId.of(tz);
      } catch (RuntimeException unknown) {
        zone = CENTRAL; // floating or unknown zones: the club's own time zone
      }
    }
    return new When(local, zone, false);
  }

  // ---- Repeat rules ----

  private static final Set<String> SUPPORTED = Set.of("FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "BYMONTHDAY", "BYMONTH", "WKST");

  /** Occurrence starts (in the start's own zone, so 8 PM stays 8 PM across daylight saving), oldest first. */
  static List<When> expand(When start, String rule, Instant horizon) {
    var parts = new HashMap<String, String>();
    for (String part : rule.split(";")) {
      int eq = part.indexOf('=');
      if (eq <= 0) continue;
      String name = part.substring(0, eq).toUpperCase();
      if (!SUPPORTED.contains(name)) throw new IllegalArgumentException("Unsupported repeat rule part: " + name);
      parts.put(name, part.substring(eq + 1).toUpperCase());
    }
    String freq = parts.get("FREQ");
    if (freq == null || !Set.of("DAILY", "WEEKLY", "MONTHLY", "YEARLY").contains(freq)) throw new IllegalArgumentException("Unsupported FREQ");
    int interval = Integer.parseInt(parts.getOrDefault("INTERVAL", "1"));
    if (interval < 1) throw new IllegalArgumentException("Bad INTERVAL");
    Integer count = parts.containsKey("COUNT") ? Integer.valueOf(parts.get("COUNT")) : null;
    When until = parts.containsKey("UNTIL") ? when(new Prop("UNTIL", Map.of("TZID", start.zone().getId()), parts.get("UNTIL"))) : null;
    var byDay = parts.containsKey("BYDAY") ? List.of(parts.get("BYDAY").split(",")) : List.<String>of();
    var byMonthDay = parts.containsKey("BYMONTHDAY") ? List.of(parts.get("BYMONTHDAY").split(",")).stream().map(Integer::valueOf).toList() : List.<Integer>of();
    var byMonth = parts.containsKey("BYMONTH") ? List.of(parts.get("BYMONTH").split(",")).stream().map(Integer::valueOf).toList() : List.<Integer>of();
    DayOfWeek weekStart = day(parts.getOrDefault("WKST", "MO"));

    LocalDate first = start.local().toLocalDate();
    LocalTime time = start.local().toLocalTime();
    var out = new ArrayList<When>();
    for (int period = 0; period < 5000 && out.size() < MAX_OCCURRENCES; period++) {
      var candidates = new TreeSet<LocalDate>();
      switch (freq) {
        case "DAILY" -> candidates.add(first.plusDays((long) period * interval));
        case "WEEKLY" -> {
          LocalDate week = first.with(TemporalAdjusters.previousOrSame(weekStart)).plusWeeks((long) period * interval);
          if (byDay.isEmpty()) candidates.add(week.with(TemporalAdjusters.nextOrSame(first.getDayOfWeek())));
          for (String d : byDay) {
            if (!d.matches("[A-Z]{2}")) throw new IllegalArgumentException("Weekly BYDAY with an ordinal");
            candidates.add(week.with(TemporalAdjusters.nextOrSame(day(d))));
          }
        }
        case "MONTHLY" -> {
          LocalDate month = first.withDayOfMonth(1).plusMonths((long) period * interval);
          candidates.addAll(inMonth(month, byDay, byMonthDay, first));
        }
        default -> { // YEARLY
          LocalDate year = first.withDayOfYear(1).plusYears((long) period * interval);
          var months = byMonth.isEmpty() ? List.of(first.getMonthValue()) : byMonth;
          for (int m : months) {
            LocalDate month = year.withMonth(m);
            if (byDay.isEmpty() && byMonthDay.isEmpty()) {
              if (first.getDayOfMonth() <= month.lengthOfMonth()) candidates.add(month.withDayOfMonth(first.getDayOfMonth()));
            } else {
              candidates.addAll(inMonth(month, byDay, byMonthDay, first));
            }
          }
        }
      }
      boolean done = false;
      for (LocalDate date : candidates) {
        if (date.isBefore(first)) continue;
        if (!byMonth.isEmpty() && !freq.equals("YEARLY") && !byMonth.contains(date.getMonthValue())) continue;
        if (freq.equals("DAILY") && !byDay.isEmpty() && byDay.stream().noneMatch(d -> day(d.replaceAll("^[+-]?\\d+", "")) == date.getDayOfWeek())) continue;
        When w = new When(date.atTime(time), start.zone(), start.allDay());
        if (until != null && (until.allDay() ? date.isAfter(until.local().toLocalDate()) : w.instant().isAfter(until.instant()))) {
          done = true;
          break;
        }
        if (!w.instant().isBefore(horizon) || (count != null && out.size() >= count)) {
          done = true;
          break;
        }
        out.add(w);
      }
      if (done) break;
    }
    return out;
  }

  /** Days in one month matching BYDAY (e.g. TU, 1TU, -1FR) and BYMONTHDAY, or the start's day of month. */
  private static List<LocalDate> inMonth(LocalDate month, List<String> byDay, List<Integer> byMonthDay, LocalDate first) {
    var days = new ArrayList<LocalDate>();
    int length = month.lengthOfMonth();
    for (int md : byMonthDay) {
      int d = md > 0 ? md : length + md + 1;
      if (d >= 1 && d <= length) days.add(month.withDayOfMonth(d));
    }
    for (String spec : byDay) {
      var m = java.util.regex.Pattern.compile("([+-]?\\d+)?([A-Z]{2})").matcher(spec);
      if (!m.matches()) throw new IllegalArgumentException("Bad BYDAY: " + spec);
      DayOfWeek dow = day(m.group(2));
      if (m.group(1) == null) {
        for (LocalDate d = month.with(TemporalAdjusters.firstInMonth(dow)); d.getMonth() == month.getMonth(); d = d.plusWeeks(1)) days.add(d);
      } else {
        int n = Integer.parseInt(m.group(1));
        LocalDate d = n > 0 ? month.with(TemporalAdjusters.dayOfWeekInMonth(n, dow)) : month.with(TemporalAdjusters.lastInMonth(dow)).plusWeeks(n + 1);
        if (d.getMonth() == month.getMonth()) days.add(d);
      }
    }
    if (byDay.isEmpty() && byMonthDay.isEmpty() && first.getDayOfMonth() <= length) days.add(month.withDayOfMonth(first.getDayOfMonth()));
    return days;
  }

  private static DayOfWeek day(String code) {
    return switch (code) {
      case "MO" -> DayOfWeek.MONDAY;
      case "TU" -> DayOfWeek.TUESDAY;
      case "WE" -> DayOfWeek.WEDNESDAY;
      case "TH" -> DayOfWeek.THURSDAY;
      case "FR" -> DayOfWeek.FRIDAY;
      case "SA" -> DayOfWeek.SATURDAY;
      case "SU" -> DayOfWeek.SUNDAY;
      default -> throw new IllegalArgumentException("Bad day: " + code);
    };
  }
}
