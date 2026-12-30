package org.orgpoints.notifications;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * What the channel's event messages say (T47, D26), as Slack blocks plus the fallback text a notification preview
 * shows: a new event, the 8 am update and the alert before an event ("push.reminder_hours" ahead). Times are Central ("6:00–7:30 pm"). Only what
 * members already see on the event's page; never member names, points or anything group-only (D6d, D14).
 */
final class SlackEventMessages {
  /** At most this many events are listed in each part of the morning update, then "…and N more". */
  static final int LISTED = 8;
  /** An alert posted this much later than its time no longer says how long is left. */
  static final Duration LATE = Duration.ofMinutes(15);
  private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("EEEE, MMM d", Locale.US);
  private static final DateTimeFormatter HEADER_DATE = DateTimeFormatter.ofPattern("EEEE MMM d", Locale.US);
  private static final DateTimeFormatter WEEKDAY = DateTimeFormatter.ofPattern("EEEE", Locale.US);
  private static final DateTimeFormatter SHORT_WEEKDAY = DateTimeFormatter.ofPattern("EEE", Locale.US);
  private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("h:mm", Locale.US);
  private static final DateTimeFormatter MERIDIEM = DateTimeFormatter.ofPattern("a", Locale.US);

  /** One event as the messages show it; location may be null. */
  record Event(UUID id, String title, Instant start, Instant end, boolean allDay, boolean mandatory, String location) {}

  private SlackEventMessages() {}

  /** "📅 New event added": posted once when an event is created. */
  static SlackApi.Message newEvent(String publicUrl, Event event) {
    String day = event.start().atZone(PushCopy.CENTRAL).format(DATE);
    String when = event.allDay() ? "All day" : range(event);
    String preview = "New event: " + event.title() + ", " + event.start().atZone(PushCopy.CENTRAL).format(WEEKDAY)
        + (event.allDay() ? ", all day" : " at " + PushCopy.time(event.start()));
    return message(preview, header("📅 New event added"),
        section(name(event) + "\n" + day + " · " + when + (event.location() == null ? "" : "\n" + escape(event.location()))),
        button("Open in app", link(publicUrl, "/events/" + event.id())));
  }

  /**
   * "☀️ Today, <date>": today's events and, on Mondays, the rest of the week, then a link to Events. Null when there
   * is nothing to list, so an empty day posts nothing.
   */
  static SlackApi.Message morning(String publicUrl, LocalDate today, List<Event> todays, List<Event> restOfWeek) {
    if (todays.isEmpty() && restOfWeek.isEmpty()) return null;
    var blocks = new ArrayList<Map<String, Object>>();
    if (!todays.isEmpty()) {
      blocks.add(header("☀️ Today, " + today.format(HEADER_DATE)));
      for (Event event : todays.subList(0, Math.min(LISTED, todays.size()))) {
        blocks.add(section(name(event) + "\n" + (event.allDay() ? "All day" : range(event)) + place(event)));
      }
      more(todays, blocks);
    }
    if (!restOfWeek.isEmpty()) {
      blocks.add(header("📆 Rest of the week"));
      var lines = new ArrayList<String>();
      for (Event event : restOfWeek.subList(0, Math.min(LISTED, restOfWeek.size()))) {
        String day = event.start().atZone(PushCopy.CENTRAL).format(SHORT_WEEKDAY);
        lines.add("• *" + escape(event.title()) + "* · " + day + (event.allDay() ? " · All day" : " " + PushCopy.time(event.start())));
      }
      blocks.add(section(String.join("\n", lines)));
      more(restOfWeek, blocks);
    }
    blocks.add(section("<" + link(publicUrl, "/events") + "|Open in One Army Points>"));
    String preview = todays.isEmpty() ? "This week: " + count(restOfWeek.size()) : "Today: " + count(todays.size());
    return new SlackApi.Message(escape(preview), blocks);
  }

  /**
   * "⏰ Starting in 2 hours" (or "1 hour"): the alert the given number of hours before an event. Posted more than
   * {@link #LATE} after that (a server that slept, or Slack's back-off), it says "⏰ Starting soon" instead.
   */
  static SlackApi.Message alert(String publicUrl, Event event, int hours, Instant now) {
    boolean late = Duration.between(now, event.start()).compareTo(Duration.ofHours(hours).minus(LATE)) < 0;
    return message(event.title() + " starts at " + PushCopy.time(event.start()),
        header(late ? "⏰ Starting soon" : "⏰ Starting in " + hours + (hours == 1 ? " hour" : " hours")),
        section(name(event) + "\n" + PushCopy.time(event.start()) + place(event)),
        button("Open event", link(publicUrl, "/events/" + event.id())));
  }

  /** "6:00–7:30 pm", or "11:00 am–1:00 pm" across noon; just "6:00 pm" without a later end. */
  static String range(Event event) {
    var start = event.start().atZone(PushCopy.CENTRAL);
    if (event.end() == null || !event.end().isAfter(event.start())) return PushCopy.time(event.start());
    var end = event.end().atZone(PushCopy.CENTRAL);
    boolean sameHalf = start.format(MERIDIEM).equals(end.format(MERIDIEM));
    return (sameHalf ? start.format(CLOCK) : PushCopy.time(event.start())) + "–" + PushCopy.time(event.end());
  }

  private static String name(Event event) {
    return "*" + escape(event.title()) + "*" + (event.mandatory() ? " · Mandatory" : "");
  }

  private static String place(Event event) {
    return event.location() == null ? "" : " · " + escape(event.location());
  }

  private static void more(List<Event> events, List<Map<String, Object>> blocks) {
    if (events.size() > LISTED) blocks.add(section("…and " + (events.size() - LISTED) + " more"));
  }

  private static String count(int events) {
    return events + (events == 1 ? " event" : " events");
  }

  private static String link(String publicUrl, String path) {
    return publicUrl.replaceAll("/+$", "") + path;
  }

  @SafeVarargs
  private static SlackApi.Message message(String preview, Map<String, Object>... blocks) {
    return new SlackApi.Message(escape(preview), List.of(blocks));
  }

  private static Map<String, Object> header(String text) {
    return Map.of("type", "header", "text", Map.of("type", "plain_text", "text", text, "emoji", true));
  }

  private static Map<String, Object> section(String mrkdwn) {
    return Map.of("type", "section", "text", Map.of("type", "mrkdwn", "text", mrkdwn));
  }

  private static Map<String, Object> button(String label, String url) {
    return Map.of("type", "actions", "elements", List.of(
        Map.of("type", "button", "text", Map.of("type", "plain_text", "text", label), "url", url)));
  }

  private static String escape(String text) {
    return SlackNotifications.escape(text);
  }
}
