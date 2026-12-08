package org.orgpoints.events;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

/** Reading .ics files, especially repeating events, the way Google names their occurrences. */
class CalendarFeedTest {
  static final Instant HORIZON = Instant.parse("2028-01-01T00:00:00Z");

  static String ics(String... events) {
    return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:One Army 2026-2027\r\n" + String.join("", events) + "END:VCALENDAR\r\n";
  }

  static String event(String... lines) {
    return "BEGIN:VEVENT\r\n" + String.join("\r\n", lines) + "\r\nEND:VEVENT\r\n";
  }

  private static List<String> ids(CalendarFeed.Parsed p) {
    return p.items().stream().map(CalendarImport.Item::uid).toList();
  }

  @Test
  void oneOffTimedAndAllDayEvents() {
    var p = CalendarFeed.parse(ics(
        event("UID:abc123@google.com", "DTSTART;TZID=America/Chicago:20260823T100000", "DTEND;TZID=America/Chicago:20260823T110000",
            "SUMMARY:O-Team Pictures", "LOCATION:Kyle Field\\, Gate 4"),
        event("UID:day1@google.com", "DTSTART;VALUE=DATE:20261109", "DTEND;VALUE=DATE:20261114", "SUMMARY:Blackout T-Shirt\r\n  Sales"),
        event("UID:gone@google.com", "DTSTART:20261001T170000Z", "DTEND:20261001T180000Z", "STATUS:CANCELLED", "SUMMARY:Cancelled")),
        HORIZON);
    assertEquals("One Army 2026-2027", p.calendarName());
    assertEquals(List.of("abc123", "day1"), ids(p));
    var pictures = p.items().getFirst();
    assertEquals(Instant.parse("2026-08-23T15:00:00Z"), pictures.start());
    assertEquals(Instant.parse("2026-08-23T16:00:00Z"), pictures.end());
    assertEquals("Kyle Field, Gate 4", pictures.location());
    var sales = p.items().get(1);
    assertTrue(sales.allDay());
    assertEquals("Blackout T-Shirt Sales", sales.title());
    assertEquals(Instant.parse("2026-11-09T06:00:00Z"), sales.start()); // midnight Central (CST)
    assertEquals(Instant.parse("2026-11-14T06:00:00Z"), sales.end());
  }

  @Test
  void weeklySeriesKeepLocalTimeAcrossDaylightSavingAndUseGoogleIds() {
    var p = CalendarFeed.parse(ics(event("UID:gm@google.com", "DTSTART;TZID=America/Chicago:20261020T200000",
        "DTEND;TZID=America/Chicago:20261020T210000", "RRULE:FREQ=WEEKLY;UNTIL=20261111T055959Z;BYDAY=TU", "SUMMARY:General Meeting")), HORIZON);
    // Oct 20 and 27 are CDT (UTC-5); Nov 3 and 10 are CST (UTC-6). 8 PM stays 8 PM.
    assertEquals(List.of("gm_20261021T010000Z", "gm_20261028T010000Z", "gm_20261104T020000Z", "gm_20261111T020000Z"), ids(p));
    assertEquals(Instant.parse("2026-11-11T03:00:00Z"), p.items().getLast().end());
  }

  @Test
  void changedCancelledAndExcludedOccurrences() {
    var p = CalendarFeed.parse(ics(
        event("UID:gm@google.com", "DTSTART;TZID=America/Chicago:20261006T200000", "DTEND;TZID=America/Chicago:20261006T210000",
            "RRULE:FREQ=WEEKLY;COUNT=4;BYDAY=TU", "EXDATE;TZID=America/Chicago:20261020T200000", "SUMMARY:General Meeting"),
        event("UID:gm@google.com", "RECURRENCE-ID;TZID=America/Chicago:20261013T200000", "DTSTART;TZID=America/Chicago:20261013T190000",
            "DTEND;TZID=America/Chicago:20261013T200000", "SUMMARY:Business Pro - General Meeting", "LOCATION:Wehner 113"),
        event("UID:gm@google.com", "RECURRENCE-ID;TZID=America/Chicago:20261027T200000", "DTSTART;TZID=America/Chicago:20261027T200000",
            "STATUS:CANCELLED", "SUMMARY:General Meeting")),
        HORIZON);
    // Oct 6 as planned; Oct 13 changed (keeps its original id); Oct 20 excluded; Oct 27 cancelled.
    assertEquals(List.of("gm_20261007T010000Z", "gm_20261014T010000Z"), ids(p));
    var changed = p.items().get(1);
    assertEquals("Business Pro - General Meeting", changed.title());
    assertEquals(Instant.parse("2026-10-14T00:00:00Z"), changed.start());
    assertEquals("Wehner 113", changed.location());
  }

