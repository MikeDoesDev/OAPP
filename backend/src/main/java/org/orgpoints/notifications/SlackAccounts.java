package org.orgpoints.notifications;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.EnumMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;

/**
 * Slack direct messages, the member's side (T17, D24): connecting their Slack account, choosing which types also go
 * to Slack, and disconnecting. A member is looked up by their app email only when they ask to connect, and only their
 * Slack user ID is kept; disconnecting deletes it.
 *
 * <p>Shown in Me only while the server has a Slack token and officers have switched Slack on ("slack.enabled"); a
 * member who is still connected after the switch goes off still sees it, so they can disconnect.
 */
@Service
public class SlackAccounts {
  /**
   * @param available members can connect now (token set and switch on)
   * @param connected this member is connected
   * @param email the app email Slack is matched by (the member's own)
   * @param types per type, whether it also goes to Slack
   */
  public record Status(boolean available, boolean connected, String email, Map<NotificationService.Type, Boolean> types) {}

  private final JdbcTemplate db;
  private final Clock clock;
  private final SlackApi slack;

  public SlackAccounts(JdbcTemplate db, Clock clock, SlackApi slack) {
    this.db = db; this.clock = clock; this.slack = slack;
  }

  public Status status(UUID member) {
    if (!slack.enabled()) return new Status(false, false, null, Map.of());
    boolean connected = !db.queryForList("SELECT 1 FROM slack_accounts WHERE member_id=?", Integer.class, member).isEmpty();
    var email = db.queryForObject("SELECT email FROM members WHERE id=?", String.class, member);
    return new Status(switchedOn(), connected, email, types(member));
  }

  /** Looks the member up in Slack by their app email and remembers their Slack user ID. */
  public Status connect(UUID member) {
    if (!slack.enabled() || !switchedOn()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "SLACK_OFF", "Slack messages aren't turned on.");
    var row = db.queryForMap("SELECT email, active FROM members WHERE id=?", member);
    if (!(Boolean) row.get("active")) throw new ApiException(HttpStatus.FORBIDDEN, "SLACK_ACTIVE_ONLY", "Slack messages are for active members.");
    String email = (String) row.get("email");
    var reply = slack.lookupByEmail(email);
    switch (reply.outcome()) {
      case OK -> db.update("""
          INSERT INTO slack_accounts(member_id,slack_user_id,linked_at) VALUES (?,?,?)
          ON CONFLICT (member_id) DO UPDATE SET slack_user_id=EXCLUDED.slack_user_id""", member, reply.userId(), Timestamp.from(clock.instant()));
      case GONE -> throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "SLACK_NOT_FOUND",
          "No Slack account with " + email + " in the One Army workspace. Use that email in Slack, then try again.");
      case RATE_LIMITED -> throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "SLACK_BUSY", "Slack is busy. Try again in a minute.");
      case FAILED -> throw new ApiException(HttpStatus.BAD_GATEWAY, "SLACK_FAILED", "Slack didn't answer. Try again later.");
    }
    return status(member);
  }

  /** Forgets the member's Slack user ID. Their per-type choices stay for next time. */
  public void disconnect(UUID member) {
    db.update("DELETE FROM slack_accounts WHERE member_id=?", member);
  }

  public void preference(UUID member, NotificationService.Type type, boolean slack) {
    if (type == NotificationService.Type.BUDDY) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "NOTIFICATIONS", "Buddy check-ins stay in the app.");
    db.update("""
        INSERT INTO notification_preferences(member_id,type,slack) VALUES (?,?,?)
        ON CONFLICT(member_id,type) DO UPDATE SET slack=excluded.slack
        """, member, type.name(), slack);
  }

  private Map<NotificationService.Type, Boolean> types(UUID member) {
    Map<NotificationService.Type, Boolean> result = new EnumMap<>(NotificationService.Type.class);
    for (var type : NotificationService.Type.values()) if (type != NotificationService.Type.BUDDY) result.put(type, true);
    db.query("SELECT type,slack FROM notification_preferences WHERE member_id=?",
        rs -> { result.put(NotificationService.Type.valueOf(rs.getString("type")), rs.getBoolean("slack")); }, member);
    return result;
  }

  private boolean switchedOn() {
    return Boolean.parseBoolean(Settings.read(db, Settings.SLACK_ENABLED));
  }
}
