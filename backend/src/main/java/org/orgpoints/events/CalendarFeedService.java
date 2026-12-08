package org.orgpoints.events;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.platform.ApiException;

/** A bearer credential, never an event check-in credential. Only its digest is persisted. */
@Service
public class CalendarFeedService {
  private final JdbcTemplate db;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();
  private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);
  private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("yyyyMMdd").withZone(java.time.ZoneId.of("America/Chicago"));

  public CalendarFeedService(JdbcTemplate db, Clock clock) { this.db = db; this.clock = clock; }

  public record Status(boolean enabled, UUID semesterId) {}
  public record Issued(String path, UUID semesterId) {}

  public Status status(UUID member) {
    var rows = db.queryForList("SELECT semester_id FROM calendar_feeds WHERE member_id=?", member);
    return rows.isEmpty() ? new Status(false, null) : new Status(true, (UUID) rows.getFirst().get("semester_id"));
  }

  @Transactional
  public Issued rotate(UUID member, UUID semester) {
    lockActive(member);
    if (semester == null || !Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM semesters WHERE id=?)", Boolean.class, semester)))
      throw new ApiException(HttpStatus.NOT_FOUND, "SEMESTER", "Semester not found.");
    byte[] bytes = new byte[32];
    random.nextBytes(bytes);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    db.update("""
        INSERT INTO calendar_feeds(member_id,semester_id,token_hash) VALUES (?,?,?)
        ON CONFLICT(member_id) DO UPDATE SET semester_id=excluded.semester_id,
        token_hash=excluded.token_hash, created_at=now()
        """, member, semester, digest(token));
    return new Issued("/api/calendar/feeds/" + token + ".ics", semester);
  }

  @Transactional
  public void revoke(UUID member) {
    lockActive(member);
    db.update("DELETE FROM calendar_feeds WHERE member_id=?", member);
  }

  private void lockActive(UUID member) {
    var rows = db.queryForList("SELECT active FROM members WHERE id=? FOR UPDATE", member);
    if (rows.isEmpty() || !Boolean.TRUE.equals(rows.getFirst().get("active"))) throw unavailable();
  }

  public static String digest(String token) {
    try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))); }
    catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }

  private ApiException unavailable() {
    return new ApiException(HttpStatus.NOT_FOUND, "CALENDAR_UNAVAILABLE", "Calendar feed not found.");
  }

  @Transactional(readOnly = true)
  public String calendar(String token) {
    if (token == null || !token.matches("[A-Za-z0-9_-]{43}")) throw unavailable();
    var feeds = db.queryForList("""
        SELECT f.semester_id FROM calendar_feeds f JOIN members m ON m.id=f.member_id
        WHERE f.token_hash=? AND m.active=true
        """, digest(token));
    if (feeds.isEmpty()) throw unavailable();
    StringBuilder out = new StringBuilder();
    for (String line : new String[]{"BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//One Army//Member Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"}) line(out, line);
    for (Map<String,Object> event : db.queryForList("SELECT id,title,location,opens_at,closes_at,COALESCE(starts_at,opens_at) AS starts_at,COALESCE(ends_at,closes_at) AS ends_at,closed,closed_at,all_day FROM events WHERE semester_id=? ORDER BY COALESCE(starts_at,opens_at),id", feeds.getFirst().get("semester_id"))) {
      line(out, "BEGIN:VEVENT");
      line(out, "UID:" + event.get("id") + "@onearmy");
      line(out, "DTSTAMP:" + DATE.format(clock.instant()));
      if (Boolean.TRUE.equals(event.get("all_day"))) {
        // All-day entries (imported from the org Google Calendar) are dates, so phones show them as all-day, not midnight to midnight.
        line(out, "DTSTART;VALUE=DATE:" + DAY.format(((Timestamp) event.get("starts_at")).toInstant()));
        line(out, "DTEND;VALUE=DATE:" + DAY.format(((Timestamp) event.get("ends_at")).toInstant()));
      } else {
        line(out, "DTSTART:" + DATE.format(((Timestamp) event.get("starts_at")).toInstant()));
        line(out, "DTEND:" + DATE.format(((Timestamp) event.get("ends_at")).toInstant()));
      }
      line(out, "SUMMARY:" + escape((String) event.get("title")));
      line(out, "LOCATION:" + escape((String) event.get("location")));
      boolean cancelled = Boolean.TRUE.equals(event.get("closed")) && event.get("closed_at") instanceof Timestamp closed
          && closed.toInstant().isBefore(((Timestamp) event.get("opens_at")).toInstant());
      line(out, "STATUS:" + (cancelled ? "CANCELLED" : "CONFIRMED"));
      line(out, "END:VEVENT");
    }
    line(out, "END:VCALENDAR");
    return out.toString();
  }

  static String escape(String value) {
    if (value == null) return "";
    return value.replace("\\", "\\\\").replace("\r\n", "\n").replace("\r", "\n")
        .replace("\n", "\\n").replace(";", "\\;").replace(",", "\\,")
        .replaceAll("[\\p{Cntrl}&&[^\\t]]", "");
  }

  /** RFC 5545 folds at 75 octets, without splitting a UTF-8 code point. */
  static void line(StringBuilder out, String value) {
    int octets = 0;
    for (int offset = 0; offset < value.length();) {
      int cp = value.codePointAt(offset);
      String character = new String(Character.toChars(cp));
      int size = character.getBytes(StandardCharsets.UTF_8).length;
      if (octets + size > 75) { out.append("\r\n "); octets = 1; }
      out.append(character); octets += size; offset += Character.charCount(cp);
    }
    out.append("\r\n");
  }
}
