package org.orgpoints.notifications;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** T47: the channel's event messages, block by block, with their notification previews. Times are Central. */
class SlackEventMessagesTest {
  static final String APP = "https://points.example.org/";
  static final UUID ID = UUID.fromString("00000000-0000-0000-0000-000000000047");
  static final ObjectMapper JSON = new ObjectMapper();

  static Instant central(String local) {
    return LocalDateTime.parse(local).atZone(PushCopy.CENTRAL).toInstant();
  }
  static SlackEventMessages.Event event(String title, String start, String end, boolean mandatory, String location) {
    return new SlackEventMessages.Event(ID, title, central(start), central(end), false, mandatory, location);
  }
  static SlackEventMessages.Event allDay(String title, String day) {
    return new SlackEventMessages.Event(ID, title, central(day + "T00:00"), central(day + "T00:00").plusSeconds(86400), true, false, null);
  }
  /** The text of one block. */
  static String section(SlackApi.Message message, int block) {
    return JSON.valueToTree(message.blocks()).get(block).get("text").get("text").asString();
  }
  static void assertBlocks(String expected, SlackApi.Message message) {
    assertEquals(JSON.readTree(expected), JSON.valueToTree(message.blocks()));
  }

  @Test void aNewMandatoryEventWithAPlace() {
    var message = SlackEventMessages.newEvent(APP, event("Chapter meeting", "2026-11-18T18:00", "2026-11-18T19:30", true, "Rudder 601"));
    assertEquals("New event: Chapter meeting, Wednesday at 6:00 pm", message.text());
    assertBlocks("""
        [{"type":"header","text":{"type":"plain_text","text":"📅 New event added","emoji":true}},
         {"type":"section","text":{"type":"mrkdwn","text":"*Chapter meeting* · Mandatory\\nWednesday, Nov 18 · 6:00–7:30 pm\\nRudder 601"}},
         {"type":"actions","elements":[{"type":"button","text":{"type":"plain_text","text":"Open in app"},
           "url":"https://points.example.org/events/00000000-0000-0000-0000-000000000047"}]}]""", message);
  }

  @Test void aNewEventWithoutAPlaceAcrossNoonIsEscaped() {
    var message = SlackEventMessages.newEvent(APP, event("Food & <fun>", "2026-11-18T11:00", "2026-11-18T13:00", false, null));
    assertEquals("New event: Food &amp; &lt;fun&gt;, Wednesday at 11:00 am", message.text());
    assertEquals("*Food &amp; &lt;fun&gt;*\nWednesday, Nov 18 · 11:00 am–1:00 pm", section(message, 1));
  }

  @Test void aNewAllDayEvent() {
    var message = SlackEventMessages.newEvent(APP, allDay("Day of service", "2026-11-21"));
    assertEquals("New event: Day of service, Saturday, all day", message.text());
    assertEquals("*Day of service*\nSaturday, Nov 21 · All day", section(message, 1));
  }

  @Test void theAlertBeforeAnEvent() {
    var message = SlackEventMessages.alert(APP, event("Chapter meeting", "2026-11-18T18:00", "2026-11-18T19:30", true, "Rudder 601"), 2, central("2026-11-18T16:00"));
    assertEquals("Chapter meeting starts at 6:00 pm", message.text());
    assertBlocks("""
        [{"type":"header","text":{"type":"plain_text","text":"⏰ Starting in 2 hours","emoji":true}},
         {"type":"section","text":{"type":"mrkdwn","text":"*Chapter meeting* · Mandatory\\n6:00 pm · Rudder 601"}},
         {"type":"actions","elements":[{"type":"button","text":{"type":"plain_text","text":"Open event"},
           "url":"https://points.example.org/events/00000000-0000-0000-0000-000000000047"}]}]""", message);
    var noPlace = SlackEventMessages.alert(APP, event("Social", "2026-11-18T18:00", "2026-11-18T19:30", false, null), 1, central("2026-11-18T17:00"));
    assertEquals("*Social*\n6:00 pm", section(noPlace, 1));
    assertEquals("⏰ Starting in 1 hour", section(noPlace, 0), "the reminder time officers chose, singular for one");
  }

  @Test void aLateAlertSaysStartingSoon() {
    var meeting = event("Chapter meeting", "2026-11-18T18:00", "2026-11-18T19:30", true, "Rudder 601");
    assertEquals("⏰ Starting in 2 hours", section(SlackEventMessages.alert(APP, meeting, 2, central("2026-11-18T16:10")), 0));
    assertEquals("⏰ Starting in 2 hours", section(SlackEventMessages.alert(APP, meeting, 2, central("2026-11-18T16:15")), 0), "15 minutes late: still on time");
    assertEquals("⏰ Starting soon", section(SlackEventMessages.alert(APP, meeting, 2, central("2026-11-18T16:16")), 0));
    assertEquals("⏰ Starting soon", section(SlackEventMessages.alert(APP, meeting, 2, central("2026-11-18T17:40")), 0));
    assertEquals("⏰ Starting in 1 hour", section(SlackEventMessages.alert(APP, meeting, 1, central("2026-11-18T17:15")), 0));
    var late = SlackEventMessages.alert(APP, meeting, 1, central("2026-11-18T17:16"));
    assertEquals("⏰ Starting soon", section(late, 0));
    assertEquals("*Chapter meeting* · Mandatory\n6:00 pm · Rudder 601", section(late, 1), "the rest stays the same");
    assertEquals("Chapter meeting starts at 6:00 pm", late.text());
  }

