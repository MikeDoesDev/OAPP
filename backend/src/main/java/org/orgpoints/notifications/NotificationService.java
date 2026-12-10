package org.orgpoints.notifications;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.buddies.Buddies;
import org.orgpoints.platform.ApiException;

/**
 * Query-derived, current-source notifications: no duplicate delivery or stale removed posts. The same preferences
 * decide what appears in the notification center and on the member's phones (PushNotifications).
 */
@Service
public class NotificationService {
  /**
   * BUDDY (T27: an invitation, or a buddy's check-in, at most one a day) has no on/off preference: ending the pair is
   * how to stop it. RECAP ("your semester recap is ready", T15) can be turned off since T12 (D23).
   */
  public enum Type { REQUEST_DECISION, POST, POLL, MANDATORY_EVENT, RECAP, BUDDY }
  public record Item(String key, Type type, String title, String href, Instant occurredAt, boolean read) {}
  public record Feed(List<Item> items, long unreadCount) {}
  private final JdbcTemplate db;
  private final Clock clock;

  public NotificationService(JdbcTemplate db, Clock clock) { this.db = db; this.clock = clock; }

  public Map<Type, Boolean> preferences(UUID member) {
    Map<Type, Boolean> result = new EnumMap<>(Type.class);
    for (Type type : Type.values()) if (type != Type.BUDDY) result.put(type, true);
    db.query("SELECT type,enabled FROM notification_preferences WHERE member_id=?", rs -> {
      result.put(Type.valueOf(rs.getString("type")), rs.getBoolean("enabled"));
    }, member);
    return result;
  }

  public void preference(UUID member, Type type, boolean enabled) {
    if (type == Type.BUDDY) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NOTIFICATIONS", "End the buddy pair to stop its check-ins.");
    db.update("""
        INSERT INTO notification_preferences(member_id,type,enabled) VALUES (?,?,?)
        ON CONFLICT(member_id,type) DO UPDATE SET enabled=excluded.enabled
        """, member, type.name(), enabled);
  }

