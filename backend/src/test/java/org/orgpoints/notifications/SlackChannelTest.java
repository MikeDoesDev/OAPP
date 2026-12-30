package org.orgpoints.notifications;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.notifications.FakeSlack.Answer;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.AuditLog;
import tools.jackson.databind.JsonNode;

/**
 * T39 and T47: organization-wide news in one Slack channel, once each, nothing personal. The clock starts at noon Central on
 * Tuesday 10 November 2026; the switch went on at 11 am. Slack is a fake server on localhost.
 */
class SlackChannelTest {
  static TestDatabase database;
  static FakeSlack slack;
  static final String APP = "https://points.example.org";
  static final String CHANNEL = "C0123ABCD";
  List<Duration> waits;
  SlackChannel job;
  UUID semester, author;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); slack = new FakeSlack(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); if (slack != null) slack.close(); }
  @BeforeEach void seed() {
    database.reset();
    slack.calls.clear();
    waits = new ArrayList<>();
    job = job(slack.api());
    semester = database.semester("Fall 2026", "2026-08-01", "2026-12-31");
    author = database.member("Olivia Officer", "officer").id();
    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-10T17:00:00Z");
    setting(Settings.SLACK_CHANNEL_ID, CHANNEL, "2026-11-10T17:00:00Z");
  }

  SlackChannel job(SlackApi api) {
    return new SlackChannel(database.db(), database.clock(), api, APP, Runnable::run, waits::add);
  }
  void at(String instant) { database.clock().set(instant); }
  void setting(String key, String value, String updatedAt) {
    database.db().update("""
        INSERT INTO settings(key,value,updated_at) VALUES (?,?,?::timestamptz)
        ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at""", key, value, updatedAt);
  }
  UUID post(String title, String body, String createdAt) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO communication_posts(id,author_id,title,body,created_at,updated_at) VALUES (?,?,?,?,?::timestamptz,?::timestamptz)",
        id, author, title, body, createdAt, createdAt);
    return id;
  }
  void poll(String question, String opensAt, String closesAt) {
    database.db().update("INSERT INTO communication_polls(id,author_id,question,opens_at,closes_at,created_at) VALUES (?,?,?,?::timestamptz,?::timestamptz,?::timestamptz)",
        UUID.randomUUID(), author, question, opensAt, closesAt, opensAt);
  }
  /** A one-hour event created before the switch went on; check-in opens 4 hours before it starts. */
  UUID event(String title, String startsAt, boolean mandatory) {
    UUID id = UUID.randomUUID();
    Instant start = Instant.parse(startsAt);
    database.db().update("""
        INSERT INTO events(id,semester_id,title,category,points,opens_at,closes_at,starts_at,ends_at,token_hash,created_by,mandatory,location,created_at)
        VALUES (?,?,?,'Service',1,?,?,?,?,?,?,?,'Rudder 601','2026-11-01T00:00:00Z')""", id, semester, title,
        Timestamp.from(start.minusSeconds(4 * 3600)), Timestamp.from(start.plusSeconds(3600)),
        Timestamp.from(start), Timestamp.from(start.plusSeconds(3600)), "token-" + id, author, mandatory);
    return id;
  }
  /** An event created at the given time. */
  UUID created(String title, String startsAt, String createdAt) {
    UUID id = event(title, startsAt, false);
    database.db().update("UPDATE events SET created_at=?::timestamptz WHERE id=?", createdAt, id);
    return id;
  }
  void cancel(UUID event) {
    database.db().update("UPDATE events SET closed=true, closed_at=? WHERE id=?", Timestamp.from(database.clock().instant()), event);
  }
  /** Each message posted, in order: the preview of a message in blocks, otherwise its bold first line. */
  List<String> titles() {
    return posted().stream().map(m -> {
      String text = m.get("text").asString();
      return m.has("blocks") ? text : text.substring(0, text.indexOf('\n')).replace("*", "");
    }).toList();
  }
  List<JsonNode> posted() {
    return slack.calls.stream().filter(c -> c.method().equals("chat.postMessage")).map(FakeSlack.Call::message).toList();
  }
  /** The text of one block of the last message. */
  String block(int index) {
    return posted().getLast().get("blocks").get(index).get("text").get("text").asString();
  }
  int recordedKey(String key) {
    return database.db().queryForObject("SELECT count(*) FROM slack_channel_posts WHERE source_key=?", Integer.class, key);
  }
  String last() {
    var messages = slack.messages();
    return messages.getLast().substring(messages.getLast().indexOf(':') + 1);
  }
  int recorded() { return database.db().queryForObject("SELECT count(*) FROM slack_channel_posts", Integer.class); }

  @Test void postsAndPollsArePostedOnceWithTheirWording() {
    post("Dues & <fees>", "x".repeat(400), "2026-11-10T17:30:00Z");
    poll("Formal theme?", "2026-11-10T17:40:00Z", "2026-11-13T23:00:00Z");
    assertFalse(Boolean.parseBoolean(Settings.read(database.db(), Settings.SLACK_ENABLED)), "direct messages stay off: the channel doesn't need them");
    assertEquals(2, job.run());
    assertEquals(List.of(CHANNEL, CHANNEL), slack.calls.stream().map(c -> c.message().get("channel").asString()).toList());
    assertEquals("Bearer " + FakeSlack.TOKEN, slack.calls.getFirst().authorization());
    assertEquals("*New bulletin post: Dues &amp; &lt;fees&gt;*\n" + "x".repeat(299) + "…\n<https://points.example.org/more/bulletin|Open in One Army Points>",
        slack.calls.getFirst().message().get("text").asString());
    assertEquals("*New poll: Formal theme?*\nCloses Friday, Nov 13 at 5:00 pm\n<https://points.example.org/more/polls|Open in One Army Points>", last());

    assertEquals(0, job.run());
    assertEquals(0, job(slack.api()).run(), "a restarted server doesn't post it again");
    at("2026-11-10T18:10:00Z");
    post("Short", "  Bring a pen.  ", "2026-11-10T18:05:00Z");
    assertEquals(1, job.run());
    assertEquals("*New bulletin post: Short*\nBring a pen.\n<https://points.example.org/more/bulletin|Open in One Army Points>", last());
    assertEquals(3, slack.messages().size());
  }

  @Test void nothingFromBeforeTheSwitchAndNothingWithoutSwitchChannelOrToken() {
    post("Before the switch", "body", "2026-11-10T16:59:00Z");
    poll("Before the switch?", "2026-11-10T16:00:00Z", "2026-11-20T00:00:00Z");
    UUID removed = post("Removed", "body", "2026-11-10T17:30:00Z");
    database.db().update("UPDATE communication_posts SET removed=true WHERE id=?", removed);
    assertEquals(0, job.run());

    post("News", "body", "2026-11-10T17:30:00Z");
    setting(Settings.SLACK_CHANNEL_ENABLED, "false", "2026-11-10T17:00:00Z");
    assertEquals(0, job.run());
    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-10T17:00:00Z");
    database.db().update("DELETE FROM settings WHERE key=?", Settings.SLACK_CHANNEL_ID);
    assertEquals(0, job.run(), "no channel");
    setting(Settings.SLACK_CHANNEL_ID, CHANNEL, "2026-11-10T17:00:00Z");
    assertEquals(0, job(slack.api("")).run(), "no token");
    assertTrue(slack.calls.isEmpty());
    assertEquals(0, recorded());

    assertEquals(1, job.run());
    assertEquals(List.of("New bulletin post: News"), titles());
  }

  @Test void postsAndPollsWaitForQuietHoursToEndButNotForever() {
    at("2026-11-11T05:00:00Z"); // 11 pm Central
    post("Late news", "body", "2026-11-11T04:30:00Z");
    poll("Late poll?", "2026-11-11T04:40:00Z", "2026-11-20T00:00:00Z");
    assertEquals(0, job.run());
    at("2026-11-11T13:00:00Z"); // 7 am
    assertEquals(2, job.run());
    assertEquals(List.of("New bulletin post: Late news", "New poll: Late poll?"), titles());

    setting(Settings.PUSH_QUIET_HOURS, "false", "2026-11-01T00:00:00Z");
    at("2026-11-12T05:00:00Z");
    post("Quiet hours off", "body", "2026-11-12T04:59:00Z");
    assertEquals(1, job.run());

    at("2026-11-14T18:00:00Z");
    post("Two days ago", "body", "2026-11-12T17:00:00Z");
    assertEquals(0, job.run(), "a server that slept doesn't post what is more than a day old");
  }

  @Test void newEventsArePostedOnceInBlocks() {
    UUID foodBank = created("Food bank & <friends>", "2026-11-18T15:00:00Z", "2026-11-10T17:30:00Z"); // Wednesday 9 am
    UUID holiday = created("Day of service", "2026-11-21T06:00:00Z", "2026-11-10T17:40:00Z");
    database.db().update("UPDATE events SET all_day=true WHERE id=?", holiday);
    assertEquals(2, job.run());
    assertEquals(List.of("New event: Food bank &amp; &lt;friends&gt;, Wednesday at 9:00 am", "New event: Day of service, Saturday, all day"), titles());
    var first = posted().getFirst();
    assertEquals("📅 New event added", first.get("blocks").get(0).get("text").get("text").asString());
    assertEquals("*Food bank &amp; &lt;friends&gt;*\nWednesday, Nov 18 · 9:00–10:00 am\nRudder 601", first.get("blocks").get(1).get("text").get("text").asString());
    assertEquals("https://points.example.org/events/" + foodBank, first.get("blocks").get(2).get("elements").get(0).get("url").asString());

    assertEquals(0, job.run());
    assertEquals(0, job(slack.api()).run(), "a restarted server doesn't post it again");
    database.db().update("UPDATE events SET title='Food bank (moved)' WHERE id=?", foodBank);
    assertEquals(0, job.run(), "an edit is not a new event");
    assertEquals(2, posted().size());
  }

  @Test void noNewEventPostForCalendarOnlyCancelledStartedOrOlderEvents() {
    UUID calendarOnly = created("Tailgate", "2026-11-14T18:00:00Z", "2026-11-10T17:30:00Z");
    database.db().update("UPDATE events SET kind='CALENDAR', category=NULL, points=0 WHERE id=?", calendarOnly);
    cancel(created("Cancelled social", "2026-11-19T01:00:00Z", "2026-11-10T17:30:00Z"));
    created("Yesterday's cleanup", "2026-11-09T18:00:00Z", "2026-11-10T17:30:00Z");
    created("Before the switch", "2026-11-19T01:00:00Z", "2026-11-10T16:59:00Z");
    UUID older = event("From before V53", "2026-11-19T01:00:00Z", false);
    database.db().update("UPDATE events SET created_at=NULL WHERE id=?", older);
    assertEquals(0, job.run());
    assertTrue(slack.calls.isEmpty(), "events from before the migration (no created_at) are never announced");

    at("2026-11-12T18:00:00Z");
    created("Created two days ago", "2026-11-20T01:00:00Z", "2026-11-10T18:00:00Z");
    assertEquals(0, job.run(), "a server that slept doesn't post what is more than a day old");
    assertTrue(slack.calls.isEmpty());
  }

  @Test void newEventsFollowTheSwitchAndQuietHours() {
    created("Chapter meeting", "2026-11-18T01:00:00Z", "2026-11-10T17:30:00Z");
    setting(Settings.SLACK_CHANNEL_ENABLED, "false", "2026-11-10T17:00:00Z");
    assertEquals(0, job.run(), "switch off");
    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-10T17:45:00Z");
    assertEquals(0, job.run(), "created before the switch went on again");
    created("Food bank", "2026-11-18T15:00:00Z", "2026-11-10T17:50:00Z");
    assertEquals(1, job.run());
    assertEquals(List.of("New event: Food bank, Wednesday at 9:00 am"), titles());

    at("2026-11-11T05:00:00Z"); // 11 pm Central
    created("Late addition", "2026-11-19T01:00:00Z", "2026-11-11T04:30:00Z");
    assertEquals(0, job.run());
    at("2026-11-11T13:00:00Z"); // 7 am
    assertEquals(1, job.run());
    assertEquals("New event: Late addition, Wednesday at 7:00 pm", titles().getLast());
  }

  @Test void theDatabaseRecordsWhenAnEventIsCreated() {
    UUID id = event("Chapter meeting", "2026-11-18T01:00:00Z", false);
    database.db().update("UPDATE events SET created_at=DEFAULT WHERE id=?", id);
    assertNotNull(database.db().queryForObject("SELECT created_at FROM events WHERE id=?", Timestamp.class, id));
  }

  @Test void theMorningUpdateListsTodaysEventsOnceFrom8am() {
    setting(Settings.SLACK_CHANNEL_REMINDERS, "OFF", "2026-11-01T00:00:00Z");
    event("Chapter meeting", "2026-11-12T01:00:00Z", true); // Wednesday 11th, 7 pm
    UUID tailgate = event("Tailgate", "2026-11-11T18:00:00Z", false); // noon, calendar-only
    database.db().update("UPDATE events SET kind='CALENDAR', category=NULL, points=0 WHERE id=?", tailgate);
    cancel(event("Cancelled social", "2026-11-11T23:00:00Z", false));
    event("Thursday", "2026-11-12T15:00:00Z", false);

    at("2026-11-11T13:59:00Z"); // Wednesday 7:59 am
    assertEquals(0, job.run());
    at("2026-11-11T14:00:00Z");
    assertEquals(1, job.run());
    assertEquals(List.of("Today: 2 events"), titles());
    assertEquals("☀️ Today, Wednesday Nov 11", block(0));
    assertEquals("*Tailgate*\n12:00–1:00 pm · Rudder 601", block(1), "calendar-only events are listed");
    assertEquals("*Chapter meeting* · Mandatory\n7:00–8:00 pm · Rudder 601", block(2));
    assertEquals(4, posted().getLast().get("blocks").size(), "no week on a Wednesday");
    at("2026-11-11T20:00:00Z");
    assertEquals(0, job.run(), "once a day");

    at("2026-11-13T14:00:00Z"); // Friday: nothing today
    assertEquals(0, job.run());
    assertEquals(1, recordedKey("morning:2026-11-13"), "an empty day uses up its key, so an event added later that day doesn't start one");
    created("Late addition", "2026-11-13T23:00:00Z", "2026-11-13T14:01:00Z");
    at("2026-11-13T14:02:00Z");
    assertEquals(1, job.run());
    assertEquals("New event: Late addition, Friday at 5:00 pm", titles().getLast());
  }

  @Test void onMondaysTheMorningUpdateAddsTheRestOfTheWeek() {
    setting(Settings.SLACK_CHANNEL_REMINDERS, "OFF", "2026-11-01T00:00:00Z");
    event("Food bank", "2026-11-18T15:00:00Z", false); // Wednesday 9 am
    event("Next Monday", "2026-11-23T15:00:00Z", false);
    at("2026-11-16T14:00:00Z"); // Monday 8 am, nothing today
    assertEquals(1, job.run());
    assertEquals(List.of("This week: 1 event"), titles());
    assertEquals("📆 Rest of the week", block(0));
    assertEquals("• *Food bank* · Wed 9:00 am", block(1));

    event("Chapter meeting", "2026-11-24T01:00:00Z", true); // Monday 23rd, 7 pm
    at("2026-11-23T14:00:00Z");
    assertEquals(1, job.run());
    assertEquals("Today: 2 events", titles().getLast());
    assertEquals("☀️ Today, Monday Nov 23", block(0));
    assertEquals(List.of("header", "section", "section", "section"),
        posted().getLast().get("blocks").valueStream().map(b -> b.get("type").asString()).toList(), "no events later that week: no week part");
  }

  @Test void aSleepingServerCatchesUpOnTheMorningUpdateThatDayButNotLater() {
    setting(Settings.SLACK_CHANNEL_REMINDERS, "OFF", "2026-11-01T00:00:00Z");
    event("Breakfast", "2026-11-11T15:00:00Z", false); // Wednesday 9–10 am
    event("Chapter meeting", "2026-11-12T01:00:00Z", true);
    event("Chapter meeting 2", "2026-11-13T01:00:00Z", true);
    at("2026-11-11T22:00:00Z"); // Wednesday 4 pm
    assertEquals(1, job.run());
    assertEquals("Today: 1 event", titles().getLast(), "an event that already ended is left out");
    at("2026-11-13T14:00:00Z"); // asleep all of Thursday: nothing about Thursday on Friday
    assertEquals(0, job.run());
    assertEquals(0, recordedKey("morning:2026-11-12"));

    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-16T15:00:00Z"); // switched on Monday 9 am
    event("Chapter meeting 3", "2026-11-17T01:00:00Z", true);
    at("2026-11-16T16:00:00Z");
    assertEquals(0, job.run(), "today's update was due before the switch went on");
  }

  @Test void alertsGoAtTheReminderTimeBeforeEveryEventByDefault() {
    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-10T14:30:00Z"); // 8:30 am, after the morning update
    UUID meeting = event("Chapter meeting", "2026-11-10T20:00:00Z", true); // 2 pm: alert at noon
    event("Social", "2026-11-10T20:00:00Z", false);
    cancel(event("Cancelled meeting", "2026-11-10T20:00:00Z", true));
    event("Started meeting", "2026-11-10T17:59:00Z", true);
    UUID tailgate = event("Tailgate", "2026-11-10T20:00:00Z", false);
    database.db().update("UPDATE events SET kind='CALENDAR', category=NULL, points=0 WHERE id=?", tailgate);
    UUID allDay = event("Day of service", "2026-11-10T20:00:00Z", false);
    database.db().update("UPDATE events SET all_day=true WHERE id=?", allDay);

    assertEquals(2, job.run(), "every event by default");
    assertEquals(List.of("Chapter meeting starts at 2:00 pm", "Social starts at 2:00 pm"), titles().stream().sorted().toList());
    var alert = posted().stream().filter(m -> m.get("text").asString().startsWith("Chapter")).findFirst().orElseThrow();
    assertEquals("⏰ Starting in 2 hours", alert.get("blocks").get(0).get("text").get("text").asString());
    assertEquals("*Chapter meeting* · Mandatory\n2:00 pm · Rudder 601", alert.get("blocks").get(1).get("text").get("text").asString());
    assertEquals("https://points.example.org/events/" + meeting, alert.get("blocks").get(2).get("elements").get(0).get("url").asString());

    at("2026-11-10T18:10:00Z");
    created("Late addition", "2026-11-10T20:05:00Z", "2026-11-10T18:06:00Z");
    assertEquals(1, job.run());
    assertEquals("New event: Late addition, Tuesday at 2:05 pm", titles().getLast(), "created less than 2 hours ahead: no alert");

    database.db().update("UPDATE events SET starts_at='2026-11-10T20:30:00Z' WHERE id=?", meeting);
    at("2026-11-10T18:30:00Z");
    assertEquals(1, job.run());
    assertEquals("Chapter meeting starts at 2:30 pm", titles().getLast(), "a moved event gets a fresh alert");

    setting(Settings.SLACK_CHANNEL_REMINDERS, "MANDATORY", "2026-11-10T18:30:00Z");
    event("Another social", "2026-11-10T20:40:00Z", false);
    event("Another meeting", "2026-11-10T20:40:00Z", true);
    at("2026-11-10T18:40:00Z");
    assertEquals(1, job.run());
    assertEquals("Another meeting starts at 2:40 pm", titles().getLast());
    setting(Settings.SLACK_CHANNEL_REMINDERS, "OFF", "2026-11-10T18:40:00Z");
    event("Third meeting", "2026-11-10T20:50:00Z", true);
    at("2026-11-10T18:50:00Z");
    assertEquals(0, job.run());

    setting(Settings.SLACK_CHANNEL_REMINDERS, "ALL", "2026-11-10T18:50:00Z");
    at("2026-11-11T10:30:00Z"); // 4:30 am Central: alerts don't wait for quiet hours
    event("Sunrise run", "2026-11-11T12:30:00Z", true);
    assertEquals(1, job.run());
    assertEquals("*Sunrise run* · Mandatory\n6:30 am · Rudder 601", block(1));

    setting(Settings.PUSH_REMINDER_HOURS, "1", "2026-11-11T10:30:00Z");
    event("Early shift", "2026-11-11T13:30:00Z", false); // 7:30 am
    at("2026-11-11T12:30:00Z");
    assertEquals(1, job.run());
    assertEquals("⏰ Starting in 1 hour", block(0), "officers' reminder time, singular for one");
  }

  @Test void anAlertPostedLateSaysStartingSoon() {
    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-10T14:30:00Z");
    event("Chapter meeting", "2026-11-10T20:00:00Z", true); // 2 pm: alert due at noon
    at("2026-11-10T19:00:00Z"); // the server slept until 1 pm
    assertEquals(1, job.run());
    assertEquals("⏰ Starting soon", block(0));
    assertEquals("Chapter meeting starts at 2:00 pm", titles().getLast());
  }

  @Test void theNewDefaultIsEveryEventButASavedChoiceStays() {
    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-10T14:30:00Z");
    event("Social", "2026-11-10T20:00:00Z", false);
    event("Chapter meeting", "2026-11-10T20:00:00Z", true);
    setting(Settings.SLACK_CHANNEL_REMINDERS, "MANDATORY", "2026-11-01T00:00:00Z");
    assertEquals(1, job.run(), "a saved Mandatory events stays");
    assertEquals(List.of("Chapter meeting starts at 2:00 pm"), titles());
    setting(Settings.SLACK_CHANNEL_REMINDERS, "OFF", "2026-11-01T00:00:00Z");
    event("Later meeting", "2026-11-10T20:10:00Z", true);
    at("2026-11-10T18:10:00Z");
    assertEquals(0, job.run(), "a saved None stays");
    database.db().update("DELETE FROM settings WHERE key=?", Settings.SLACK_CHANNEL_REMINDERS);
    event("Evening social", "2026-11-11T00:30:00Z", false); // 6:30 pm
    at("2026-11-10T22:30:00Z");
    assertEquals(1, job.run(), "never saved: every event");
    assertEquals("Evening social starts at 6:30 pm", titles().getLast());
  }

  @Test void nothingFromGroupsRequestsOrPointsIsEverPosted() {
    UUID member = database.member("Alex", "member").id();
    UUID group = UUID.randomUUID();
    database.db().update("INSERT INTO leadership_groups (id, semester_id, name) VALUES (?, ?, 'Alpha')", group, semester);
    database.db().update("INSERT INTO group_posts(id,group_id,semester_id,member_id,body,created_at) VALUES (?,?,?,?,'group only','2026-11-10T17:30:00Z')",
        UUID.randomUUID(), group, semester, member);
    database.db().update("""
        INSERT INTO point_requests(id,member_id,semester_id,kind,category,points,activity_date,description,status,decided_at)
        VALUES (?,?,?,'OTHER','Service',2,'2026-11-09','Food bank','APPROVED','2026-11-10T17:30:00Z')""", UUID.randomUUID(), member, semester);
    UUID meeting = event("Chapter meeting", "2026-11-12T01:00:00Z", true);
    database.db().update("INSERT INTO absence_requests(id,member_id,event_id,reason,status,decided_at) VALUES (?,?,?,'private','APPROVED','2026-11-10T17:30:00Z')",
        UUID.randomUUID(), member, meeting);
    database.db().update("INSERT INTO attendance(id,member_id,event_id,semester_id,category,awarded_points) VALUES (?,?,?,?,'Service',1)",
        UUID.randomUUID(), member, meeting, semester);
    assertEquals(0, job.run());
    assertTrue(slack.calls.isEmpty());
  }

  @Test void anAppOutsideTheChannelIsShownToOfficersAndRetriedEvery15Minutes() {
    slack.answer(Answer.error("not_in_channel"));
    post("News", "body", "2026-11-10T17:30:00Z");
    post("More news", "body", "2026-11-10T17:31:00Z");
    assertEquals(0, job.run());
    assertEquals(1, slack.calls.size(), "stops at the first refusal");
    assertEquals(0, recorded(), "so both are tried again later");
    assertEquals(Map.of(Settings.SLACK_CHANNEL_ID, new Settings.Status(SlackChannel.NOT_IN_CHANNEL, Instant.parse("2026-11-10T18:00:00Z"))), job.status());

    at("2026-11-10T18:14:00Z");
    assertEquals(0, job.run());
    assertEquals(1, slack.calls.size(), "not retried every run");
    at("2026-11-10T18:15:00Z");
    assertEquals(2, job.run());
    assertEquals(List.of("New bulletin post: News", "New bulletin post: More news"), titles().subList(1, 3));
    assertEquals(Map.of(), job.status(), "a post that works clears the error");

    slack.answer(Answer.error("invalid_auth"));
    post("Later", "body", "2026-11-10T18:16:00Z");
    at("2026-11-10T18:20:00Z");
    job.run();
    assertEquals("Slack answered \"invalid_auth\". The app tries again every 15 minutes.", job.status().get(Settings.SLACK_CHANNEL_ID).message());
    setting(Settings.SLACK_CHANNEL_ID, "C0NEWCHANNEL", "2026-11-10T18:21:00Z");
    assertEquals(Map.of(), job.status(), "the error belongs to the old channel");
    assertEquals(1, job.run(), "a new channel is tried at once");
    assertEquals("C0NEWCHANNEL", slack.calls.getLast().message().get("channel").asString());
  }

  @Test void rateLimitsAreWaitedOut() {
    slack.answer(Answer.rateLimited("3"), Answer.rateLimited("120"));
    post("News", "body", "2026-11-10T17:30:00Z");
    assertEquals(1, job.run());
    assertEquals(List.of(Duration.ofSeconds(3), Duration.ofMinutes(1)), waits, "Retry-After, at most a minute");
    slack.answer(Answer.rateLimited("1"), Answer.rateLimited("1"), Answer.rateLimited("1"));
    post("More news", "body", "2026-11-10T17:40:00Z");
    assertEquals(0, job.run());
    assertEquals(SlackNotifications.ATTEMPTS - 1, waits.size() - 2);
    assertEquals(1, recorded(), "given up for now and tried later: only the first is recorded");
  }

  @Test void theSettingsAreValidatedAuditedAndHiddenWithoutTheToken() {
    var officer = database.member("Andrew Admin", "officer");
    var settings = database.bean(Settings.class);
    database.db().update("DELETE FROM settings");
    assertFalse(settings.flag(Settings.SLACK_CHANNEL_ENABLED));
    assertEquals("", settings.get(Settings.SLACK_CHANNEL_ID));
    assertEquals("ALL", settings.get(Settings.SLACK_CHANNEL_REMINDERS), "every event, for new installs");

    for (String bad : List.of("c0123abcd", "U0123ABCD", "C01", "C0123 ABCD", "#oapp")) {
      var refused = assertThrows(org.orgpoints.platform.ApiException.class, () -> settings.set(officer, Settings.SLACK_CHANNEL_ID, bad));
      assertEquals("INVALID_SETTING", refused.code, bad);
    }
    settings.set(officer, Settings.SLACK_CHANNEL_ID, " G0PRIVATE1 ");
    assertEquals("G0PRIVATE1", settings.get(Settings.SLACK_CHANNEL_ID));
    settings.set(officer, Settings.SLACK_CHANNEL_ID, "");
    assertEquals(List.of("Slack channel ID: Not set → G0PRIVATE1", "Slack channel ID: G0PRIVATE1 → Not set"),
        database.db().queryForList("SELECT detail FROM audit_log WHERE action='SETTING_CHANGED' ORDER BY created_at", String.class));

    var keys = settings.all().stream().map(s -> s.get("key")).toList();
    assertFalse(keys.contains(Settings.SLACK_CHANNEL_ID), "the test server has no Slack token");
    assertTrue(keys.contains(Settings.SLACK_ENABLED));

    var configured = new Settings(database.db(), new AuditLog(database.db()), new org.springframework.beans.factory.support.StaticListableBeanFactory(
        Map.of("slackChannel", job)).getBeanProvider(Settings.Owner.class));
    setting(Settings.SLACK_CHANNEL_ID, CHANNEL, "2026-11-10T17:00:00Z");
    database.db().update("INSERT INTO slack_channel_errors(channel_id,error,failed_at) VALUES (?,'not_in_channel','2026-11-10T17:58:00Z')", CHANNEL);
    var row = configured.all().stream().filter(s -> s.get("key").equals(Settings.SLACK_CHANNEL_ID)).findFirst().orElseThrow();
    assertEquals("TEXT", row.get("kind"));
    assertEquals(new Settings.Status(SlackChannel.NOT_IN_CHANNEL, Instant.parse("2026-11-10T17:58:00Z")), row.get("status"));
  }
}
