package org.orgpoints.notifications;

import java.net.http.HttpClient;
import java.security.GeneralSecurityException;
import java.security.Signature;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.*;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.orgpoints.platform.ApiException;
import tools.jackson.databind.ObjectMapper;

/**
 * Phone notifications, part 1 (docs/delivery-plan.md T9): the devices a member turned notifications on for, and the
 * test message. Off unless all three VAPID settings are present and valid; the app runs normally without them.
 *
 * <p>Sending happens on a small bounded pool, so no request thread or database connection waits on a push service.
 */
@Service
public class PushSubscriptions {
  private static final Logger log = LoggerFactory.getLogger(PushSubscriptions.class);
  static final int MAX_PER_MEMBER = 5;
  static final int MAX_FAILURES = 5;
  private static final Base64.Decoder UNB64 = Base64.getUrlDecoder();

  public record Config(boolean enabled, String publicKey) {}
  public record Device(String endpoint, String p256dh, String auth, String deviceLabel) {}
  /** What a notification shows. Never points or other members' names: just a title, a short line, where it opens. */
  public record Message(String title, String body, String url, String tag) {}

  private final JdbcTemplate db;
  private final Clock clock;
  private final WebPushSender sender;
  private final Executor executor;
  private final ObjectMapper json = new ObjectMapper();

  @Autowired
  public PushSubscriptions(JdbcTemplate db, Clock clock,
      @Value("${app.push.vapid-public-key:}") String publicKey,
      @Value("${app.push.vapid-private-key:}") String privateKey,
      @Value("${app.push.vapid-subject:}") String subject) {
    this(db, clock, sender(publicKey, privateKey, subject, clock), new ThreadPoolExecutor(2, 2, 30, TimeUnit.SECONDS,
        new LinkedBlockingQueue<>(100), Thread.ofPlatform().name("web-push-", 0).daemon().factory()));
  }

  PushSubscriptions(JdbcTemplate db, Clock clock, WebPushSender sender, Executor executor) {
    this.db = db; this.clock = clock; this.sender = sender; this.executor = executor;
  }

  /** Builds the sender, or returns null (push off) when a setting is missing or doesn't form a working key pair. */
  static WebPushSender sender(String publicKey, String privateKey, String subject, Clock clock) {
    if (publicKey.isBlank() || privateKey.isBlank() || subject.isBlank()) {
      log.info("Phone notifications are off: set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT to turn them on.");
      return null;
    }
    try {
      if (!subject.startsWith("mailto:") && !subject.startsWith("https://")) throw new IllegalArgumentException("subject");
      var key = WebPushSender.decodePrivate(UNB64.decode(privateKey.trim()));
      var probe = Signature.getInstance("SHA256withECDSAinP1363Format");
      probe.initSign(key);
      probe.update(new byte[] {1});
      byte[] signature = probe.sign();
      probe.initVerify(WebPushSender.decodePoint(UNB64.decode(publicKey.trim())));
      probe.update(new byte[] {1});
      if (!probe.verify(signature)) throw new IllegalArgumentException("pair");
      var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
      return new WebPushSender(new WebPushSender.Vapid(publicKey.trim(), key, subject.trim()), http, clock);
    } catch (IllegalArgumentException | GeneralSecurityException e) {
      log.warn("Phone notifications are off: the VAPID settings are not a matching key pair with a mailto: or https:// subject.");
      return null;
    }
  }

  boolean enabled() {
    return sender != null;
  }

  public Config config() {
    return sender == null ? new Config(false, null) : new Config(true, sender.publicKey());
  }

  /** Saves this device for the member. A device that was someone else's (a shared browser) moves to them. */
  public void save(UUID member, Device device) {
    requireOn();
    validate(device);
    db.update("""
        INSERT INTO push_subscriptions(id,member_id,endpoint,p256dh,auth,device_label,created_at) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT (endpoint) DO UPDATE SET member_id=EXCLUDED.member_id, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth,
          device_label=EXCLUDED.device_label, created_at=EXCLUDED.created_at, failure_count=0""",
        UUID.randomUUID(), member, device.endpoint(), device.p256dh(), device.auth(), blankToNull(device.deviceLabel()),
        Timestamp.from(clock.instant()));
    db.update("""
        DELETE FROM push_subscriptions WHERE member_id=? AND id NOT IN (
          SELECT id FROM push_subscriptions WHERE member_id=? ORDER BY created_at DESC, id LIMIT ?)""", member, member, MAX_PER_MEMBER);
  }