  @Test
  void monthlyNthWeekdayAllDayWeeklyAndUnsupportedRules() {
    var monthly = CalendarFeed.parse(ics(event("UID:taps@google.com", "DTSTART;TZID=America/Chicago:20260901T221500",
        "DTEND;TZID=America/Chicago:20260901T230000", "RRULE:FREQ=MONTHLY;UNTIL=20261202T055959Z;BYDAY=1TU", "SUMMARY:Silver Taps")), HORIZON);
    assertEquals(List.of("taps_20260902T031500Z", "taps_20261007T031500Z", "taps_20261104T041500Z", "taps_20261202T041500Z"), ids(monthly));

    var allDay = CalendarFeed.parse(ics(event("UID:gd@google.com", "DTSTART;VALUE=DATE:20270322", "DTEND;VALUE=DATE:20270323",
        "RRULE:FREQ=WEEKLY;UNTIL=20270411;BYDAY=MO", "SUMMARY:GD - Bannering Week #1")), HORIZON);
    assertEquals(List.of("gd_20270322", "gd_20270329", "gd_20270405"), ids(allDay));
    assertEquals(Instant.parse("2027-03-23T05:00:00Z"), allDay.items().getFirst().end()); // CDT by then

    var odd = CalendarFeed.parse(ics(event("UID:x@google.com", "DTSTART:20261001T170000Z", "RRULE:FREQ=MONTHLY;BYSETPOS=-1;BYDAY=MO,TU",
        "SUMMARY:Unusual")), HORIZON);
    assertEquals(0, odd.items().size());
    assertEquals(1, odd.skippedSeries());

    var endless = CalendarFeed.parse(ics(event("UID:d@google.com", "DTSTART:20261001T170000Z", "RRULE:FREQ=DAILY;INTERVAL=2",
        "SUMMARY:Every other day")), Instant.parse("2026-10-09T00:00:00Z"));
    assertEquals(List.of("d_20261001T170000Z", "d_20261003T170000Z", "d_20261005T170000Z", "d_20261007T170000Z"), ids(endless));
  }

  /**
   * Optional check against the real One Army calendar: ORG_POINTS_REAL_ICS (its .ics file) and ORG_POINTS_REAL_TSV
   * (the import file made from Google's own event list). Every event and occurrence must match exactly. Real data
   * stays outside the repo, so this runs only where those files exist.
   */
  @Test
  void matchesGooglesOwnEventListForTheRealCalendar() throws Exception {
    String ics = System.getenv("ORG_POINTS_REAL_ICS"), tsv = System.getenv("ORG_POINTS_REAL_TSV");
    Assumptions.assumeTrue(ics != null && tsv != null && Files.exists(Path.of(ics)) && Files.exists(Path.of(tsv)));
    String body = Files.readString(Path.of(ics), StandardCharsets.UTF_8);
    var parsed = CalendarFeed.parse(body, HORIZON);
    var expected = CalendarImport.parseTsv(Files.readAllLines(Path.of(tsv), StandardCharsets.UTF_8));
    assertEquals(0, parsed.skippedSeries());
    var byId = new java.util.HashMap<String, CalendarImport.Item>();
    parsed.items().forEach(i -> byId.put(i.uid(), i));
    var wrong = new TreeSet<String>();
    var hidden = new TreeSet<String>();
    for (var want : expected) {
      var got = byId.remove(want.uid());
      if (got == null) {
        // Private events are left out of a calendar's public address; that is the only acceptable gap.
        if (body.contains(want.uid().replaceFirst("_\\d{8}(T\\d{6}Z)?$", ""))) wrong.add("missing " + line(want));
        else hidden.add(want.title());
        continue;
      }
      // Google's own list shortened places to the venue; the .ics has the full address after it.
      boolean placeOk = want.location() == null || want.location().isBlank() || (got.location() != null && got.location().startsWith(want.location()));
      if (!got.start().equals(want.start()) || !got.end().equals(want.end()) || got.allDay() != want.allDay()
          || !got.title().equals(want.title().replaceAll("\\s+", " ").trim()) || !placeOk) {
        wrong.add("differs " + line(want) + "  vs  " + line(got));
      }
    }
    byId.keySet().forEach(id -> wrong.add("extra " + id));
    assertTrue(wrong.isEmpty(), String.join("\n", wrong));
    System.out.println("Real calendar: " + parsed.items().size() + " match Google's list; not in this address (private): " + hidden);
  }

  private static String line(CalendarImport.Item i) {
    String location = i.location() == null || i.location().isBlank() ? "" : i.location().replaceAll("\\s+", " ").trim();
    return String.join(" | ", i.uid(), i.start().toString(), i.end().toString(), String.valueOf(i.allDay()), i.title().replaceAll("\\s+", " ").trim(), location);
  }
}
