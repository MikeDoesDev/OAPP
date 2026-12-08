package org.orgpoints.events;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Base64;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Brings entries from an outside calendar (the One Army Google Calendar) into the app as calendar-only events.
 *
 * <p>Each entry keeps its outside ID, so importing again updates titles, times and places instead of making
 * duplicates. An entry an officer has already turned into a points event is left alone, so its check-in window,
 * category and points are never overwritten. Entries are never deleted by an import.
 *
 * <p>Semester: entries dated January to June go to "Spring YYYY", July to December to "Fall YYYY" (Central Time).
 * A semester that doesn't exist yet is created without dates, for officers to fill in. Entries in a closed semester
 * are skipped. One audit entry records the whole import.
 */
@Service
public class CalendarImport {
  private static final ZoneId CENTRAL = ZoneId.of("America/Chicago");

  private final JdbcTemplate db;
  private final AuditLog audit;

  public CalendarImport(JdbcTemplate db, AuditLog audit) {
    this.db = db;
    this.audit = audit;
  }

  /** One calendar entry. For an all-day entry, start and end are midnight Central (end is the day after). */
  public record Item(String uid, String title, Instant start, Instant end, boolean allDay, String location) {}

  public record Result(int added, int updated, int unchanged, int keptByOfficers, int skippedClosedSemester,
      List<String> semestersCreated) {}

  static String semesterNameFor(Instant start) {
    LocalDate day = start.atZone(CENTRAL).toLocalDate();
    return (day.getMonthValue() <= 6 ? "Spring " : "Fall ") + day.getYear();
  }

  private static String academicYear(String semesterName) {
    int year = Integer.parseInt(semesterName.substring(semesterName.length() - 4));
    return semesterName.startsWith("Fall") ? year + "–" + (year + 1) : (year - 1) + "–" + year;
  }

  private static String clean(String value, int max) {
    if (value == null) return null;
    String v = value.replaceAll("\\s+", " ").trim();
    if (v.isEmpty()) return null;
    return v.length() <= max ? v : v.substring(0, max - 1) + "…";
  }

  @Transactional
  public Result run(MemberAccess.Member actor, String sourceName, List<Item> items) {
    return run(actor, sourceName, items, false);
  }

  public record SyncResult(Result imported, int cancelled, int restored) {}

  /**
   * One automatic sync, in one transaction: import the calendar, then mark upcoming calendar-only events that are no
   * longer on it as cancelled, and restore cancelled ones that came back. Events officers edited or gave points are
   * never touched, and nothing in a closed semester changes. Only events starting before {@code horizon} are judged
   * missing, because repeating events are only expanded that far.
   */
  @Transactional
  public SyncResult sync(MemberAccess.Member actor, String sourceName, List<Item> items, Instant now, Instant horizon) {
    db.queryForList("SELECT pg_advisory_xact_lock(728194077)"); // one sync at a time
    var result = run(actor, sourceName, items, true);
    String[] uids = items.stream().map(Item::uid).filter(u -> u != null && !u.isBlank()).distinct().toArray(String[]::new);
    String scope = """
        e.kind = 'CALENDAR' AND e.edited_at IS NULL AND e.external_uid IS NOT NULL
        AND EXISTS (SELECT 1 FROM semesters s WHERE s.id = e.semester_id AND s.closed_at IS NULL)""";
    int cancelled = db.update(con -> {
      var ps = con.prepareStatement("UPDATE events e SET closed = TRUE, closed_at = ? WHERE " + scope
          + " AND NOT e.closed AND e.opens_at > ? AND e.opens_at < ? AND NOT (e.external_uid = ANY (?))");
      ps.setTimestamp(1, Timestamp.from(now));
      ps.setTimestamp(2, Timestamp.from(now));
      ps.setTimestamp(3, Timestamp.from(horizon));
      ps.setArray(4, con.createArrayOf("text", uids));
      return ps;
    });
    int restored = db.update(con -> {
      var ps = con.prepareStatement("UPDATE events e SET closed = FALSE, closed_at = NULL WHERE " + scope + " AND e.closed AND e.external_uid = ANY (?)");
      ps.setArray(1, con.createArrayOf("text", uids));
      return ps;
    });
    if (cancelled > 0 || restored > 0) {
      audit.record(actor.id(), "CALENDAR_IMPORTED", null, null, "Synced " + sourceName + ": " + cancelled
          + (cancelled == 1 ? " upcoming event was" : " upcoming events were") + " removed from Google and marked cancelled; " + restored + " came back.");
    }
    return new SyncResult(result, cancelled, restored);
  }

