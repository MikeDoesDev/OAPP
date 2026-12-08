package org.orgpoints.events;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Check-in QR codes that change every 30 seconds, for events whose officers show the code on a screen (T10).
 *
 * <p>A ROTATING event's check-in link carries a short code ({@code ?c=}) signed with the event's own secret. The code
 * changes every {@link #PERIOD_SECONDS} seconds and is accepted until it is as old as the grace period on the Settings
 * screen, so a screenshot shared in a group chat soon stops working while a member whose sign-in is slow still gets
 * in. STATIC events keep their lasting link and ignore codes.
 */
@Service
public class RotatingQr {
  public static final int PERIOD_SECONDS = 30;
  private static final String BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  public enum Mode { STATIC, ROTATING }

  /** The address the screen shows now, when it changes, and the server's clock, which the screen counts down by. */
  public record Current(String path, Instant expiresAt, Instant serverTime) {}

  private final JdbcTemplate db;
  private final Clock clock;
  private final EventService events;

  public RotatingQr(JdbcTemplate db, Clock clock, EventService events) {
    this.db = db;
    this.clock = clock;
    this.events = events;
  }

  /** Switches an event between its lasting link and a code on a screen. The secret is made on the first switch. Audited. */
  @Transactional
  public void setMode(MemberAccess.Member actor, UUID eventId, Mode mode, AuditLog audit) {
    var rows = db.queryForList("SELECT title, semester_id, kind, qr_mode FROM events WHERE id = ? FOR UPDATE", eventId);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    var event = rows.getFirst();
    if ("CALENDAR".equals(event.get("kind")))
      throw new ApiException(HttpStatus.CONFLICT, "CALENDAR_ONLY", "Calendar-only events have no check-in QR code.");
    if (mode.name().equals(event.get("qr_mode"))) return;
    byte[] secret = new byte[32];
    new SecureRandom().nextBytes(secret);
    db.update("UPDATE events SET qr_mode = ?, rotation_secret = COALESCE(rotation_secret, ?) WHERE id = ?", mode.name(), secret, eventId);
    audit.record(actor.id(), "QR_MODE_CHANGED", null, (UUID) event.get("semester_id"), event.get("title") + (mode == Mode.ROTATING
        ? ": QR code now shown on a screen, changing every 30 seconds. Printed QR codes and shared links stop working."
        : ": QR code is the lasting link again. Printed QR codes and shared links work."));
  }

  /** What the event's display screen shows right now. Only for ROTATING events. */
  public Current current(UUID eventId) {
    var rows = db.queryForList("SELECT qr_mode, rotation_secret FROM events WHERE id = ?", eventId);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    if (!Mode.ROTATING.name().equals(rows.getFirst().get("qr_mode")))
      throw new ApiException(HttpStatus.CONFLICT, "NOT_ROTATING", "This event uses its lasting QR code. Choose \"On a screen\" on the event's page first.");
    String token = (String) events.share(eventId).get("token");
    Instant now = clock.instant();
    long window = window(now);
    String code = code((byte[]) rows.getFirst().get("rotation_secret"), eventId, window);
    return new Current("/check-in/" + token + "?c=" + code, Instant.ofEpochSecond((window + 1) * PERIOD_SECONDS), now);
  }

  /** For a ROTATING event, refuses a check-in whose code is missing, wrong or older than the grace period. */
  public static void requireCode(JdbcTemplate db, Map<String, Object> event, String code, Instant now) {
    if (!Mode.ROTATING.name().equals(event.get("qr_mode"))) return;
    int grace = Integer.parseInt(Settings.read(db, Settings.ROTATING_QR_GRACE_SECONDS));
    if (!accepts((byte[]) event.get("rotation_secret"), (UUID) event.get("id"), code, now, grace))
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "CODE_EXPIRED", "This code has expired. Scan the code on the screen again.");
  }

  /** True when {@code code} belongs to a window that began at most {@code graceSeconds} ago. Compared in constant time. */
  static boolean accepts(byte[] secret, UUID eventId, String code, Instant now, int graceSeconds) {
    if (secret == null || code == null) return false;
    byte[] given = code.getBytes(StandardCharsets.US_ASCII);
    long oldest = Math.floorDiv(now.getEpochSecond() - graceSeconds + PERIOD_SECONDS - 1, PERIOD_SECONDS);
    boolean valid = false;
    for (long window = oldest; window <= window(now); window++)
      valid |= MessageDigest.isEqual(code(secret, eventId, window).getBytes(StandardCharsets.US_ASCII), given);
    return valid;
  }

  /** The first 8 characters of base32(HMAC-SHA256(secret, event id ‖ window)). */
  static String code(byte[] secret, UUID eventId, long window) {
    byte[] digest;
    try {
      var mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(secret, "HmacSHA256"));
      digest = mac.doFinal(ByteBuffer.allocate(24)
          .putLong(eventId.getMostSignificantBits()).putLong(eventId.getLeastSignificantBits()).putLong(window).array());
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
    // 8 base32 characters are exactly the digest's first 40 bits (5 bytes), 5 bits each.
    long bits = 0;
    for (int i = 0; i < 5; i++) bits = bits << 8 | (digest[i] & 0xff);
    var code = new StringBuilder(8);
    for (int shift = 35; shift >= 0; shift -= 5) code.append(BASE32.charAt((int) (bits >>> shift) & 31));
    return code.toString();
  }

  /** Which 30-second window a moment falls in. */
  static long window(Instant time) {
    return Math.floorDiv(time.getEpochSecond(), PERIOD_SECONDS);
  }
}