  @Test void theMorningUpdateListsTodaysEvents() {
    var message = SlackEventMessages.morning(APP, LocalDate.parse("2026-11-18"), List.of(
        allDay("Thanksgiving food drive", "2026-11-18"),
        event("Chapter meeting", "2026-11-18T18:00", "2026-11-18T19:30", true, "Rudder 601")), List.of());
    assertEquals("Today: 2 events", message.text());
    assertBlocks("""
        [{"type":"header","text":{"type":"plain_text","text":"☀️ Today, Wednesday Nov 18","emoji":true}},
         {"type":"section","text":{"type":"mrkdwn","text":"*Thanksgiving food drive*\\nAll day"}},
         {"type":"section","text":{"type":"mrkdwn","text":"*Chapter meeting* · Mandatory\\n6:00–7:30 pm · Rudder 601"}},
         {"type":"section","text":{"type":"mrkdwn","text":"<https://points.example.org/events|Open in One Army Points>"}}]""", message);
    assertEquals("Today: 1 event", SlackEventMessages.morning(APP, LocalDate.parse("2026-11-18"),
        List.of(allDay("Food drive", "2026-11-18")), List.of()).text());
  }

  @Test void theMorningUpdateListsEightEventsThenHowManyMore() {
    var todays = IntStream.rangeClosed(1, 10)
        .mapToObj(i -> event("Shift " + i, "2026-11-18T08:00", "2026-11-18T09:00", false, null)).toList();
    var blocks = JSON.valueToTree(SlackEventMessages.morning(APP, LocalDate.parse("2026-11-18"), todays, List.of()).blocks());
    assertEquals(1 + SlackEventMessages.LISTED + 1 + 1, blocks.size(), "header, 8 events, the rest, the link");
    assertEquals("*Shift 8*\n8:00–9:00 am", blocks.get(8).get("text").get("text").asString());
    assertEquals("…and 2 more", blocks.get(9).get("text").get("text").asString());
  }

  @Test void onMondaysTheRestOfTheWeekFollowsToday() {
    var message = SlackEventMessages.morning(APP, LocalDate.parse("2026-11-16"),
        List.of(event("Chapter meeting", "2026-11-16T19:00", "2026-11-16T20:00", true, "Rudder 601")),
        List.of(event("Food bank", "2026-11-18T09:00", "2026-11-18T11:00", false, "Brazos Food Bank"), allDay("Day of service", "2026-11-21")));
    assertEquals("Today: 1 event", message.text());
    assertBlocks("""
        [{"type":"header","text":{"type":"plain_text","text":"☀️ Today, Monday Nov 16","emoji":true}},
         {"type":"section","text":{"type":"mrkdwn","text":"*Chapter meeting* · Mandatory\\n7:00–8:00 pm · Rudder 601"}},
         {"type":"header","text":{"type":"plain_text","text":"📆 Rest of the week","emoji":true}},
         {"type":"section","text":{"type":"mrkdwn","text":"• *Food bank* · Wed 9:00 am\\n• *Day of service* · Sat · All day"}},
         {"type":"section","text":{"type":"mrkdwn","text":"<https://points.example.org/events|Open in One Army Points>"}}]""", message);
  }

  @Test void aMondayWithNothingTodayPostsOnlyTheWeek() {
    var message = SlackEventMessages.morning(APP, LocalDate.parse("2026-11-16"), List.of(),
        List.of(event("Food bank", "2026-11-18T09:00", "2026-11-18T11:00", false, null)));
    assertEquals("This week: 1 event", message.text());
    var blocks = JSON.valueToTree(message.blocks());
    assertEquals("📆 Rest of the week", blocks.get(0).get("text").get("text").asString());
    assertEquals(3, blocks.size());
  }

  @Test void aDayWithNothingToListHasNoMessage() {
    assertNull(SlackEventMessages.morning(APP, LocalDate.parse("2026-11-17"), List.of(), List.of()));
  }

  @Test void aTimeWithoutALaterEndIsJustTheStart() {
    assertEquals("6:00 pm", SlackEventMessages.range(event("Social", "2026-11-18T18:00", "2026-11-18T18:00", false, null)));
    assertEquals("6:00–7:30 pm", SlackEventMessages.range(event("Social", "2026-11-18T18:00", "2026-11-18T19:30", false, null)));
  }
}
