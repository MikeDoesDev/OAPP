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

/**
 * T39: organization-wide news in one Slack channel, once each, nothing personal. The clock starts at noon Central on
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
  /** The bold first line of each message posted, in order. */
  List<String> titles() {
    return slack.messages().stream().map(m -> m.substring(m.indexOf(':') + 1, m.indexOf('\n')).replace("*", "")).toList();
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

  @Test void newEventsArePostedOnceWithTheirDayAndTime() {
    UUID foodBank = created("Food bank & <friends>", "2026-11-18T15:00:00Z", "2026-11-10T17:30:00Z"); // Wednesday 9 am
    UUID holiday = created("Day of service", "2026-11-21T06:00:00Z", "2026-11-10T17:40:00Z");
    database.db().update("UPDATE events SET all_day=true WHERE id=?", holiday);
    assertEquals(2, job.run());
    assertEquals("*New event: Food bank &amp; &lt;friends&gt;*\nWednesday, Nov 18 at 9:00 am\n<https://points.example.org/events/" + foodBank
        + "|Open in One Army Points>", slack.calls.getFirst().message().get("text").asString());
    assertEquals("*New event: Day of service*\nSaturday, Nov 21, all day\n<https://points.example.org/events/" + holiday
        + "|Open in One Army Points>", last());

    assertEquals(0, job.run());
    assertEquals(0, job(slack.api()).run(), "a restarted server doesn't post it again");
    database.db().update("UPDATE events SET title='Food bank (moved)' WHERE id=?", foodBank);
    assertEquals(0, job.run(), "an edit is not a new event");
    assertEquals(2, slack.messages().size());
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
    assertTrue(slack.calls.isEmpty());

    at("2026-11-12T18:00:00Z");
    created("Created two days ago", "2026-11-20T01:00:00Z", "2026-11-10T18:00:00Z");
    assertEquals(0, job.run(), "a server that slept doesn't post what is more than a day old");
    assertEquals(0, recorded());
  }

  @Test void newEventsFollowTheSwitchAndQuietHours() {
    created("Chapter meeting", "2026-11-18T01:00:00Z", "2026-11-10T17:30:00Z");
    setting(Settings.SLACK_CHANNEL_ENABLED, "false", "2026-11-10T17:00:00Z");
    assertEquals(0, job.run(), "switch off");
    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-10T17:45:00Z");
    assertEquals(0, job.run(), "created before the switch went on again");
    created("Food bank", "2026-11-18T15:00:00Z", "2026-11-10T17:50:00Z");
    assertEquals(1, job.run());
    assertEquals(List.of("New event: Food bank"), titles());

    at("2026-11-11T05:00:00Z"); // 11 pm Central
    created("Late addition", "2026-11-19T01:00:00Z", "2026-11-11T04:30:00Z");
    assertEquals(0, job.run());
    at("2026-11-11T13:00:00Z"); // 7 am
    assertEquals(1, job.run());
    assertEquals("New event: Late addition", titles().getLast());
  }

  @Test void theDatabaseRecordsWhenAnEventIsCreated() {
    UUID id = event("Chapter meeting", "2026-11-18T01:00:00Z", false);
    database.db().update("UPDATE events SET created_at=DEFAULT WHERE id=?", id);
    assertNotNull(database.db().queryForObject("SELECT created_at FROM events WHERE id=?", Timestamp.class, id));
  }

  @Test void theWeeklyDigestListsTheWeeksEventsOnceFromMonday8am() {
    setting(Settings.SLACK_CHANNEL_REMINDERS, "OFF", "2026-11-01T00:00:00Z");
    event("Chapter meeting", "2026-11-17T01:00:00Z", true); // Monday 16th, 7 pm
    event("Food bank", "2026-11-18T15:00:00Z", false); // Wednesday 9 am
    UUID cancelled = event("Cancelled social", "2026-11-19T01:00:00Z", false);
    cancel(cancelled);
    event("Last Sunday", "2026-11-16T05:00:00Z", false); // Sunday 15th, 11 pm: last week
    event("Next Monday", "2026-11-23T07:00:00Z", false); // Monday 23rd, 1 am: next week
    database.db().update("UPDATE events SET location=NULL WHERE title='Food bank'");

    at("2026-11-16T13:59:00Z"); // Monday 7:59 am
    assertEquals(0, job.run());
    at("2026-11-16T14:00:00Z");
    assertEquals(1, job.run());
    assertEquals("""
        *This week's events*
        • *Chapter meeting*: Monday 7:00 pm, Rudder 601 · Mandatory
        • *Food bank*: Wednesday 9:00 am
        <https://points.example.org/events|Open in One Army Points>""", last());
    at("2026-11-16T20:00:00Z");
    assertEquals(0, job.run(), "once a week");
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM slack_channel_posts WHERE source_key='digest:2026-W47'", Integer.class));

    at("2026-11-23T14:00:00Z"); // a week with only "Next Monday"
    assertEquals(1, job.run());
    assertTrue(last().contains("Next Monday"));
    at("2026-11-30T14:00:00Z"); // an empty week
    assertEquals(0, job.run());
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM slack_channel_posts WHERE source_key='digest:2026-W49'", Integer.class),
        "an empty week uses up its digest, so an event added later that day doesn't start one");
    event("Late addition", "2026-12-02T00:00:00Z", false);
    assertEquals(0, job.run());
    assertEquals(2, slack.messages().size());
  }

  @Test void aSleepingServerCatchesUpOnTheDigestThatDayButNotLater() {
    setting(Settings.SLACK_CHANNEL_REMINDERS, "OFF", "2026-11-01T00:00:00Z");
    event("Chapter meeting", "2026-11-18T01:00:00Z", true);
    at("2026-11-16T22:00:00Z"); // Monday 4 pm
    assertEquals(1, job.run());
    event("Chapter meeting 2", "2026-11-25T01:00:00Z", true);
    at("2026-11-24T14:00:00Z"); // asleep all of Monday 23rd: no digest on Tuesday
    assertEquals(0, job.run());
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM slack_channel_posts WHERE source_key='digest:2026-W48'", Integer.class));

    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-30T15:00:00Z"); // switched on Monday 9 am
    event("Chapter meeting 3", "2026-12-02T01:00:00Z", true);
    at("2026-11-30T16:00:00Z");
    assertEquals(0, job.run(), "this week's digest was due before the switch went on");
  }

  @Test void remindersFollowTheSettingAndNeverCancelledOrStartedEvents() {
    setting(Settings.SLACK_CHANNEL_ENABLED, "true", "2026-11-10T12:00:00Z");
    event("Chapter meeting", "2026-11-10T20:00:00Z", true); // 2 pm: reminder at noon
    event("Social", "2026-11-10T20:00:00Z", false);
    cancel(event("Cancelled meeting", "2026-11-10T20:00:00Z", true));
    event("Started meeting", "2026-11-10T17:59:00Z", true);

    assertEquals(1, job.run(), "mandatory only, by default");
    UUID meeting = database.db().queryForObject("SELECT id FROM events WHERE title='Chapter meeting'", UUID.class);
    assertEquals("*Reminder: Chapter meeting*\nToday at 2:00 pm in Rudder 601 · Mandatory\n<https://points.example.org/events/" + meeting
        + "|Open in One Army Points>", last());
    setting(Settings.SLACK_CHANNEL_REMINDERS, "ALL", "2026-11-10T18:00:00Z");
    assertEquals(1, job.run());
    assertEquals("Reminder: Social", titles().getLast());
    setting(Settings.SLACK_CHANNEL_REMINDERS, "OFF", "2026-11-10T18:00:00Z");
    event("Another meeting", "2026-11-10T19:00:00Z", true);
    assertEquals(0, job.run());
    assertEquals(2, slack.messages().size());

    setting(Settings.SLACK_CHANNEL_REMINDERS, "MANDATORY", "2026-11-10T18:00:00Z");
    at("2026-11-11T10:30:00Z"); // 4:30 am Central: reminders don't wait for quiet hours
    event("Sunrise run", "2026-11-11T12:30:00Z", true);
    assertEquals(1, job.run());
    assertTrue(last().contains("Today at 6:30 am in Rudder 601"));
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
    assertEquals("MANDATORY", settings.get(Settings.SLACK_CHANNEL_REMINDERS));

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
