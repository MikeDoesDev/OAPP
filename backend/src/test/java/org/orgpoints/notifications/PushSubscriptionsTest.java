package org.orgpoints.notifications;

import static org.junit.jupiter.api.Assertions.*;

import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.platform.ApiException;
import tools.jackson.databind.ObjectMapper;

class PushSubscriptionsTest {
  static TestDatabase database;
  static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
  static final String P256DH = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
  static final String AUTH = "BTBZMqHH6r4Tts7J_aSIgg";

  /** Records what would be sent and answers with the next scripted status. */
  static class FakeSender extends WebPushSender {
    final List<Target> sent = new ArrayList<>();
    final List<byte[]> payloads = new ArrayList<>();
    int status = 201;
    FakeSender() { super(new Vapid("public-key", null, "mailto:test@example.com"), null, Clock.systemUTC()); }
    @Override public int send(Target target, byte[] payload, String topic, Duration ttl) {
      sent.add(target); payloads.add(payload);
      return status;
    }
  }

  FakeSender sender;
  PushSubscriptions push;
  UUID member, other;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }
  @BeforeEach void seed() {
    database.reset();
    sender = new FakeSender();
    push = new PushSubscriptions(database.db(), database.clock(), sender, Runnable::run);
    member = database.member("Alex", "member").id();
    other = database.member("Blake", "member").id();
  }

  static String endpoint(int n) { return "https://fcm.googleapis.com/fcm/send/device-" + n; }
  static PushSubscriptions.Device device(int n) { return new PushSubscriptions.Device(endpoint(n), P256DH, AUTH, "Chrome on Android"); }
  int count(UUID who) { return database.db().queryForObject("SELECT count(*) FROM push_subscriptions WHERE member_id=?", Integer.class, who); }
  int failures(int n) { return database.db().queryForObject("SELECT failure_count FROM push_subscriptions WHERE endpoint=?", Integer.class, endpoint(n)); }
  String code(Executable action) { return assertThrows(ApiException.class, action::run).code; }
  interface Executable { void run(); }

  @Test void pushIsOffWithoutConfigurationAndTheAppStillStarts() {
    var configured = database.bean(PushSubscriptions.class);
    assertEquals(new PushSubscriptions.Config(false, null), configured.config());
    assertEquals("PUSH_OFF", code(() -> configured.save(member, device(1))));
    assertEquals("PUSH_OFF", code(() -> configured.sendTest(member, endpoint(1))));
    assertNull(PushSubscriptions.sender("", "x", "mailto:a@example.com", Clock.systemUTC()), "any one missing turns it off");
    assertNull(PushSubscriptions.sender("x", "x", "", Clock.systemUTC()));
  }

  @Test void configurationMustBeAMatchingKeyPairWithAProperSubject() throws Exception {
    var pair = WebPushSender.newKeyPair();
    String publicKey = B64.encodeToString(WebPushSender.encodePoint((ECPublicKey) pair.getPublic()));
    String privateKey = B64.encodeToString(WebPushSender.unsigned32(((ECPrivateKey) pair.getPrivate()).getS()));
    var on = PushSubscriptions.sender(publicKey, privateKey, "mailto:officers@example.com", Clock.systemUTC());
    assertNotNull(on);
    assertEquals(publicKey, on.publicKey());
    String otherPublic = B64.encodeToString(WebPushSender.encodePoint((ECPublicKey) WebPushSender.newKeyPair().getPublic()));
    assertNull(PushSubscriptions.sender(otherPublic, privateKey, "mailto:officers@example.com", Clock.systemUTC()), "keys from two pairs");
    assertNull(PushSubscriptions.sender(publicKey, privateKey, "officers@example.com", Clock.systemUTC()), "subject needs mailto: or https://");
    assertNull(PushSubscriptions.sender(publicKey, "not base64!", "mailto:officers@example.com", Clock.systemUTC()));
  }

  @Test void configGivesThePublicKeyWhenOn() {
    assertEquals(new PushSubscriptions.Config(true, "public-key"), push.config());
  }

  @Test void keepsTheFiveNewestDevicesPerMember() {
    for (int n = 1; n <= 6; n++) {
      database.clock().set(database.clock().instant().plusSeconds(60));
      push.save(member, device(n));
    }
    assertEquals(5, count(member));
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM push_subscriptions WHERE endpoint=?", Integer.class, endpoint(1)), "oldest removed");
    push.save(other, device(9));
    assertEquals(5, count(member), "another member's device doesn't count against them");
  }

  @Test void savingTheSameDeviceAgainUpdatesItAndASharedBrowserMovesToTheNewMember() {
    push.save(member, device(1));
    push.save(member, device(1));
    assertEquals(1, count(member));
    push.save(other, device(1));
    assertEquals(0, count(member));
    assertEquals(1, count(other));
  }

  @Test void rejectsUnknownPushServicesAndBadKeys() {
    for (String endpoint : List.of("https://evil.example/push", "http://fcm.googleapis.com/fcm/send/x", "https://169.254.169.254/latest",
        "https://fcm.googleapis.com/" + "x".repeat(1000)))
      assertEquals("PUSH_ENDPOINT_NOT_ALLOWED", code(() -> push.save(member, new PushSubscriptions.Device(endpoint, P256DH, AUTH, null))), endpoint);
    assertEquals("INVALID_PUSH_KEYS", code(() -> push.save(member, new PushSubscriptions.Device(endpoint(1), AUTH, AUTH, null))));
    assertEquals("INVALID_PUSH_KEYS", code(() -> push.save(member, new PushSubscriptions.Device(endpoint(1), P256DH, "%%%", null))));
    assertEquals("INVALID_DEVICE_LABEL", code(() -> push.save(member, new PushSubscriptions.Device(endpoint(1), P256DH, AUTH, "x".repeat(81)))));
    assertEquals(0, count(member));
  }

  @Test void testGoesOnlyToTheMembersOwnDeviceAndCarriesNoPoints() {
    push.save(member, device(1));
    push.save(other, device(2));
    assertEquals("PUSH_DEVICE_NOT_FOUND", code(() -> push.sendTest(member, endpoint(2))), "another member's device");
    push.sendTest(member, endpoint(1));
    assertEquals(List.of(endpoint(1)), sender.sent.stream().map(WebPushSender.Target::endpoint).toList());
    var message = new ObjectMapper().readTree(sender.payloads.getFirst());
    assertEquals("Notifications are on for this device.", message.get("body").asString());
    assertEquals("/me", message.get("url").asString());
    assertEquals("push-test", message.get("tag").asString());
    assertEquals(4, message.size(), "title, body, url and tag only");
    assertNotNull(database.db().queryForObject("SELECT last_success_at FROM push_subscriptions WHERE endpoint=?", java.sql.Timestamp.class, endpoint(1)));
  }

  @Test void goneSubscriptionsAreDeleted() {
    for (int status : new int[] {404, 410}) {
      push.save(member, device(1));
      sender.status = status;
      push.sendTest(member, endpoint(1));
      assertEquals(0, count(member), "status " + status);
    }
  }

  @Test void fiveFailuresInARowDeleteAndASuccessResetsTheCount() {
    push.save(member, device(1));
    sender.status = 500;
    for (int i = 0; i < 4; i++) push.sendTest(member, endpoint(1));
    assertEquals(4, failures(1));
    sender.status = 201;
    push.sendTest(member, endpoint(1));
    assertEquals(0, failures(1));
    sender.status = 503;
    for (int i = 0; i < 5; i++) push.sendTest(member, endpoint(1));
    assertEquals(0, count(member));
  }

  @Test void removeDeletesOnlyTheMembersOwnDevice() {
    push.save(member, device(1));
    push.save(other, device(2));
    push.remove(member, endpoint(2));
    assertEquals(1, count(other));
    push.remove(member, endpoint(1));
    assertEquals(0, count(member));
  }
}
