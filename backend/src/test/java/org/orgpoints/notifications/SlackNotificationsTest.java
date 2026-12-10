package org.orgpoints.notifications;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.notifications.FakeSlack.Answer;
import org.orgpoints.notifications.PushSubscriptionsTest.FakeSender;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;

/**
 * T17: Slack gets exactly what phones get, once per channel, and connecting looks a member up only when they ask. The
 * clock starts at noon Central on Tuesday 10 November. Slack is a fake server on localhost.
 */
class SlackNotificationsTest {
  static TestDatabase database;
  static FakeSlack slack;
  static final String APP = "https://points.example.org/";
  List<Duration> waits;
  SlackNotifications job;
  SlackAccounts accounts;
  NotificationService notifications;
  UUID semester, member, other;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); slack = new FakeSlack(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); if (slack != null) slack.close(); }
  @BeforeEach void seed() {
    database.reset();
    slack.calls.clear();
    slack.users.clear();
    waits = new ArrayList<>();
    job = job(slack.api());
    accounts = new SlackAccounts(database.db(), database.clock(), slack.api());
    notifications = database.bean(NotificationService.class);
    semester = database.semester("Fall 2026", "2026-08-01", "2026-12-31");
    member = database.member("Alex", "member").id();
    other = database.member("Blake", "member").id();
    link(member, "UALEX", "2026-11-01T00:00:00Z");
    link(other, "UBLAKE", "2026-11-01T00:00:00Z");
    setting(Settings.SLACK_ENABLED, "true", "2026-11-10T17:00:00Z");
  }

  SlackNotifications job(SlackApi api) {
    return new SlackNotifications(database.db(), database.clock(), api, APP, Runnable::run, waits::add);
  }
  void at(String instant) { database.clock().set(instant); }
  void setting(String key, String value, String updatedAt) {
    database.db().update("""
        INSERT INTO settings(key,value,updated_at) VALUES (?,?,?::timestamptz)
        ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=EXCLUDED.updated_at""", key, value, updatedAt);
  }
  void link(UUID who, String slackUser, String linkedAt) {
    database.db().update("INSERT INTO slack_accounts(member_id,slack_user_id,linked_at) VALUES (?,?,?::timestamptz)", who, slackUser, linkedAt);
  }
  void post(String title, String createdAt) {
    database.db().update("INSERT INTO communication_posts(id,author_id,title,body,created_at,updated_at) VALUES (?,?,?,'body',?::timestamptz,?::timestamptz)",
        UUID.randomUUID(), other, title, createdAt, createdAt);
  }
  UUID event(String title, String startsAt) {
    UUID id = UUID.randomUUID();
    Instant start = Instant.parse(startsAt);
    database.db().update("""
        INSERT INTO events(id,semester_id,title,category,points,opens_at,closes_at,starts_at,ends_at,token_hash,created_by,mandatory,location)
        VALUES (?,?,?,'Service',1,?,?,?,?,?,?,true,'Rudder 601')""", id, semester, title,
        java.sql.Timestamp.from(start.minusSeconds(4 * 3600)), java.sql.Timestamp.from(start.plusSeconds(3600)),
        java.sql.Timestamp.from(start), java.sql.Timestamp.from(start.plusSeconds(3600)), "token-" + id, other);
    return id;
  }
  /** "<Slack user>:<bold title>" per message sent, sorted. */
  List<String> sent() {
    return slack.messages().stream().map(m -> m.substring(0, m.indexOf('\n')).replace("*", "")).sorted().toList();
  }
  boolean linked(UUID who) { return !database.db().queryForList("SELECT 1 FROM slack_accounts WHERE member_id=?", Integer.class, who).isEmpty(); }
  String code(Runnable action) { return assertThrows(ApiException.class, action::run).code; }

  @Test void sendsEachItemOncePerChannelEvenAcrossRestarts() {
    database.db().update("INSERT INTO push_subscriptions(id,member_id,endpoint,p256dh,auth,created_at) VALUES (?,?,?,?,?,'2026-11-01T00:00:00Z')",
        UUID.randomUUID(), member, PushSubscriptionsTest.endpoint(1), PushSubscriptionsTest.P256DH, PushSubscriptionsTest.AUTH);
    setting(Settings.PUSH_ENABLED, "true", "2026-11-10T17:00:00Z");
    var phone = new FakeSender();
    var push = new PushNotifications(database.db(), database.clock(), new PushSubscriptions(database.db(), database.clock(), phone, Runnable::run));
    post("Dues are due Friday", "2026-11-10T17:30:00Z");

    assertEquals(2, job.run());
    assertEquals(1, push.run(), "the phone still gets it too");
    assertEquals(List.of("UALEX:New bulletin post", "UBLAKE:New bulletin post"), sent());
    var call = slack.calls.getFirst();
    assertEquals("Bearer " + FakeSlack.TOKEN, call.authorization());
    assertFalse(call.message().get("unfurl_links").asBoolean());
    assertEquals("*New bulletin post*\nDues are due Friday\n<https://points.example.org/more/bulletin|Open in One Army Points>",
        call.message().get("text").asString());
    assertEquals(3, database.db().queryForObject("SELECT count(*) FROM push_deliveries", Integer.class), "one row per member, item and channel");
    assertEquals(List.of("push", "slack"), database.db().queryForList("SELECT channel FROM push_deliveries WHERE member_id=? ORDER BY channel", String.class, member));

    assertEquals(0, job.run());
    assertEquals(0, push.run());
    assertEquals(0, job(slack.api()).run(), "a restarted server doesn't send it again");
    assertEquals(2, slack.messages().size());
  }

  @Test void nothingIsSentWithoutTheSwitchOrTheToken() {
    setting(Settings.SLACK_ENABLED, "false", "2026-11-10T17:00:00Z");
    post("News", "2026-11-10T17:30:00Z");
    assertEquals(0, job.run());
    setting(Settings.SLACK_ENABLED, "true", "2026-11-10T17:00:00Z");
    assertEquals(0, job(slack.api("")).run());
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM push_deliveries", Integer.class));
    assertTrue(slack.calls.isEmpty());
    var configured = database.bean(SlackAccounts.class);
    assertEquals(new SlackAccounts.Status(false, false, null, java.util.Map.of()), configured.status(member), "hidden without a token");
    assertEquals("SLACK_OFF", code(() -> configured.connect(member)));
  }

  @Test void itemsFromBeforeTheSwitchOrBeforeConnectingAreNeverSent() {
    post("Old news", "2026-11-10T16:00:00Z"); // before the switch
    UUID newcomer = database.member("Casey", "member").id();
    link(newcomer, "UCASEY", "2026-11-10T17:45:00Z");
    post("Earlier today", "2026-11-10T17:30:00Z"); // after the switch, before Casey connected
    post("Just now", "2026-11-10T17:55:00Z");
    job.run();
    assertEquals(5, slack.messages().size());
    assertEquals(1, slack.messages().stream().filter(m -> m.startsWith("UCASEY:")).count());
    assertFalse(slack.messages().stream().anyMatch(m -> m.contains("Old news")));
  }

  @Test void preferencesApplyAndATypeCanBeTurnedOffForSlackOnly() {
    notifications.preference(member, NotificationService.Type.POST, false); // off everywhere
    accounts.preference(other, NotificationService.Type.POST, false); // off in Slack only
    post("News", "2026-11-10T17:30:00Z");
    assertEquals(0, job.run());
    assertTrue(slack.calls.isEmpty());
    assertFalse(accounts.status(other).types().get(NotificationService.Type.POST));
    assertTrue(notifications.preferences(other).get(NotificationService.Type.POST), "still in the app and on the phone");
    accounts.preference(other, NotificationService.Type.POST, true);
    assertEquals(0, job.run(), "turning it back on doesn't send old items");
    post("More news", "2026-11-10T17:50:00Z");
    job.run();
    assertEquals(List.of("UBLAKE:New bulletin post"), sent());
    assertEquals("NOTIFICATIONS", code(() -> accounts.preference(member, NotificationService.Type.BUDDY, true)));
  }

  @Test void turningATypeBackOnSendsAtMostADaysWorthOnBothChannels() {
    database.db().update("INSERT INTO push_subscriptions(id,member_id,endpoint,p256dh,auth,created_at) VALUES (?,?,?,?,?,'2026-11-01T00:00:00Z')",
        UUID.randomUUID(), member, PushSubscriptionsTest.endpoint(1), PushSubscriptionsTest.P256DH, PushSubscriptionsTest.AUTH);
    setting(Settings.PUSH_ENABLED, "true", "2026-11-10T17:00:00Z");
    var phone = new FakeSender();
    var push = new PushNotifications(database.db(), database.clock(), new PushSubscriptions(database.db(), database.clock(), phone, Runnable::run));
    notifications.preference(member, NotificationService.Type.POST, false);
    notifications.preference(other, NotificationService.Type.POST, false);
    post("Yesterday's news", "2026-11-10T17:30:00Z");
    at("2026-11-11T18:00:00Z");
    post("Today's news", "2026-11-11T17:00:00Z");
    assertEquals(0, job.run() + push.run());
    notifications.preference(member, NotificationService.Type.POST, true);
    notifications.preference(other, NotificationService.Type.POST, true);
    job.run();
    push.run();
    assertEquals(2, slack.messages().size());
    assertTrue(slack.messages().stream().allMatch(m -> m.contains("Today's news")));
    assertEquals(1, phone.payloads.size());
    assertTrue(new String(phone.payloads.getFirst()).contains("Today's news"));
  }

  @Test void decisionsGoOnlyToTheirOwnerWithThePhonesWording() {
    UUID meeting = event("Chapter meeting", "2026-11-12T01:00:00Z");
    database.db().update("INSERT INTO absence_requests(id,member_id,event_id,reason,status,decided_at) VALUES (?,?,?,'private reason','APPROVED','2026-11-10T17:30:00Z')",
        UUID.randomUUID(), member, meeting);
    job.run();
    assertEquals(List.of("UALEX:*Absence excused*\nYour absence for Chapter meeting on Wednesday, Nov 11 was excused.\n<https://points.example.org/events/"
        + meeting + "|Open in One Army Points>"), slack.messages());
  }

  @Test void alumniInactiveMembersAndBuddyItemsGetNothing() {
    database.db().update("UPDATE members SET active=false, alumni_since='2026-05-15' WHERE id=?", member);
    database.db().update("UPDATE members SET active=false WHERE id=?", other);
    post("News", "2026-11-10T17:30:00Z");
    event("Chapter meeting", "2026-11-10T19:00:00Z");
    assertEquals(0, job.run());
    database.db().update("UPDATE members SET active=true, alumni_since=NULL WHERE id IN (?,?)", member, other);
    setting(Settings.BUDDIES, "EVERYONE", "2026-11-01T00:00:00Z");
    database.db().update("INSERT INTO buddy_pairs(id,semester_id,member_a,member_b,invited_by,created_at) VALUES (?,?,?,?,?,'2026-11-10T17:50:00Z')",
        UUID.randomUUID(), semester, other, member, other);
    job.run();
    assertFalse(slack.messages().stream().anyMatch(m -> m.contains("buddies")));
  }

  @Test void quietHoursAndRemindersFollowThePhoneRules() {
    at("2026-11-11T05:00:00Z"); // 11 pm Central
    post("Late news", "2026-11-11T04:30:00Z");
    event("Sunrise run", "2026-11-11T12:30:00Z"); // 6:30 am: its reminder still goes at 4:30 am
    UUID excused = database.member("Drew", "member").id();
    link(excused, "UDREW", "2026-11-01T00:00:00Z");
    UUID breakfast = event("Breakfast meeting", "2026-11-11T14:00:00Z"); // 8 am: reminder at 6 am, held until 7
    database.db().update("INSERT INTO absence_requests(id,member_id,event_id,reason,status,decided_at) VALUES (?,?,?,'x','APPROVED','2026-11-01T00:00:00Z')",
        UUID.randomUUID(), excused, breakfast);
    assertEquals(0, job.run());
    at("2026-11-11T10:30:00Z");
    job.run();
    assertEquals(List.of("UALEX:Mandatory: Sunrise run", "UBLAKE:Mandatory: Sunrise run", "UDREW:Mandatory: Sunrise run"), sent());
    assertTrue(slack.messages().getFirst().contains("Today at 6:30 am in Rudder 601"));
    at("2026-11-11T13:00:00Z"); // 7 am
    job.run();
    assertEquals(8, slack.messages().size(), "the news, and the breakfast reminder except for Drew, who was excused");
    assertFalse(slack.messages().stream().anyMatch(m -> m.startsWith("UDREW:*Mandatory: Breakfast")));
    at("2026-11-11T13:30:00Z");
    assertEquals(0, job.run(), "only one reminder");
  }

  @Test void rateLimitsAreWaitedOutThenGivenUp() {
    slack.answer(Answer.rateLimited("3"), Answer.rateLimited("120"));
    post("News", "2026-11-10T17:30:00Z");
    job.run();
    assertEquals(List.of(Duration.ofSeconds(3), Duration.ofMinutes(1)), waits, "Retry-After, at most a minute");
    assertEquals(4, slack.messages().size(), "the first message after two waits, then the second");
    waits.clear();
    slack.calls.clear();
    slack.answer(Answer.rateLimited("1"), Answer.rateLimited("1"), Answer.rateLimited("1"));
    post("More news", "2026-11-10T17:40:00Z");
    job.run();
    assertEquals(SlackNotifications.ATTEMPTS - 1, waits.size());
    assertEquals(SlackNotifications.ATTEMPTS + 1, slack.messages().size(), "one message given up after three tries, the other sent");
  }

  @Test void aMemberWhoseSlackAccountIsGoneIsDisconnectedButTokenErrorsKeepEveryone() {
    slack.answer(Answer.error("account_inactive"), Answer.error("invalid_auth"));
    post("News", "2026-11-10T17:30:00Z");
    job.run();
    assertTrue(linked(member) && linked(other), "the token's problem, not theirs");
    slack.answer(Answer.error("user_not_found"));
    post("More news", "2026-11-10T17:40:00Z");
    job.run();
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM slack_accounts", Integer.class), "the member Slack couldn't find is forgotten");
  }

  @Test void connectingLooksUpTheMembersOwnEmailAndDisconnectingForgetsIt() {
    database.db().update("DELETE FROM slack_accounts");
    var status = accounts.status(member);
    assertEquals(new SlackAccounts.Status(true, false, "alex@example.com", status.types()), status);
    assertTrue(slack.calls.isEmpty(), "nobody is looked up until they ask");

    assertEquals("SLACK_NOT_FOUND", code(() -> accounts.connect(member)));
    var notFound = assertThrows(ApiException.class, () -> accounts.connect(member));
    assertEquals("No Slack account with alex@example.com in the One Army workspace. Use that email in Slack, then try again.", notFound.getMessage());

    slack.users.put("alex@example.com", "UALEX");
    assertTrue(accounts.connect(member).connected());
    assertEquals("alex@example.com", slack.calls.getLast().email());
    assertEquals("UALEX", database.db().queryForObject("SELECT slack_user_id FROM slack_accounts WHERE member_id=?", String.class, member));
    assertFalse(linked(other));

    accounts.disconnect(member);
    assertFalse(linked(member));
    assertFalse(accounts.status(member).connected());

    slack.users.put("blake@example.com", "UDELETED");
    assertEquals("SLACK_NOT_FOUND", code(() -> accounts.connect(other)), "a deactivated Slack account counts as none");
  }

  @Test void onlyActiveMembersConnectAndOnlyWhileSlackIsOn() {
    database.db().update("DELETE FROM slack_accounts");
    slack.users.put("alex@example.com", "UALEX");
    database.db().update("UPDATE members SET active=false, alumni_since='2026-05-15' WHERE id=?", member);
    var refused = assertThrows(ApiException.class, () -> accounts.connect(member));
    assertEquals(org.springframework.http.HttpStatus.FORBIDDEN, refused.status);
    assertTrue(slack.calls.isEmpty());
    database.db().update("UPDATE members SET active=true, alumni_since=NULL WHERE id=?", member);
    accounts.connect(member);
    setting(Settings.SLACK_ENABLED, "false", "2026-11-10T18:00:00Z");
    assertEquals("SLACK_OFF", code(() -> accounts.connect(member)));
    var status = accounts.status(member);
    assertTrue(!status.available() && status.connected(), "still shown, so they can disconnect");
  }

  @Test void slackControlCharactersAreEscaped() {
    assertEquals("Q&amp;A &lt;tonight&gt;", SlackNotifications.escape("Q&A <tonight>"));
    assertEquals("*Point request approved*\n<https://points.example.org/attendance|Open in One Army Points>",
        job.text(new PushSubscriptions.Message("Point request approved", "", "/attendance", "t")));
  }
}
