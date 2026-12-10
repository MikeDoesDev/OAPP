package org.orgpoints.notifications;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.orgpoints.officer.Settings;

/**
 * What is due now on one delivery channel (phone or Slack), shared by {@link PushNotifications} (T12) and
 * {@link SlackNotifications} (T17) so both send exactly the same items under the same rules.
 *
 * <ul>
 *   <li><b>Same source as the notification center</b> ({@link NotificationService#SOURCE}): same keys, preferences,
 *       privacy and permissions. Only active members: alumni get nothing (D6d). Buddy items stay in the app.</li>
 *   <li><b>Once per channel</b>: each (member, key, channel) is written to {@code push_deliveries} in the same
 *       statement that picks it, before sending. A restart can at worst lose one, never repeat one.</li>
 *   <li><b>No flood of old items</b>: only items from after the channel's switch went on and after the member
 *       joined the channel (their first device, or connecting Slack), and from the last day ({@link #FRESH}), so
 *       turning a type back on or a server that slept for days sends at most a day's worth.</li>
 *   <li><b>Mandatory event reminders</b>: once, "push.reminder_hours" before the event starts, while it hasn't
 *       started, to members who haven't checked in or been excused. Cancelled events leave the source.</li>
 *   <li><b>Quiet hours</b> (10 pm to 7 am Central, "push.quiet_hours"): items wait until 7 am, except reminders for
 *       events that start before then.</li>
 *   <li><b>Catch-up</b>: after the server sleeps, the next run sends what is due and skips events that started.</li>
 * </ul>
 */
final class Deliveries {
  static final LocalTime QUIET_FROM = LocalTime.of(22, 0);
  static final LocalTime QUIET_UNTIL = LocalTime.of(7, 0);
  /** A request decision, post, poll or recap older than this isn't news any more, so it is never sent. */
  static final Duration FRESH = Duration.ofDays(1);

  /** A delivery channel: its master switch, its {@code push_deliveries.channel} and who is on it since when. */
  enum Channel {
    PUSH(Settings.PUSH_ENABLED, "SELECT member_id, min(created_at) AS since FROM push_subscriptions GROUP BY member_id"),
    SLACK(Settings.SLACK_ENABLED, "SELECT member_id, linked_at AS since FROM slack_accounts");

    final String setting;
    final String members;

    Channel(String setting, String members) {
      this.setting = setting; this.members = members;
    }
  }

  private Deliveries() {}

  /**
   * Records and returns what is due now on {@code channel}. {@code select} reads from {@code due d JOIN sent s} (the
   * rows this run recorded) and may join the channel's own tables; nothing is recorded while the switch is off.
   */
  static <T> List<T> due(JdbcTemplate db, Instant now, Channel channel, String select, RowMapper<T> mapper) {
    var switchedOn = db.queryForList("SELECT updated_at FROM settings WHERE key=? AND value='true'", Timestamp.class, channel.setting);
    if (switchedOn.isEmpty()) return List.of();
    Instant quietEnds = Boolean.parseBoolean(Settings.read(db, Settings.PUSH_QUIET_HOURS)) ? quietEnds(now) : null;
    int hours = Integer.parseInt(Settings.read(db, Settings.PUSH_REMINDER_HOURS));
    var semester = db.queryForList("SELECT id FROM semesters ORDER BY starts_on DESC NULLS LAST, name DESC LIMIT 1", UUID.class);
    return db.query(query(channel) + select, mapper, Timestamp.from(now), quietEnds != null,
        quietEnds == null ? null : Timestamp.from(quietEnds), hours, semester.isEmpty() ? null : semester.getFirst(), switchedOn.getFirst());
  }

  private static String query(Channel channel) {
    return "WITH t AS (SELECT ?::timestamptz AS now, ?::boolean AS quiet, ?::timestamptz AS quiet_ends, make_interval(hours => ?) AS ahead),"
        + " who AS (SELECT m.id AS member_id, ?::uuid AS semester_id, false AS buddies, GREATEST(c.since, ?::timestamptz) AS since"
        + " FROM members m JOIN (" + channel.members + ") c ON c.member_id=m.id WHERE m.active),"
        + NotificationService.SOURCE + """
        , due AS (
          SELECT v.* FROM t, visible v JOIN who w ON w.member_id=v.member_id
          WHERE v.type IN ('REQUEST_DECISION','POST','POLL','RECAP') AND v.occurred_at BETWEEN w.since AND t.now
            AND v.occurred_at > t.now - make_interval(hours => %d) AND NOT t.quiet
          UNION ALL
          SELECT v.* FROM t, visible v
          WHERE v.type='MANDATORY_EVENT' AND v.starts_at-t.ahead<=t.now AND v.starts_at>t.now
            AND (NOT t.quiet OR v.starts_at<t.quiet_ends)
            AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.member_id=v.member_id AND a.event_id=v.event_id)
            AND NOT EXISTS (SELECT 1 FROM absence_requests r WHERE r.member_id=v.member_id AND r.event_id=v.event_id AND r.status='APPROVED')
        ),
        sent AS (
          INSERT INTO push_deliveries(member_id,source_key,channel,sent_at) SELECT d.member_id,d.key,'%s',t.now FROM t, due d
          ON CONFLICT DO NOTHING RETURNING member_id, source_key
        )
        """.formatted(FRESH.toHours(), channel.name().toLowerCase());
  }

  /** The item a due row describes, with the extra columns the wording uses. */
  static PushCopy.Item item(ResultSet rs) throws SQLException {
    Timestamp starts = rs.getTimestamp("starts_at");
    return new PushCopy.Item(rs.getString("key"), NotificationService.Type.valueOf(rs.getString("type")), rs.getString("title"),
        rs.getString("href"), rs.getString("detail"), starts == null ? null : starts.toInstant());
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
