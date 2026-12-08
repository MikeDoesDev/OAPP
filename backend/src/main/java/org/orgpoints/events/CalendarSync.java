package org.orgpoints.events;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Keeps the app's calendar in step with the One Army Google Calendar (docs/next-plan.md item 5).
 *
 * <p>An Admin pastes the calendar's iCal address once (Google Calendar > the calendar's settings > Integrate calendar;
 * the secret address includes private events, the public one doesn't). Every six hours, and on "Sync now", the app
 * reads that file and runs the calendar import: new Google events become calendar-only events, changed ones are
 * updated, and upcoming ones that disappeared from Google are marked cancelled (and come back if they reappear). An
 * event an officer edited or gave points is never touched. No Google sign-in, keys or cost.
 *
 * <p>Only https://calendar.google.com/calendar/ical/… addresses are accepted and redirects aren't followed, so the
 * server can't be pointed anywhere else. The address is never shown back in full.
 */
@Service
public class CalendarSync {
  static final Pattern ADDRESS = Pattern.compile(
      "^https://calendar\\.google\\.com/calendar/ical/([A-Za-z0-9._%@+-]{3,200})/(public|private-[0-9a-f]{16,64})/basic\\.ics$");
  static final String SOURCE = "the One Army Google Calendar (automatic sync)";
  static final long MAX_BYTES = 5L * 1024 * 1024;
  /** Repeating events are expanded this far ahead. */
  static final Duration HORIZON = Duration.ofDays(400);

  private final JdbcTemplate db;
  private final CalendarImport importer;
  private final AuditLog audit;
  private final Clock clock;
  private Function<URI, String> fetcher = CalendarSync::download;

  public CalendarSync(JdbcTemplate db, CalendarImport importer, AuditLog audit, Clock clock) {
    this.db = db;
    this.importer = importer;
    this.audit = audit;
    this.clock = clock;
  }

  /** Tests read a file instead of the internet. */
  void useFetcher(Function<URI, String> fetcher) {
    this.fetcher = fetcher;
  }

