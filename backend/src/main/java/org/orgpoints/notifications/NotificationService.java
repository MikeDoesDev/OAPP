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

/** Query-derived, current-source notifications: no scheduler, duplicate delivery, or stale removed posts. */
@Service
public class NotificationService {
  /**
   * RECAP ("your semester recap is ready", T15) comes once a semester and has no on/off preference. Neither does BUDDY
   * (T27: an invitation, or a buddy's check-in, at most one a day): ending the pair is how to stop it.
   */
  public enum Type { REQUEST_DECISION, POST, POLL, MANDATORY_EVENT, RECAP, BUDDY }
  public record Item(String key, Type type, String title, String href, Instant occurredAt, boolean read) {}
  public record Feed(List<Item> items, long unreadCount) {}
  private final JdbcTemplate db;
  private final Clock clock;

  public NotificationService(JdbcTemplate db, Clock clock) { this.db = db; this.clock = clock; }

  public Map<Type, Boolean> preferences(UUID member) {
    Map<Type, Boolean> result = new EnumMap<>(Type.class);
    for (Type type : Type.values()) if (type != Type.RECAP && type != Type.BUDDY) result.put(type, true);
    db.query("SELECT type,enabled FROM notification_preferences WHERE member_id=?", rs -> {
      result.put(Type.valueOf(rs.getString("type")), rs.getBoolean("enabled"));
    }, member);
    return result;
  }

  public void preference(UUID member, Type type, boolean enabled) {
    if (type == Type.RECAP) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NOTIFICATIONS", "The semester recap can't be turned off.");
    if (type == Type.BUDDY) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NOTIFICATIONS", "End the buddy pair to stop its check-ins.");
    db.update("""
        INSERT INTO notification_preferences(member_id,type,enabled) VALUES (?,?,?)
        ON CONFLICT(member_id,type) DO UPDATE SET enabled=excluded.enabled
        """, member, type.name(), enabled);
  }

  public Feed feed(UUID member, UUID semester) {
    Instant now = clock.instant();
    boolean buddies = Buddies.available(db, member);
    var items = db.query("""
        WITH source AS (
          SELECT 'point:'||id||':'||decided_at AS key, 'REQUEST_DECISION' AS type,
            'Point request '||lower(status) AS title, '/attendance' AS href, decided_at AS occurred_at
          FROM point_requests WHERE member_id=? AND semester_id=? AND status IN ('APPROVED','DENIED') AND decided_at IS NOT NULL
          UNION ALL
          SELECT 'absence:'||a.id||':'||a.decided_at, 'REQUEST_DECISION',
            'Absence request '||lower(a.status), '/events/'||a.event_id, a.decided_at
          FROM absence_requests a JOIN events e ON e.id=a.event_id
          WHERE a.member_id=? AND e.semester_id=? AND a.status IN ('APPROVED','DENIED') AND a.decided_at IS NOT NULL
          UNION ALL
          SELECT 'reimbursement:'||id||':'||decided_at, 'REQUEST_DECISION',
            'Reimbursement '||CASE WHEN status='DENIED' THEN 'denied' ELSE 'approved' END, '/more/reimbursements', decided_at
          FROM reimbursements WHERE member_id=? AND status IN ('APPROVED','PAID','DENIED') AND decided_at IS NOT NULL
          UNION ALL
          SELECT 'reimbursement-paid:'||id, 'REQUEST_DECISION', 'Reimbursement paid', '/more/reimbursements', paid_at
          FROM reimbursements WHERE member_id=? AND status='PAID'
          UNION ALL
          SELECT 'post:'||id, 'POST', title, '/more/bulletin', created_at
          FROM communication_posts WHERE NOT removed AND created_at<=?
          UNION ALL
          SELECT 'poll:'||id, 'POLL', question, '/more/polls', opens_at
          FROM communication_polls WHERE opens_at<=? AND closes_at>?
          UNION ALL
          SELECT 'event:'||id||':'||opens_at, 'MANDATORY_EVENT', title, '/events/'||id, opens_at
          FROM events WHERE semester_id=? AND mandatory AND NOT closed AND opens_at>=? AND opens_at<=?
          UNION ALL
          SELECT 'recap:'||id, 'RECAP', 'Your '||name||' recap is ready', '/recap', (ends_on-14)::timestamp AT TIME ZONE 'America/Chicago'
          FROM semesters WHERE id=? AND ends_on IS NOT NULL AND (ends_on-14)::timestamp AT TIME ZONE 'America/Chicago'<=?
          UNION ALL
          SELECT 'buddy-invite:'||p.id, 'BUDDY', i.display_name||' invited you to be accountability buddies', '/me?buddy=1', p.created_at
          FROM buddy_pairs p JOIN member_public_identity i ON i.id=p.member_a
          WHERE ? AND p.member_b=? AND p.semester_id=? AND p.status='PENDING'
          UNION ALL
          SELECT 'buddy-checkin:'||c.id, 'BUDDY', c.message, '/progress', c.created_at
          FROM buddy_checkins c JOIN buddy_pairs p ON p.id=c.pair_id
          WHERE ? AND c.to_member=? AND p.semester_id=? AND p.status='ACTIVE'
        )
        SELECT s.*, (r.notification_key IS NOT NULL) AS is_read FROM source s
        LEFT JOIN notification_preferences p ON p.member_id=? AND p.type=s.type
        LEFT JOIN notification_reads r ON r.member_id=? AND r.notification_key=s.key
        WHERE COALESCE(p.enabled,true) AND s.occurred_at>=?
        ORDER BY s.occurred_at DESC,s.key LIMIT 200
        """, (rs, n) -> new Item(rs.getString("key"), Type.valueOf(rs.getString("type")), rs.getString("title"),
            rs.getString("href"), rs.getTimestamp("occurred_at").toInstant(), rs.getBoolean("is_read")),
        member, semester, member, semester, member, member, Timestamp.from(now), Timestamp.from(now), Timestamp.from(now),
        semester, Timestamp.from(now), Timestamp.from(now.plus(7, ChronoUnit.DAYS)), semester, Timestamp.from(now),
        buddies, member, semester, buddies, member, semester, member, member, Timestamp.from(now.minus(90, ChronoUnit.DAYS)));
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
