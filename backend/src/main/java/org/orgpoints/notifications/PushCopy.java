package org.orgpoints.notifications;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.Locale;

/**
 * What a phone notification says (T12): short and specific, from one notification center item. Never points or
 * another member's name; the item's own screen opens on tap.
 */
final class PushCopy {
  static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("h:mm a", Locale.US);
  private static final DateTimeFormatter WEEKDAY = DateTimeFormatter.ofPattern("EEEE", Locale.US);
  private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("EEEE, MMM d", Locale.US);
  private static final int MAX_DETAIL = 120;

  /** One notification center item, with the extra columns the phone's wording uses. */
  record Item(String key, NotificationService.Type type, String title, String href, String detail, Instant startsAt) {}

  private PushCopy() {}

  static PushSubscriptions.Message of(Item item, Instant now) {
    String title, body;
    switch (item.type()) {
      case MANDATORY_EVENT -> {
        title = "Mandatory: " + item.title();
        body = day(item.startsAt(), now) + " at " + time(item.startsAt()) + (item.detail() == null ? "" : " in " + item.detail());
      }
      case POST -> { title = "New bulletin post"; body = item.title(); }
      case POLL -> { title = "New poll"; body = item.title(); }
      case RECAP -> { title = item.title(); body = "See how your semester went."; }
      default -> {
        if (item.key().startsWith("absence:")) {
          boolean excused = item.title().endsWith("approved");
          title = excused ? "Absence excused" : "Absence request denied";
          body = (excused ? "Your absence for " : "Your absence request for ") + item.detail() + " on "
              + item.startsAt().atZone(CENTRAL).format(DATE) + (excused ? " was excused." : " was denied.");
        } else {
          title = item.title();
          body = item.detail() == null ? "" : item.detail();
        }
      }
    }
    return new PushSubscriptions.Message(title, shorten(body), item.href(), tag(item.key()));
  }

  /** "Today", "Tomorrow" or the weekday, in Central time (reminders are at most 48 hours ahead). */
  static String day(Instant at, Instant now) {
    var date = at.atZone(CENTRAL).toLocalDate();
    var today = now.atZone(CENTRAL).toLocalDate();
    if (date.equals(today)) return "Today";
    if (date.equals(today.plusDays(1))) return "Tomorrow";
    return at.atZone(CENTRAL).format(WEEKDAY);
  }

  /** "7:00 pm". */
  static String time(Instant at) {
    return ZonedDateTime.ofInstant(at, CENTRAL).format(TIME).toLowerCase(Locale.US);
  }

  /**
   * A short tag for the item: the phone replaces rather than stacks a repeat, and the push service's Topic header
   * allows at most 32 URL-safe characters, which the source key (with its colons and timestamps) isn't.
   */
  static String tag(String key) {
    try {
      byte[] hash = MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
      return "n" + Base64.getUrlEncoder().withoutPadding().encodeToString(hash).substring(0, 22);
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static String shorten(String text) {
    String flat = text.replaceAll("\\s+", " ").trim();
    return flat.length() <= MAX_DETAIL ? flat : flat.substring(0, MAX_DETAIL - 1) + "…";
  }
}