  private Result run(MemberAccess.Member actor, String sourceName, List<Item> items, boolean quiet) {
    var semesters = new HashMap<String, Map<String, Object>>();
    db.queryForList("SELECT id, name, closed_at FROM semesters").forEach(s -> semesters.put(((String) s.get("name")).toLowerCase(), s));
    var created = new java.util.ArrayList<String>();
    int added = 0, updated = 0, unchanged = 0, kept = 0, skipped = 0;

    for (Item item : items) {
      if (item.uid() == null || item.uid().isBlank() || item.start() == null) continue;
      String title = clean(item.title(), 160);
      if (title == null) title = "Untitled event";
      String location = clean(item.location(), 120);
      Instant end = item.end() == null || !item.end().isAfter(item.start()) ? item.start().plus(Duration.ofHours(1)) : item.end();

      String semesterName = semesterNameFor(item.start());
      var semester = semesters.get(semesterName.toLowerCase());
      if (semester == null) {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO semesters (id, name, academic_year) VALUES (?, ?, ?)", id, semesterName, academicYear(semesterName));
        audit.record(actor.id(), "SEMESTER_CREATED", null, id, semesterName + " created by the calendar import, without dates. Set its dates in Officer Portal > Admin > Semester.");
        semester = new HashMap<>(Map.of("id", id, "name", semesterName));
        semesters.put(semesterName.toLowerCase(), semester);
        created.add(semesterName);
      }
      if (semester.get("closed_at") != null) {
        skipped++;
        continue;
      }
      UUID semesterId = (UUID) semester.get("id");

      var existing = db.queryForList("SELECT id, kind, title, opens_at, closes_at, location, all_day, semester_id, edited_at FROM events WHERE external_uid = ? FOR UPDATE", item.uid());
      if (!existing.isEmpty()) {
        var e = existing.getFirst();
        if (!"CALENDAR".equals(e.get("kind")) || e.get("edited_at") != null) {
          kept++;
          continue;
        }
        boolean same = title.equals(e.get("title")) && java.util.Objects.equals(location, e.get("location"))
            && item.start().equals(((Timestamp) e.get("opens_at")).toInstant()) && end.equals(((Timestamp) e.get("closes_at")).toInstant())
            && item.allDay() == Boolean.TRUE.equals(e.get("all_day")) && semesterId.equals(e.get("semester_id"));
        if (same) {
          unchanged++;
        } else {
          db.update("UPDATE events SET title = ?, opens_at = ?, closes_at = ?, location = ?, all_day = ?, semester_id = ? WHERE id = ?",
              title, Timestamp.from(item.start()), Timestamp.from(end), location, item.allDay(), semesterId, e.get("id"));
          updated++;
        }
        continue;
      }

      // Calendar-only events have no check-in, but every event row needs a unique token; this one is never shown.
      byte[] bytes = new byte[32];
      new SecureRandom().nextBytes(bytes);
      String unusedToken = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
      db.update("""
          INSERT INTO events (id, semester_id, title, category, points, opens_at, closes_at, token_hash, created_by, kind, all_day, location, external_uid)
          VALUES (?, ?, ?, NULL, 0, ?, ?, ?, ?, 'CALENDAR', ?, ?, ?)""",
          UUID.randomUUID(), semesterId, title, Timestamp.from(item.start()), Timestamp.from(end), EventService.hash(unusedToken), actor.id(),
          item.allDay(), location, item.uid());
      added++;
    }

    var result = new Result(added, updated, unchanged, kept, skipped, created);
    // A sync runs several times a day; only runs that changed something go in the audit history.
    if (quiet && added == 0 && updated == 0 && created.isEmpty()) return result;
    audit.record(actor.id(), "CALENDAR_IMPORTED", null, null, "Imported " + (sourceName == null ? "a calendar" : sourceName) + ": " + added + " added, "
        + updated + " updated, " + unchanged + " unchanged, " + kept + " left alone because officers changed them, " + skipped + " skipped in closed semesters.");
    return result;
  }

  /** The officer an import is recorded under, by email. */
  public MemberAccess.Member officerByEmail(String email) {
    var rows = db.queryForList("SELECT id, display_name, role FROM members WHERE email = ? AND active", email.trim().toLowerCase());
    if (rows.isEmpty() || !"officer".equals(rows.getFirst().get("role"))) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Imports must be recorded under an active officer's email.");
    }
    var r = rows.getFirst();
    return new MemberAccess.Member((UUID) r.get("id"), (String) r.get("display_name"), "officer");
  }

  /** Parses the import file: one entry per line, tab separated: uid, start, end, allDay (true/false), title, location. */
  public static List<Item> parseTsv(List<String> lines) {
    var items = new java.util.ArrayList<Item>();
    for (String line : lines) {
      if (line.isBlank() || line.startsWith("#")) continue;
      String[] f = line.split("\t", -1);
      if (f.length < 5) throw new IllegalArgumentException("Expected at least 5 tab-separated fields: " + line);
      items.add(new Item(f[0], f[4], Instant.parse(f[1]), Instant.parse(f[2]), Boolean.parseBoolean(f[3]), f.length > 5 ? f[5] : null));
    }
    return items;
  }

  /** Summary for logs and the command line. */
  public static Map<String, Object> describe(Result r) {
    var m = new LinkedHashMap<String, Object>();
    m.put("added", r.added());
    m.put("updated", r.updated());
    m.put("unchanged", r.unchanged());
    m.put("keptByOfficers", r.keptByOfficers());
    m.put("skippedClosedSemester", r.skippedClosedSemester());
    m.put("semestersCreated", r.semestersCreated());
    return m;
  }
}
