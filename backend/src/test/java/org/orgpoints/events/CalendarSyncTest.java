package org.orgpoints.events;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/** Automatic Google Calendar sync, against a real PostgreSQL and a fake Google. */
class CalendarSyncTest {
  static TestDatabase database;
  static final String SECRET = "https://calendar.google.com/calendar/ical/abc123%40group.calendar.google.com/private-0123456789abcdef0123456789abcdef/basic.ics";

  CalendarSync sync;
  EventService events;
  MemberEvents memberEvents;
  MemberAccess.Member admin;
  MemberAccess.Member member;
  java.util.UUID fall;
  final AtomicReference<String> google = new AtomicReference<>();
  final List<String> fetched = new java.util.ArrayList<>();

  @BeforeAll
  static void start() throws Exception {
    database = TestDatabase.start();
  }

  @AfterAll
  static void stop() throws Exception {
    database.close();
  }

  @BeforeEach
  void seed() {
    database.reset();
    sync = database.bean(CalendarSync.class);
    events = database.bean(EventService.class);
    memberEvents = database.bean(MemberEvents.class);
    sync.useFetcher(uri -> {
      fetched.add(uri.toString());
      return google.get();
    });
    fall = database.semester("Fall 2026", "2026-08-15", "2026-12-11");
    admin = database.member("Andrew Admin", "officer");
    member = database.member("Max Member", "member");
    database.clock().set("2026-11-10T18:00:00Z");
  }

  private static String calendar(String... events) {
    return CalendarFeedTest.ics(events);
  }

  private static String meeting(String uid, String day, String title) {
    return CalendarFeedTest.event("UID:" + uid + "@google.com", "DTSTART;TZID=America/Chicago:" + day + "T200000",
        "DTEND;TZID=America/Chicago:" + day + "T210000", "SUMMARY:" + title, "LOCATION:Wehner 190");
  }

  private String code(Runnable action) {
    return assertThrows(ApiException.class, action::run).code;
  }

  @SuppressWarnings("unchecked")
  private String status(String title) {
    var list = (List<Map<String, Object>>) memberEvents.list(member.id(), fall).get("events");
    return (String) list.stream().filter(e -> title.equals(e.get("title"))).findFirst().orElseThrow().get("status");
  }

  private int audits(String action) {
    return database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = ?", Integer.class, action);
  }

  @Test
  void onlyGoogleCalendarAddressesAreAccepted() {
    for (String bad : List.of("http://calendar.google.com/calendar/ical/x%40group.calendar.google.com/public/basic.ics",
        "https://calendar.google.com.evil.example/calendar/ical/x/public/basic.ics",
        "https://calendar.google.com/calendar/ical/x%40group.calendar.google.com/public/basic.ics?redirect=http://10.0.0.1",
        "https://localhost/calendar/ical/x/public/basic.ics", "file:///etc/passwd", "")) {
      assertEquals("INVALID_CALENDAR_ADDRESS", code(() -> CalendarSync.validate(bad)), bad);
    }
    CalendarSync.validate(SECRET);
    CalendarSync.validate("https://calendar.google.com/calendar/ical/abcdef0123456789%40group.calendar.google.com/public/basic.ics");
    assertEquals("INVALID_CALENDAR_ADDRESS", code(() -> sync.configure(admin, "https://example.com/basic.ics")));
    assertTrue(fetched.isEmpty()); // a bad address is never fetched
  }

  @Test
  void savingTheAddressSyncsAndNeverShowsTheSecretBack() {
    google.set(calendar(meeting("gm1", "20261117", "General Meeting"), meeting("social", "20261119", "Thomas Park Social")));
    var status = sync.configure(admin, SECRET);
    assertEquals(true, status.get("configured"));
    assertEquals(false, status.get("public"));
    assertFalse(status.toString().contains("0123456789abcdef"), status.toString());
    assertEquals("Andrew Admin", status.get("configuredBy"));
    assertNotNull(status.get("lastOkAt"));
    assertNull(status.get("lastError"));
    assertEquals("UPCOMING", status("General Meeting"));
    assertEquals(1, audits("CALENDAR_SYNC_SET"));
    assertEquals(1, audits("CALENDAR_IMPORTED"));

    // Nothing changed at Google: the next run leaves no audit entry.
    sync.run();
    assertEquals(1, audits("CALENDAR_IMPORTED"));
  }