  static String validate(String address) {
    String a = address == null ? "" : address.trim();
    if (!ADDRESS.matcher(a).matches()) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_CALENDAR_ADDRESS",
          "Paste the calendar's iCal address from Google Calendar: it starts with https://calendar.google.com/calendar/ical/ and ends with /basic.ics.");
    }
    return a;
  }

  /** What officers see: never the full address. */
  public Map<String, Object> status() {
    var rows = db.queryForList("""
        SELECT s.*, m.display_name AS configured_by_name FROM calendar_sync s JOIN members m ON m.id = s.configured_by""");
    var out = new LinkedHashMap<String, Object>();
    out.put("configured", !rows.isEmpty());
    if (rows.isEmpty()) return out;
    var r = rows.getFirst();
    var m = ADDRESS.matcher((String) r.get("address"));
    boolean isPublic = m.matches() && m.group(2).equals("public");
    String calendar = m.matches() ? java.net.URLDecoder.decode(m.group(1), StandardCharsets.UTF_8) : "";
    out.put("address", "…/ical/" + (calendar.length() > 12 ? calendar.substring(0, 8) + "…" + calendar.substring(calendar.indexOf('@') >= 0 ? calendar.indexOf('@') : calendar.length()) : calendar)
        + (isPublic ? "/public/basic.ics" : "/private-••••/basic.ics"));
    out.put("public", isPublic);
    out.put("configuredBy", r.get("configured_by_name"));
    out.put("configuredAt", r.get("configured_at"));
    out.put("lastRunAt", r.get("last_run_at"));
    out.put("lastOkAt", r.get("last_ok_at"));
    out.put("lastResult", r.get("last_result"));
    out.put("lastError", r.get("last_error"));
    return out;
  }

  /** Admin: save (or replace) the address after checking it reads as a calendar, then sync right away. */
  public Map<String, Object> configure(MemberAccess.Member admin, String address) {
    String a = validate(address);
    var parsed = read(a); // fails before saving if the address doesn't work
    db.update("""
        INSERT INTO calendar_sync (id, address, configured_by, configured_at) VALUES (1, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET address = EXCLUDED.address, configured_by = EXCLUDED.configured_by,
          configured_at = EXCLUDED.configured_at, last_error = NULL""", a, admin.id(), Timestamp.from(clock.instant()));
    audit.record(admin.id(), "CALENDAR_SYNC_SET", null, null, "Automatic Google Calendar sync turned on"
        + (parsed.calendarName() == null ? "" : " for " + parsed.calendarName()) + (a.contains("/public/") ? " (public address: private events are left out)." : "."));
    run();
    return status();
  }

  /** Admin: stop syncing. Events already imported stay. */
  public void remove(MemberAccess.Member admin) {
    if (db.update("DELETE FROM calendar_sync") > 0) audit.record(admin.id(), "CALENDAR_SYNC_REMOVED", null, null, "Automatic Google Calendar sync turned off.");
  }

  @Scheduled(cron = "0 7 */6 * * *", zone = "America/Chicago")
  public void scheduled() {
    try {
      run();
    } catch (RuntimeException ignored) {
      // run() already recorded the error for officers; nothing else to do until the next run.
    }
  }

  /**
   * A free host that sleeps when idle misses the 6-hourly timer. Two minutes after the app starts, and hourly after
   * that, this syncs if the last run is more than 6 hours old, so a calendar never stays stale for long once anyone
   * opens the app.
   */
  @Scheduled(initialDelayString = "PT2M", fixedDelayString = "PT1H")
  public void catchUp() {
    var last = db.queryForList("SELECT last_run_at FROM calendar_sync", Timestamp.class);
    if (last.isEmpty()) return;
    Timestamp at = last.getFirst();
    if (at != null && at.toInstant().isAfter(clock.instant().minus(Duration.ofHours(6)))) return;
    scheduled();
  }

  /** Reads Google and applies it. Records the outcome either way. Returns the import result, or null when not set up. */
  public CalendarImport.SyncResult run() {
    var rows = db.queryForList("SELECT address, configured_by FROM calendar_sync");
    if (rows.isEmpty()) return null;
    Instant now = clock.instant();
    try {
      var actor = officer((UUID) rows.getFirst().get("configured_by"));
      var parsed = read((String) rows.getFirst().get("address"));
      var result = importer.sync(actor, SOURCE, parsed.items(), now, now.plus(HORIZON));
      String summary = CalendarImport.describe(result.imported()) + ", cancelled=" + result.cancelled() + ", restored=" + result.restored()
          + (parsed.skippedSeries() > 0 ? ", repeating series skipped (unsupported rule)=" + parsed.skippedSeries() : "");
      db.update("UPDATE calendar_sync SET last_run_at = ?, last_ok_at = ?, last_result = ?, last_error = NULL",
          Timestamp.from(now), Timestamp.from(now), summary);
      return result;
    } catch (RuntimeException e) {
      String message = e instanceof ApiException api ? api.getMessage() : "Couldn't read the Google Calendar: " + e.getClass().getSimpleName();
      db.update("UPDATE calendar_sync SET last_run_at = ?, last_error = ?", Timestamp.from(now), message.length() > 500 ? message.substring(0, 500) : message);
      throw e instanceof ApiException api ? api : new ApiException(HttpStatus.BAD_GATEWAY, "CALENDAR_SYNC_FAILED", message);
    }
  }

  private MemberAccess.Member officer(UUID id) {
    var rows = db.queryForList("SELECT id, display_name, role FROM members WHERE id = ? AND active AND role = 'officer'", id);
    if (rows.isEmpty()) {
      throw new ApiException(HttpStatus.CONFLICT, "CALENDAR_SYNC_OWNER",
          "The officer who set up the sync no longer has officer access. An Admin needs to save the calendar address again.");
    }
    var r = rows.getFirst();
    return new MemberAccess.Member((UUID) r.get("id"), (String) r.get("display_name"), "officer");
  }

  private CalendarFeed.Parsed read(String address) {
    String body = fetcher.apply(URI.create(address));
    if (body == null || !body.stripLeading().startsWith("BEGIN:VCALENDAR")) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NOT_A_CALENDAR", "That address didn't return a calendar. Copy the iCal address again from Google Calendar.");
    }
    return CalendarFeed.parse(body, clock.instant().plus(HORIZON));
  }

  /** GET with no redirects, short timeouts and a size cap. */
  static String download(URI uri) {
    try {
      var client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofSeconds(10)).build();
      var request = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(30)).header("Accept", "text/calendar").GET().build();
      HttpResponse<InputStream> response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
      try (InputStream in = response.body()) {
        if (response.statusCode() == 404 || response.statusCode() == 403) {
          throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "CALENDAR_NOT_FOUND",
              "Google says that calendar address doesn't exist or isn't shared. Copy the iCal address again (the secret one if the calendar is private).");
        }
        if (response.statusCode() != 200) {
          throw new ApiException(HttpStatus.BAD_GATEWAY, "CALENDAR_SYNC_FAILED", "Google Calendar answered " + response.statusCode() + ". The app will try again at the next sync.");
        }
        byte[] bytes = in.readNBytes((int) MAX_BYTES + 1);
        if (bytes.length > MAX_BYTES) throw new ApiException(HttpStatus.BAD_GATEWAY, "CALENDAR_TOO_LARGE", "That calendar file is larger than 5 MB.");
        return new String(bytes, StandardCharsets.UTF_8);
      }
    } catch (IOException e) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "CALENDAR_SYNC_FAILED", "Couldn't reach Google Calendar. The app will try again at the next sync.");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new ApiException(HttpStatus.BAD_GATEWAY, "CALENDAR_SYNC_FAILED", "The calendar read was interrupted.");
    }
  }
}
