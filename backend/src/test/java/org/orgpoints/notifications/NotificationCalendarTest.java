package org.orgpoints.notifications;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.events.CalendarFeedService;
import org.orgpoints.platform.ApiException;

class NotificationCalendarTest {
  static TestDatabase database;
  CalendarFeedService calendars;
  NotificationService notifications;
  UUID semester, otherSemester, member, other, event;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }
  @BeforeEach void seed() {
    database.reset();
    calendars = database.bean(CalendarFeedService.class);
    notifications = database.bean(NotificationService.class);
    semester = database.semester("Fall", "2026-08-01", "2026-12-31");
    otherSemester = database.semester("Spring", "2027-01-01", "2027-05-31");
    member = database.member("First", "member").id();
    other = database.member("Second", "member").id();
    event = event(semester, "Meeting", "2026-11-11T18:00:00Z");
  }
  UUID event(UUID term, String title, String start) {
    UUID id = UUID.randomUUID();
    database.db().update("""
        INSERT INTO events(id,semester_id,title,category,points,opens_at,closes_at,token_hash,share_token,created_by,mandatory,location)
        VALUES (?,?,?,'Service',1,?::timestamptz,?::timestamptz,?,?,?,true,?)
        """, id, term, title, start, Instant.parse(start).plusSeconds(3600).toString(), "check-in-secret-" + id, "share-secret-" + id, member, "Room; A, B\\C\r\nEND:VEVENT");
    return id;
  }
  String token(CalendarFeedService.Issued issued) { return issued.path().substring("/api/calendar/feeds/".length()).replace(".ics", ""); }
  void denied(String token) { assertEquals("CALENDAR_UNAVAILABLE", assertThrows(ApiException.class, () -> calendars.calendar(token)).code); }

  @Test void secretIsHashedAndRotationRevocationAndInactiveRosterInvalidateIt() {
    var first = calendars.rotate(member, semester);
    String secret = token(first);
    String stored = database.db().queryForObject("SELECT token_hash FROM calendar_feeds WHERE member_id=?", String.class, member);
    assertNotEquals(secret, stored);
    assertEquals(CalendarFeedService.digest(secret), stored);
    assertEquals(43, secret.length());
    assertTrue(calendars.calendar(secret).contains("SUMMARY:Meeting"));
    String second = token(calendars.rotate(member, semester));
    denied(secret);
    database.db().update("UPDATE members SET active=false WHERE id=?", member);
    denied(second);
    database.db().update("UPDATE members SET active=true WHERE id=?", member);
    calendars.revoke(member);
    denied(second);
    assertFalse(calendars.status(member).enabled());
    denied("malformed");
    denied("A".repeat(43));
  }

  @Test void feedOwnershipAndSemesterAreIndependentAndReadContainsNoPrivateData() {
    event(otherSemester, "Other semester", "2027-02-01T18:00:00Z");
    String first = token(calendars.rotate(member, semester));
    String second = token(calendars.rotate(other, otherSemester));
    calendars.revoke(other);
    denied(second);
    String ics = calendars.calendar(first);
    assertFalse(ics.contains("Other semester"));
    for (String privateValue : List.of("check-in-secret", "share-secret", "@example.com", member.toString(), "ATTENDEE", "ORGANIZER")) assertFalse(ics.contains(privateValue));
    assertTrue(ics.contains("DTSTART:20261111T180000Z\r\n"));
    assertTrue(ics.contains("DTEND:20261111T190000Z\r\n"));
    assertTrue(ics.contains("LOCATION:Room\\; A\\, B\\\\C\\nEND:VEVENT\r\n"));
    assertEquals(1, ics.split("\r\nEND:VEVENT\r\n", -1).length - 1);
    // When the event's own time differs from its check-in window, phones get the event time (D2).
    database.db().update("UPDATE events SET starts_at='2026-11-11T18:30:00Z', ends_at='2026-11-11T20:00:00Z' WHERE id=?", event);
    String moved = calendars.calendar(first);
    assertTrue(moved.contains("DTSTART:20261111T183000Z\r\n"), moved);
    assertTrue(moved.contains("DTEND:20261111T200000Z\r\n"), moved);
  }

  @Test void unicodeFoldingAndCancelledStatusAreCalendarSafe() {
    database.db().update("UPDATE events SET title=?,closed=true,closed_at='2026-11-10T12:00:00Z' WHERE id=?", "😀é".repeat(45), event);
    String ics = calendars.calendar(token(calendars.rotate(member, semester)));
    assertTrue(ics.contains("STATUS:CANCELLED"));
    for (String line : ics.split("\r\n")) assertTrue(line.getBytes(StandardCharsets.UTF_8).length <= 75);
    assertTrue(ics.replace("\r\n ", "").contains("SUMMARY:" + "😀é".repeat(45)));
    assertFalse(ics.contains("�"));
  }

  UUID decision(UUID owner) {
    UUID id = UUID.randomUUID();
    database.db().update("""
        INSERT INTO point_requests(id,member_id,semester_id,kind,category,points,activity_date,description,status,decided_at,decision_note)
        VALUES (?,?,?,'OTHER','Service',1,'2026-11-09','private proof','DENIED','2026-11-10T17:00:00Z','private note')
        """, id, owner, semester);
    return id;
  }

  @Test void decisionsArePrivateAndReadMarkersCannotBeForgedAcrossMembers() {
    UUID own = decision(member), theirs = decision(other);
    UUID absence = UUID.randomUUID();
    database.db().update("INSERT INTO absence_requests(id,member_id,event_id,reason,status,decided_at) VALUES (?,?,?,'private reason','APPROVED','2026-11-10T16:00:00Z')", absence, member, event);
    var feed = notifications.feed(member, semester);
    assertEquals(3, feed.unreadCount());
    assertTrue(feed.items().stream().anyMatch(n -> n.key().contains(own.toString())));
    assertTrue(feed.items().stream().anyMatch(n -> n.key().contains(absence.toString())));
    assertFalse(feed.toString().contains(theirs.toString()));
    assertFalse(feed.toString().contains("private"));
    String ownKey = feed.items().stream().filter(n -> n.key().contains(own.toString())).findFirst().orElseThrow().key();
    assertThrows(ApiException.class, () -> notifications.read(other, semester, List.of(ownKey)));
    notifications.read(member, semester, List.of(ownKey, ownKey));
    notifications.read(member, semester, List.of(ownKey));
    assertEquals(2, notifications.feed(member, semester).unreadCount());
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM notification_reads", Integer.class));
    assertEquals(2, notifications.feed(other, semester).unreadCount());
  }

  @Test void preferencesArePerMemberAndPerTypeAndUpcomingWindowIsBounded() {
    decision(member);
    event(semester, "Too far away", "2026-12-01T18:00:00Z");
    event(semester, "Past event", "2026-11-01T18:00:00Z");
    assertTrue(notifications.preferences(member).values().stream().allMatch(Boolean::booleanValue));
    notifications.preference(member, NotificationService.Type.MANDATORY_EVENT, false);
    assertEquals(1, notifications.feed(member, semester).items().size());
    assertEquals(1, notifications.feed(other, semester).items().size());
    assertTrue(notifications.preferences(other).get(NotificationService.Type.MANDATORY_EVENT));
    notifications.preference(member, NotificationService.Type.MANDATORY_EVENT, true);
    var feed = notifications.feed(member, semester);
    assertEquals(2, feed.items().size());
    notifications.read(member, semester, feed.items().stream().map(NotificationService.Item::key).toList());
    assertEquals(0, notifications.feed(member, semester).unreadCount());
    database.db().update("UPDATE events SET opens_at=opens_at+interval '1 hour',closes_at=closes_at+interval '1 hour' WHERE id=?", event);
    assertEquals(1, notifications.feed(member, semester).unreadCount());
  }

  @Test void recapItemArrivesTwoWeeksBeforeTheEndAndCanBeTurnedOff() {
    database.clock().set("2026-12-17T05:00:00Z"); // still 16 December in Central Time
    assertTrue(notifications.feed(member, semester).items().stream().noneMatch(n -> n.type() == NotificationService.Type.RECAP));
    database.clock().set("2026-12-17T06:00:00Z"); // midnight on 17 December, 14 days before 31 December
    var recap = notifications.feed(member, semester).items().stream().filter(n -> n.type() == NotificationService.Type.RECAP).toList();
    assertEquals(1, recap.size());
    assertEquals("Your Fall recap is ready", recap.getFirst().title());
    assertEquals("/recap", recap.getFirst().href());
    notifications.read(member, semester, List.of(recap.getFirst().key()));
    assertTrue(notifications.feed(member, semester).items().stream().filter(n -> n.type() == NotificationService.Type.RECAP).allMatch(NotificationService.Item::read));
    // D23: members may turn it off, like the other types (it was always on before T12).
    assertTrue(notifications.preferences(member).get(NotificationService.Type.RECAP));
    notifications.preference(member, NotificationService.Type.RECAP, false);
    assertTrue(notifications.feed(member, semester).items().stream().noneMatch(n -> n.type() == NotificationService.Type.RECAP));
    assertFalse(notifications.preferences(member).containsKey(NotificationService.Type.BUDDY), "buddy items still have no toggle");
    assertEquals("NOTIFICATIONS", assertThrows(ApiException.class,
        () -> notifications.preference(member, NotificationService.Type.BUDDY, false)).code);
  }

  @Test void aMandatoryEventStaysUpcomingUntilItStartsNotUntilCheckInOpens() {
    database.db().update("UPDATE events SET opens_at='2026-11-10T17:00:00Z', starts_at='2026-11-10T19:00:00Z', ends_at='2026-11-10T20:00:00Z', closes_at='2026-11-10T20:00:00Z' WHERE id=?", event);
    assertTrue(notifications.feed(member, semester).items().stream().anyMatch(n -> n.type() == NotificationService.Type.MANDATORY_EVENT));
    database.clock().set("2026-11-10T19:00:01Z");
    assertTrue(notifications.feed(member, semester).items().stream().noneMatch(n -> n.type() == NotificationService.Type.MANDATORY_EVENT));
  }

  @Test void communitySourcesAreIdempotentAndRespectRemovalAndPollOpening() {
    UUID post = UUID.randomUUID(), poll = UUID.randomUUID();
    database.db().update("INSERT INTO communication_posts(id,author_id,title,body,created_at,updated_at) VALUES (?,?,'News','body','2026-11-10T17:00:00Z','2026-11-10T17:00:00Z')", post, other);
    database.db().update("INSERT INTO communication_polls(id,author_id,question,opens_at,closes_at,created_at) VALUES (?,?,'Vote','2026-11-11T17:00:00Z','2026-11-12T17:00:00Z','2026-11-10T17:00:00Z')", poll, other);
    assertEquals(2, notifications.feed(member, semester).items().size());
    assertEquals(notifications.feed(member, semester), notifications.feed(member, semester));
    notifications.read(member, semester, List.of("post:" + post));
    database.db().update("UPDATE communication_posts SET body='edited' WHERE id=?", post);
    assertEquals(1, notifications.feed(member, semester).unreadCount());
    database.clock().set("2026-11-11T17:30:00Z");
    assertTrue(notifications.feed(member, semester).items().stream().anyMatch(n -> n.type() == NotificationService.Type.POLL));
    database.db().update("UPDATE communication_posts SET removed=true WHERE id=?", post);
    assertFalse(notifications.feed(member, semester).items().stream().anyMatch(n -> n.key().equals("post:" + post)));
    database.clock().set("2026-11-12T18:00:00Z");
    assertEquals(0, notifications.feed(member, semester).items().size());
  }
}
