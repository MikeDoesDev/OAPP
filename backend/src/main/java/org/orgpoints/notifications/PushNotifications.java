package org.orgpoints.notifications;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.orgpoints.officer.Settings;

/**
 * Phone notifications, part 2 (docs/delivery-plan.md T12): every two minutes, sends members' phones what is new in
 * their notification center, once.
 *
 * <ul>
 *   <li><b>Same source as the notification center</b> ({@link NotificationService#SOURCE}): same keys, preferences,
 *       privacy and permissions. Only active members: alumni get nothing (D6d). Buddy items stay in the app.</li>
 *   <li><b>Exactly once</b>: each (member, key) is written to {@code push_deliveries} in the same statement that picks
 *       it, before sending. A restart can at worst lose one, never repeat one.</li>
 *   <li><b>No flood of old items</b>: only items from after delivery was switched on (Settings "push.enabled") and
 *       after the member turned on their first device.</li>
 *   <li><b>Mandatory event reminders</b>: once, "push.reminder_hours" before the event starts, while it hasn't
 *       started, to members who haven't checked in or been excused. Cancelled events leave the source.</li>
 *   <li><b>Quiet hours</b> (10 pm to 7 am Central, "push.quiet_hours"): items wait until 7 am, except reminders for
 *       events that start before then.</li>
 *   <li><b>Catch-up</b>: after the server sleeps, the next run sends what is due and skips events that started.</li>
 * </ul>
 */
@Service
public class PushNotifications {
  private static final Logger log = LoggerFactory.getLogger(PushNotifications.class);
  static final LocalTime QUIET_FROM = LocalTime.of(22, 0);
  static final LocalTime QUIET_UNTIL = LocalTime.of(7, 0);
  /** A request decision or post that a phone couldn't receive for a day isn't news any more. */
  private static final Duration TTL = Duration.ofDays(1);

  private static final String DUE = "WITH t AS (SELECT ?::timestamptz AS now, ?::boolean AS quiet, ?::timestamptz AS quiet_ends,"
      + " make_interval(hours => ?) AS ahead),"
      + """
      who AS (
        SELECT m.id AS member_id, ?::uuid AS semester_id, false AS buddies, GREATEST(min(d.created_at), ?::timestamptz) AS since
        FROM members m JOIN push_subscriptions d ON d.member_id=m.id WHERE m.active GROUP BY m.id
      ),
      """ + NotificationService.SOURCE + """
      , due AS (
        SELECT v.* FROM t, visible v JOIN who w ON w.member_id=v.member_id
        WHERE v.type IN ('REQUEST_DECISION','POST','POLL','RECAP') AND v.occurred_at BETWEEN w.since AND t.now AND NOT t.quiet
        UNION ALL
        SELECT v.* FROM t, visible v
        WHERE v.type='MANDATORY_EVENT' AND v.starts_at-t.ahead<=t.now AND v.starts_at>t.now
          AND (NOT t.quiet OR v.starts_at<t.quiet_ends)
          AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.member_id=v.member_id AND a.event_id=v.event_id)
          AND NOT EXISTS (SELECT 1 FROM absence_requests r WHERE r.member_id=v.member_id AND r.event_id=v.event_id AND r.status='APPROVED')
      ),
      sent AS (
        INSERT INTO push_deliveries(member_id,source_key,sent_at) SELECT d.member_id,d.key,t.now FROM t, due d
        ON CONFLICT DO NOTHING RETURNING member_id, source_key
      )
      SELECT d.key, d.type, d.title, d.href, d.detail, d.starts_at, p.endpoint, p.p256dh, p.auth
      FROM due d JOIN sent s ON s.member_id=d.member_id AND s.source_key=d.key JOIN push_subscriptions p ON p.member_id=d.member_id
      """;

  private record Delivery(PushCopy.Item item, WebPushSender.Target target) {}

  private final JdbcTemplate db;
  private final Clock clock;
  private final PushSubscriptions push;

  public PushNotifications(JdbcTemplate db, Clock clock, PushSubscriptions push) {
    this.db = db; this.clock = clock; this.push = push;
  }

  @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT2M")
  public void scheduled() {
    try {
      int sent = run();
      if (sent > 0) log.info("Sent {} phone notifications", sent);
    } catch (RuntimeException e) {
      log.warn("Phone notifications run failed", e);
    }
  }

  /** Sends what is due now and returns how many messages went to devices. */
  int run() {
    if (!push.enabled()) return 0;
    var switchedOn = db.queryForList("SELECT updated_at FROM settings WHERE key=? AND value='true'", Timestamp.class, Settings.PUSH_ENABLED);
    if (switchedOn.isEmpty()) return 0;
    Instant now = clock.instant();
    Instant quietEnds = Boolean.parseBoolean(Settings.read(db, Settings.PUSH_QUIET_HOURS)) ? quietEnds(now) : null;
    int hours = Integer.parseInt(Settings.read(db, Settings.PUSH_REMINDER_HOURS));
    var semester = db.queryForList("SELECT id FROM semesters ORDER BY starts_on DESC NULLS LAST, name DESC LIMIT 1", UUID.class);
    var deliveries = db.query(DUE, (rs, n) -> {
      Timestamp starts = rs.getTimestamp("starts_at");
      var item = new PushCopy.Item(rs.getString("key"), NotificationService.Type.valueOf(rs.getString("type")), rs.getString("title"),
          rs.getString("href"), rs.getString("detail"), starts == null ? null : starts.toInstant());
      return new Delivery(item, new WebPushSender.Target(rs.getString("endpoint"), rs.getString("p256dh"), rs.getString("auth")));
    }, Timestamp.from(now), quietEnds != null, quietEnds == null ? null : Timestamp.from(quietEnds), hours,
        semester.isEmpty() ? null : semester.getFirst(), switchedOn.getFirst());
    for (var d : deliveries) {
      Duration ttl = d.item().startsAt() != null && d.item().type() == NotificationService.Type.MANDATORY_EVENT
          ? Duration.between(now, d.item().startsAt()) : TTL;
      push.sendSoon(d.target(), PushCopy.of(d.item(), now), ttl);
    }
    return deliveries.size();
  }

  /** When the current quiet hours end (7 am Central), or null outside them. */
  static Instant quietEnds(Instant now) {
    ZonedDateTime local = now.atZone(PushCopy.CENTRAL);
    LocalTime time = local.toLocalTime();
    if (!time.isBefore(QUIET_UNTIL) && time.isBefore(QUIET_FROM)) return null;
    var day = time.isBefore(QUIET_UNTIL) ? local.toLocalDate() : local.toLocalDate().plusDays(1);
    return day.atTime(QUIET_UNTIL).atZone(PushCopy.CENTRAL).toInstant();
  }
}