  public void remove(UUID member, String endpoint) {
    db.update("DELETE FROM push_subscriptions WHERE member_id=? AND endpoint=?", member, endpoint);
  }

  /** Sends "Notifications are on for this device" to one of the member's own devices. */
  public void sendTest(UUID member, String endpoint) {
    requireOn();
    var rows = db.query("SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE member_id=? AND endpoint=?",
        (rs, i) -> new WebPushSender.Target(rs.getString(1), rs.getString(2), rs.getString(3)), member, endpoint);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "PUSH_DEVICE_NOT_FOUND", "This device isn't set up for notifications. Turn them on again.");
    var message = new Message("One Army Points", "Notifications are on for this device.", "/me", "push-test");
    try {
      executor.execute(() -> deliver(rows.getFirst(), message, Duration.ofMinutes(10)));
    } catch (RejectedExecutionException e) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "PUSH_BUSY", "Notifications are busy. Try again in a minute.");
    }
  }

  /** Sends on the pool; when it is full, on the caller's thread (the scheduled job, never a request thread). */
  void sendSoon(WebPushSender.Target target, Message message, Duration ttl) {
    try {
      executor.execute(() -> deliver(target, message, ttl));
    } catch (RejectedExecutionException e) {
      deliver(target, message, ttl);
    }
  }

  /** Sends one message and records the outcome: gone (404/410) is deleted; five failures in a row are deleted. */
  void deliver(WebPushSender.Target target, Message message, Duration ttl) {
    int status;
    try {
      status = sender.send(target, json.writeValueAsBytes(message), message.tag(), ttl);
    } catch (Exception e) {
      log.warn("Push to {} failed: {}", host(target.endpoint()), e.getClass().getSimpleName());
      status = -1;
    }
    if (status >= 200 && status < 300) {
      db.update("UPDATE push_subscriptions SET last_success_at=?, failure_count=0 WHERE endpoint=?", Timestamp.from(clock.instant()), target.endpoint());
    } else if (status == 404 || status == 410) {
      db.update("DELETE FROM push_subscriptions WHERE endpoint=?", target.endpoint());
    } else {
      if (status != -1) log.warn("Push to {} answered {}", host(target.endpoint()), status);
      db.update("UPDATE push_subscriptions SET failure_count=failure_count+1 WHERE endpoint=?", target.endpoint());
      db.update("DELETE FROM push_subscriptions WHERE endpoint=? AND failure_count>=?", target.endpoint(), MAX_FAILURES);
    }
  }

  @PreDestroy
  void stop() {
    if (executor instanceof ExecutorService service) service.shutdown();
  }

  private void requireOn() {
    if (sender == null) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "PUSH_OFF", "Phone notifications aren't set up on this server.");
  }

  private static void validate(Device device) {
    String endpoint = device.endpoint() == null ? "" : device.endpoint();
    if (endpoint.length() > 1000 || !WebPushSender.allowedEndpoint(endpoint))
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "PUSH_ENDPOINT_NOT_ALLOWED", "This browser's push service isn't supported.");
    if (decodedLength(device.p256dh()) != 65 || decodedLength(device.auth()) != 16)
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_PUSH_KEYS", "This browser sent keys the app can't use.");
    if (device.deviceLabel() != null && device.deviceLabel().length() > 80)
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_DEVICE_LABEL", "Keep the device name under 80 characters.");
  }

  private static int decodedLength(String value) {
    try {
      return value == null ? -1 : UNB64.decode(value).length;
    } catch (IllegalArgumentException e) {
      return -1;
    }
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  /** Logs name the push service, never the full endpoint (it identifies the device). */
  private static String host(String endpoint) {
    try {
      return java.net.URI.create(endpoint).getHost();
    } catch (IllegalArgumentException e) {
      return "?";
    }
  }
}