  /**
   * Every notification source, for each member in {@code who(member_id, semester_id, buddies)} at {@code t(now)}, with
   * the member's own preferences applied ({@code visible}). The notification center reads it for one member and phone
   * notifications ({@link PushNotifications}) for every member with a device, so both always agree on keys, wording,
   * privacy and permissions. {@code detail}, {@code event_id} and {@code starts_at} are for the phone's wording.
   */
  static final String SOURCE = """
      source AS (
        SELECT w.member_id, 'point:'||r.id||':'||r.decided_at AS key, 'REQUEST_DECISION' AS type,
          'Point request '||lower(r.status) AS title, '/attendance' AS href, r.decided_at AS occurred_at,
          r.description AS detail, NULL::uuid AS event_id, NULL::timestamptz AS starts_at
        FROM who w JOIN point_requests r ON r.member_id=w.member_id AND r.semester_id=w.semester_id
        WHERE r.status IN ('APPROVED','DENIED') AND r.decided_at IS NOT NULL
        UNION ALL
        SELECT w.member_id, 'absence:'||a.id||':'||a.decided_at, 'REQUEST_DECISION',
          'Absence request '||lower(a.status), '/events/'||a.event_id, a.decided_at, e.title, e.id, COALESCE(e.starts_at,e.opens_at)
        FROM who w JOIN absence_requests a ON a.member_id=w.member_id JOIN events e ON e.id=a.event_id AND e.semester_id=w.semester_id
        WHERE a.status IN ('APPROVED','DENIED') AND a.decided_at IS NOT NULL
        UNION ALL
        SELECT w.member_id, 'reimbursement:'||r.id||':'||r.decided_at, 'REQUEST_DECISION',
          'Reimbursement '||CASE WHEN r.status='DENIED' THEN 'denied' ELSE 'approved' END, '/more/reimbursements', r.decided_at,
          r.purpose, NULL, NULL
        FROM who w JOIN reimbursements r ON r.member_id=w.member_id
        WHERE r.status IN ('APPROVED','PAID','DENIED') AND r.decided_at IS NOT NULL
        UNION ALL
        SELECT w.member_id, 'reimbursement-paid:'||r.id, 'REQUEST_DECISION', 'Reimbursement paid', '/more/reimbursements', r.paid_at,
          r.purpose, NULL, NULL
        FROM who w JOIN reimbursements r ON r.member_id=w.member_id WHERE r.status='PAID'
        UNION ALL
        SELECT w.member_id, 'post:'||c.id, 'POST', c.title, '/more/bulletin', c.created_at, NULL, NULL, NULL
        FROM t, who w, communication_posts c WHERE NOT c.removed AND c.created_at<=t.now
        UNION ALL
        SELECT w.member_id, 'poll:'||c.id, 'POLL', c.question, '/more/polls', c.opens_at, NULL, NULL, NULL
        FROM t, who w, communication_polls c WHERE c.opens_at<=t.now AND c.closes_at>t.now
        UNION ALL
        -- Upcoming until the event starts (not until check-in opens), so a reminder can still go out.
        SELECT w.member_id, 'event:'||e.id||':'||e.opens_at, 'MANDATORY_EVENT', e.title, '/events/'||e.id, e.opens_at,
          e.location, e.id, COALESCE(e.starts_at,e.opens_at)
        FROM t, who w JOIN events e ON e.semester_id=w.semester_id
        WHERE e.mandatory AND NOT e.closed AND COALESCE(e.starts_at,e.opens_at) BETWEEN t.now AND t.now+interval '7 days'
        UNION ALL
        SELECT w.member_id, 'recap:'||s.id, 'RECAP', 'Your '||s.name||' recap is ready', '/recap',
          (s.ends_on-14)::timestamp AT TIME ZONE 'America/Chicago', NULL, NULL, NULL
        FROM t, who w JOIN semesters s ON s.id=w.semester_id
        WHERE s.ends_on IS NOT NULL AND (s.ends_on-14)::timestamp AT TIME ZONE 'America/Chicago'<=t.now
        UNION ALL
        SELECT w.member_id, 'buddy-invite:'||p.id, 'BUDDY', i.display_name||' invited you to be accountability buddies', '/me?buddy=1',
          p.created_at, NULL, NULL, NULL
        FROM who w JOIN buddy_pairs p ON p.member_b=w.member_id AND p.semester_id=w.semester_id JOIN member_public_identity i ON i.id=p.member_a
        WHERE w.buddies AND p.status='PENDING'
        UNION ALL
        SELECT w.member_id, 'buddy-checkin:'||c.id, 'BUDDY', c.message, '/progress', c.created_at, NULL, NULL, NULL
        FROM who w JOIN buddy_checkins c ON c.to_member=w.member_id JOIN buddy_pairs p ON p.id=c.pair_id AND p.semester_id=w.semester_id
        WHERE w.buddies AND p.status='ACTIVE'
      ),
      visible AS (
        SELECT s.* FROM source s LEFT JOIN notification_preferences p ON p.member_id=s.member_id AND p.type=s.type
        WHERE COALESCE(p.enabled,true)
      )
      """;

  public Feed feed(UUID member, UUID semester) {
    Instant now = clock.instant();
    var items = db.query("WITH t AS (SELECT ?::timestamptz AS now), who AS (SELECT ?::uuid AS member_id, ?::uuid AS semester_id, ?::boolean AS buddies),"
        + SOURCE + """
        SELECT v.*, (r.notification_key IS NOT NULL) AS is_read FROM visible v
        LEFT JOIN notification_reads r ON r.member_id=v.member_id AND r.notification_key=v.key
        WHERE v.occurred_at>=?
        ORDER BY v.occurred_at DESC,v.key LIMIT 200
        """, (rs, n) -> new Item(rs.getString("key"), Type.valueOf(rs.getString("type")), rs.getString("title"),
            rs.getString("href"), rs.getTimestamp("occurred_at").toInstant(), rs.getBoolean("is_read")),
        Timestamp.from(now), member, semester, Buddies.available(db, member), Timestamp.from(now.minus(90, ChronoUnit.DAYS)));
    return new Feed(items, items.stream().filter(item -> !item.read()).count());
  }

  @Transactional
  public void read(UUID member, UUID semester, List<String> keys) {
    if (keys == null || keys.size() > 200) throw new ApiException(HttpStatus.BAD_REQUEST, "NOTIFICATIONS", "Select up to 200 notifications.");
    Set<String> visible = new HashSet<>();
    feed(member, semester).items().forEach(item -> visible.add(item.key()));
    // Never let an attacker create read markers for another member's private request decisions.
    if (!visible.containsAll(keys)) throw new ApiException(HttpStatus.NOT_FOUND, "NOTIFICATION", "Notification not found.");
    for (String key : new HashSet<>(keys)) db.update("INSERT INTO notification_reads(member_id,notification_key) VALUES (?,?) ON CONFLICT DO NOTHING", member, key);
  }
}