  @Test
  void changesRemovalsAndReturnsAtGoogleShowUpButOfficerEditsWin() {
    google.set(calendar(meeting("gm1", "20261117", "General Meeting"), meeting("social", "20261119", "Thomas Park Social"),
        meeting("mixer", "20261120", "Theta Mixer"), meeting("past", "20261103", "Last Week's Meeting")));
    sync.configure(admin, SECRET);
    var mixer = database.db().queryForObject("SELECT id FROM events WHERE external_uid = 'mixer'", java.util.UUID.class);
    events.edit(admin, mixer, new EventService.EditEvent("Theta Mixer (officers' time)", java.time.Instant.parse("2026-11-21T02:00:00Z"),
        java.time.Instant.parse("2026-11-21T04:00:00Z"), false, "Rudder", false, null, null, false, null), database.bean(AuditLog.class));

    // At Google: the meeting is renamed, the social and the mixer are deleted, the past meeting is deleted.
    google.set(calendar(meeting("gm1", "20261117", "General Meeting - Elections")));
    var result = sync.run();
    assertEquals(1, result.imported().updated());
    assertEquals(1, result.cancelled()); // only the social: the mixer is the officers' now, and the past meeting stays history
    assertEquals("UPCOMING", status("General Meeting - Elections"));
    assertEquals("CANCELLED", status("Thomas Park Social"));
    assertEquals("UPCOMING", status("Theta Mixer (officers' time)"));
    assertEquals("ENDED", status("Last Week's Meeting"));

    // The social comes back at Google.
    google.set(calendar(meeting("gm1", "20261117", "General Meeting - Elections"), meeting("social", "20261119", "Thomas Park Social")));
    assertEquals(1, sync.run().restored());
    assertEquals("UPCOMING", status("Thomas Park Social"));
  }

  @Test
  void failuresAreRecordedAndNothingIsSavedFromABadAddress() {
    google.set("<html>Sign in</html>");
    assertEquals("NOT_A_CALENDAR", code(() -> sync.configure(admin, SECRET)));
    assertEquals(false, sync.status().get("configured"));

    google.set(calendar(meeting("gm1", "20261117", "General Meeting")));
    sync.configure(admin, SECRET);
    google.set(null);
    assertEquals("NOT_A_CALENDAR", code(sync::run));
    assertTrue(((String) sync.status().get("lastError")).startsWith("That address didn't return a calendar."));
    sync.scheduled(); // the scheduled run never throws

    database.db().update("UPDATE members SET role = 'member' WHERE id = ?", admin.id());
    google.set(calendar(meeting("gm1", "20261117", "General Meeting")));
    assertEquals("CALENDAR_SYNC_OWNER", code(sync::run));
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM events", Integer.class));

    database.db().update("UPDATE members SET role = 'officer' WHERE id = ?", admin.id());
    sync.remove(admin);
    assertEquals(false, sync.status().get("configured"));
    assertNull(sync.run());
    assertEquals(1, audits("CALENDAR_SYNC_REMOVED"));
  }

  @Test
  void aHostThatSleptCatchesUpOnlyWhenTheLastSyncIsOverSixHoursOld() {
    sync.catchUp(); // not set up: nothing to do
    assertTrue(fetched.isEmpty());

    google.set(calendar(meeting("gm1", "20261117", "General Meeting")));
    sync.configure(admin, SECRET);
    int afterSetup = fetched.size();
    database.clock().set("2026-11-10T23:00:00Z"); // 5 hours later: still fresh
    sync.catchUp();
    assertEquals(afterSetup, fetched.size());

    database.clock().set("2026-11-11T01:00:00Z"); // 7 hours later: the 6-hourly run was missed
    sync.catchUp();
    assertEquals(afterSetup + 1, fetched.size());
    sync.catchUp(); // and it just ran, so not again
    assertEquals(afterSetup + 1, fetched.size());
  }

  /** Optional: the real calendar file (ORG_POINTS_REAL_ICS) syncs into an empty database without errors. */
  @Test
  void theRealCalendarSyncs() throws Exception {
    String ics = System.getenv("ORG_POINTS_REAL_ICS");
    Assumptions.assumeTrue(ics != null && Files.exists(Path.of(ics)));
    database.clock().set("2026-08-01T12:00:00Z");
    google.set(Files.readString(Path.of(ics), StandardCharsets.UTF_8));
    sync.configure(admin, SECRET);
    int count = database.db().queryForObject("SELECT count(*) FROM events WHERE kind = 'CALENDAR'", Integer.class);
    assertTrue(count >= 190, "imported " + count);
    assertEquals(count, sync.run().imported().unchanged());
    System.out.println("Real calendar sync: " + count + " events, then " + count + " unchanged on the next run.");
  }
}
