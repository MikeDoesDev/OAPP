package org.orgpoints.notifications;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.notifications.PushSubscriptionsTest.FakeSender;
import org.orgpoints.officer.Settings;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** T12: what reaches members' phones, when, and only once. The clock starts at noon Central on Tuesday 10 November. */
class PushNotificationsTest {
  static TestDatabase database;
  FakeSender sender;
  PushSubscriptions push;
  PushNotifications job;
  NotificationService notifications;
  UUID semester, member, other;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }
  @BeforeEach void seed() {
    database.reset();
    sender = new FakeSender();
    push = new PushSubscriptions(database.db(), database.clock(), sender, Runnable::run);
    job = new PushNotifications(database.db(), database.clock(), push);
    notifications = database.bean(NotificationService.class);
    semester = database.semester("Fall 2026", "2026-08-01", "2026-12-31");
    member = database.member("Alex", "member").id();
    other = database.member("Blake", "member").id();
    device(member, 1, "2026-11-01T00:00:00Z");
    device(other, 2, "2026-11-01T00:00:00Z");
    setting(Settings.PUSH_ENABLED, "true", "2026-11-10T17:00:00Z");
  }

  void at(String instant) { database.clock().set(instant); }
  void setting(String key, String value, String updatedAt) {
    database.db().update("""
        INSERT INTO settings(key,value,updated_at) VALUES (?,?,?::timestamptz)
        ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at""", key, value, updatedAt);
  }
  void device(UUID who, int n, String createdAt) {
    database.db().update("INSERT INTO push_subscriptions(id,member_id,endpoint,p256dh,auth,created_at) VALUES (?,?,?,?,?,?::timestamptz)",
        UUID.randomUUID(), who, PushSubscriptionsTest.endpoint(n), PushSubscriptionsTest.P256DH, PushSubscriptionsTest.AUTH, createdAt);
  }
  UUID post(String title, String createdAt) {
    UUID id = UUID.randomUUID();
    database.db().update("INSERT INTO communication_posts(id,author_id,title,body,created_at,updated_at) VALUES (?,?,?,'body',?::timestamptz,?::timestamptz)",
        id, other, title, createdAt, createdAt);
    return id;
  }
  UUID event(String title, String startsAt, boolean mandatory) {
    UUID id = UUID.randomUUID();
    Instant start = Instant.parse(startsAt);
    database.db().update("""
        INSERT INTO events(id,semester_id,title,category,points,opens_at,closes_at,starts_at,ends_at,token_hash,created_by,mandatory,location)
        VALUES (?,?,?,'Service',1,?,?,?,?,?,?,?,'Rudder 601')""", id, semester, title,
        java.sql.Timestamp.from(start.minusSeconds(4 * 3600)), java.sql.Timestamp.from(start.plusSeconds(3600)),
        java.sql.Timestamp.from(start), java.sql.Timestamp.from(start.plusSeconds(3600)), "token-" + id, other, mandatory);
    return id;
  }
  /** Who received what: "<device number>:<title>" per message sent. */
  List<String> sent() {
    return java.util.stream.IntStream.range(0, sender.sent.size())
        .mapToObj(i -> sender.sent.get(i).endpoint().replaceAll(".*device-", "") + ":" + json(sender.payloads.get(i)).get("title").asString()).toList();
  }
  static JsonNode json(byte[] payload) { return new ObjectMapper().readTree(payload); }
  int ledger() { return database.db().queryForObject("SELECT count(*) FROM push_deliveries", Integer.class); }

  @Test void sendsEachNewItemOnceToEveryDeviceEvenAcrossRestarts() {
    device(member, 3, "2026-11-02T00:00:00Z");
    post("Dues are due Friday", "2026-11-10T17:30:00Z");
    assertEquals(3, job.run());
    assertEquals(List.of("1:New bulletin post", "2:New bulletin post", "3:New bulletin post"), sent().stream().sorted().toList());
    var message = json(sender.payloads.getFirst());
    assertEquals("Dues are due Friday", message.get("body").asString());
    assertEquals("/more/bulletin", message.get("url").asString());
    assertTrue(message.get("tag").asString().matches("[A-Za-z0-9_-]{1,32}"), "a valid Topic header");
    assertEquals(4, message.size(), "title, body, url and tag only");
    assertEquals(2, ledger(), "one row per member and item");
    assertEquals(0, job.run());
    assertEquals(0, new PushNotifications(database.db(), database.clock(), push).run(), "a restarted server doesn't send it again");
    assertEquals(3, sender.sent.size());
  }

  @Test void nothingIsSentWhileTheSwitchIsOffOrPushIsNotSetUp() {
    setting(Settings.PUSH_ENABLED, "false", "2026-11-10T17:00:00Z");
    post("News", "2026-11-10T17:30:00Z");
    assertEquals(0, job.run());
    assertEquals(0, ledger());
    setting(Settings.PUSH_ENABLED, "true", "2026-11-10T17:00:00Z");
    var unconfigured = new PushNotifications(database.db(), database.clock(), new PushSubscriptions(database.db(), database.clock(), null, Runnable::run));
    assertEquals(0, unconfigured.run());
    assertEquals(0, ledger());
  }

  @Test void itemsFromBeforeTheSwitchOrBeforeTheMembersFirstDeviceAreNeverSent() {
    post("Old news", "2026-11-10T16:00:00Z"); // before the switch went on
    UUID newcomer = database.member("Casey", "member").id();
    device(newcomer, 4, "2026-11-10T17:45:00Z");
    post("Earlier today", "2026-11-10T17:30:00Z"); // after the switch, before Casey's device
    post("Just now", "2026-11-10T17:55:00Z");
    job.run();
    assertEquals(List.of("1:New bulletin post", "1:New bulletin post", "2:New bulletin post", "2:New bulletin post", "4:New bulletin post"),
        sent().stream().sorted().toList());
    assertFalse(sender.payloads.stream().anyMatch(p -> json(p).get("body").asString().equals("Old news")));
    // Turning the switch off and on again doesn't flood either.
    setting(Settings.PUSH_ENABLED, "true", "2026-11-10T18:00:00Z");
    post("Missed while off", "2026-11-10T17:58:00Z");
    assertEquals(0, job.run());
  }

  @Test void eachMembersOwnPreferencesApplyAndTheRecapCanBeTurnedOff() {
    notifications.preference(member, NotificationService.Type.POST, false);
    notifications.preference(member, NotificationService.Type.RECAP, false);
    post("News", "2026-11-10T17:30:00Z");
    at("2026-12-17T14:00:00Z"); // the recap is ready two weeks before 31 December
    job.run();
    assertEquals(List.of("2:New bulletin post", "2:Your Fall 2026 recap is ready"), sent().stream().sorted().toList());
  }

  @Test void decisionsGoOnlyToTheirOwnerWithSpecificWording() {
    UUID meeting = event("Chapter meeting", "2026-11-12T01:00:00Z", true); // Wednesday 11 November, 7 pm Central
    database.db().update("INSERT INTO absence_requests(id,member_id,event_id,reason,status,decided_at) VALUES (?,?,?,'private reason','APPROVED','2026-11-10T17:30:00Z')",
        UUID.randomUUID(), member, meeting);
    database.db().update("""
        INSERT INTO point_requests(id,member_id,semester_id,kind,category,points,activity_date,description,status,decided_at)
        VALUES (?,?,?,'OTHER','Service',3,'2026-11-09','Food bank shift','DENIED','2026-11-10T17:40:00Z')""", UUID.randomUUID(), other, semester);
    job.run();
    assertEquals(List.of("1:Absence excused", "2:Point request denied"), sent().stream().sorted().toList());
    var absence = sender.payloads.stream().map(PushNotificationsTest::json).filter(m -> m.get("title").asString().equals("Absence excused")).findFirst().orElseThrow();
    assertEquals("Your absence for Chapter meeting on Wednesday, Nov 11 was excused.", absence.get("body").asString());
    assertEquals("/events/" + meeting, absence.get("url").asString());
    assertFalse(sender.payloads.stream().anyMatch(p -> new String(p).contains("private reason")));
    var point = sender.payloads.stream().map(PushNotificationsTest::json).filter(m -> m.get("title").asString().startsWith("Point")).findFirst().orElseThrow();
    assertEquals("Food bank shift", point.get("body").asString(), "their own words, never points");
  }

  @Test void alumniInactiveMembersAndBuddyItemsGetNothing() {
    database.db().update("UPDATE members SET active=false, alumni_since='2026-05-15' WHERE id=?", member);
    database.db().update("UPDATE members SET active=false WHERE id=?", other);
    post("News", "2026-11-10T17:30:00Z");
    event("Chapter meeting", "2026-11-10T19:00:00Z", true);
    assertEquals(0, job.run());
    database.db().update("UPDATE members SET active=true, alumni_since=NULL WHERE id IN (?,?)", member, other);
    setting(Settings.BUDDIES, "EVERYONE", "2026-11-01T00:00:00Z");
    database.db().update("INSERT INTO buddy_pairs(id,semester_id,member_a,member_b,invited_by,created_at) VALUES (?,?,?,?,?,'2026-11-10T17:50:00Z')",
        UUID.randomUUID(), semester, other, member, other);
    assertTrue(notifications.feed(member, semester).items().stream().anyMatch(n -> n.type() == NotificationService.Type.BUDDY), "it is in the app");
    job.run();
    assertFalse(sent().stream().anyMatch(s -> s.contains("buddies")), "but not on the phone");
  }

  @Test void quietHoursHoldItemsUntilSevenInTheMorning() {
    at("2026-11-11T05:00:00Z"); // 11 pm Central
    post("Late news", "2026-11-11T04:30:00Z");
    assertEquals(0, job.run());
    at("2026-11-11T12:58:00Z"); // 6:58 am
    assertEquals(0, job.run());
    at("2026-11-11T13:00:00Z"); // 7 am
    assertEquals(2, job.run());
    setting(Settings.PUSH_QUIET_HOURS, "false", "2026-11-01T00:00:00Z");
    at("2026-11-12T05:00:00Z");
    post("Even later news", "2026-11-12T04:30:00Z");
    assertEquals(2, job.run(), "quiet hours switched off");
  }

  @Test void oneReminderBeforeAMandatoryEventToThoseWhoHaventCheckedInOrBeenExcused() {
    UUID meeting = event("Chapter meeting", "2026-11-11T01:00:00Z", true); // 7 pm Central today
    event("Social", "2026-11-11T01:00:00Z", false);
    UUID cancelled = event("Cancelled meeting", "2026-11-11T01:00:00Z", true);
    database.db().update("UPDATE events SET closed=true, closed_at='2026-11-10T12:00:00Z' WHERE id=?", cancelled);
    UUID checkedIn = database.member("Casey", "member").id(), excused = database.member("Drew", "member").id();
    device(checkedIn, 3, "2026-11-01T00:00:00Z");
    device(excused, 4, "2026-11-01T00:00:00Z");
    database.db().update("INSERT INTO attendance(id,member_id,event_id,semester_id,category,awarded_points) VALUES (?,?,?,?,'Service',1)", UUID.randomUUID(), checkedIn, meeting, semester);
    database.db().update("INSERT INTO absence_requests(id,member_id,event_id,reason,status,decided_at) VALUES (?,?,?,'x','APPROVED','2026-11-01T00:00:00Z')", UUID.randomUUID(), excused, meeting);
    sender.sent.clear();
    at("2026-11-10T22:59:00Z"); // 2 hours and 1 minute before
    job.run();
    assertFalse(sent().stream().anyMatch(s -> s.contains("Mandatory")));
    at("2026-11-10T23:00:00Z");
    job.run();
    var reminders = sent().stream().filter(s -> s.contains("Mandatory")).sorted().toList();
    assertEquals(List.of("1:Mandatory: Chapter meeting", "2:Mandatory: Chapter meeting"), reminders);
    var message = sender.payloads.stream().map(PushNotificationsTest::json).filter(m -> m.get("title").asString().startsWith("Mandatory")).findFirst().orElseThrow();
    assertEquals("Today at 7:00 pm in Rudder 601", message.get("body").asString());
    assertEquals("/events/" + meeting, message.get("url").asString());
    at("2026-11-10T23:30:00Z");
    assertEquals(0, job.run(), "only one reminder");
  }

  @Test void theReminderTimeIsASetting() {
    setting(Settings.PUSH_REMINDER_HOURS, "24", "2026-11-01T00:00:00Z");
    event("Chapter meeting", "2026-11-11T17:00:00Z", true); // 11 am tomorrow
    job.run();
    var message = sender.payloads.stream().map(PushNotificationsTest::json).filter(m -> m.get("title").asString().startsWith("Mandatory")).findFirst().orElseThrow();
    assertEquals("Tomorrow at 11:00 am in Rudder 601", message.get("body").asString());
  }

  @Test void earlyMorningEventsAreRemindedDuringQuietHoursOthersWaitUntilSeven() {
    event("Sunrise run", "2026-11-11T12:30:00Z", true); // 6:30 am Central: reminder at 4:30 am
    event("Breakfast meeting", "2026-11-11T14:00:00Z", true); // 8 am: reminder at 6 am, held until 7
    at("2026-11-11T10:30:00Z");
    job.run();
    assertEquals(List.of("1:Mandatory: Sunrise run", "2:Mandatory: Sunrise run"), sent().stream().sorted().toList());
    at("2026-11-11T12:00:00Z");
    job.run();
    assertEquals(2, sender.sent.size());
    at("2026-11-11T13:00:00Z");
    job.run();
    assertEquals(4, sender.sent.size());
  }

  @Test void afterASleepWhatIsDueGoesOutButRemindersForEventsThatStartedDont() {
    event("Chapter meeting", "2026-11-10T20:00:00Z", true); // 2 pm Central; reminder due at noon
    at("2026-11-10T21:00:00Z"); // the server slept through it
    post("Posted while asleep", "2026-11-10T19:00:00Z");
    job.run();
    assertEquals(List.of("1:New bulletin post", "2:New bulletin post"), sent().stream().sorted().toList());
  }

  @Test void wordingIsShortAndInCentralTime() {
    Instant now = Instant.parse("2026-11-10T18:00:00Z");
    assertEquals("Today", PushCopy.day(Instant.parse("2026-11-11T05:59:00Z"), now));
    assertEquals("Tomorrow", PushCopy.day(Instant.parse("2026-11-11T06:00:00Z"), now));
    assertEquals("Thursday", PushCopy.day(Instant.parse("2026-11-12T18:00:00Z"), now));
    assertEquals("7:00 pm", PushCopy.time(Instant.parse("2026-11-11T01:00:00Z")));
    assertNotEquals(PushCopy.tag("post:a"), PushCopy.tag("post:b"));
    var item = new PushCopy.Item("point:x", NotificationService.Type.REQUEST_DECISION, "Point request approved", "/attendance", "a".repeat(300), null);
    assertEquals(120, PushCopy.of(item, now).body().length());
    assertNull(PushNotifications.quietEnds(now));
    assertEquals(Instant.parse("2026-11-11T13:00:00Z"), PushNotifications.quietEnds(Instant.parse("2026-11-11T04:00:00Z")));
    assertEquals(Instant.parse("2026-11-11T13:00:00Z"), PushNotifications.quietEnds(Instant.parse("2026-11-11T10:00:00Z")));
  }
}
