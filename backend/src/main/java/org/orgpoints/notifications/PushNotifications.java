package org.orgpoints.notifications;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Phone notifications, part 2 (docs/delivery-plan.md T12): every two minutes, sends members' phones what is new in
 * their notification center, once. What is due, and the rules for it (preferences, alumni, first-run guard, quiet
 * hours, reminders, catch-up), are shared with Slack messages in {@link Deliveries}. Switch: "push.enabled".
 */
@Service
public class PushNotifications {
  private static final Logger log = LoggerFactory.getLogger(PushNotifications.class);
  /** A request decision or post that a phone couldn't receive for a day isn't news any more. */
  private static final Duration TTL = Duration.ofDays(1);

  private static final String DEVICES = """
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
    Instant now = clock.instant();
    var deliveries = Deliveries.due(db, now, Deliveries.Channel.PUSH, DEVICES, (rs, n) -> new Delivery(Deliveries.item(rs),
        new WebPushSender.Target(rs.getString("endpoint"), rs.getString("p256dh"), rs.getString("auth"))));
    for (var d : deliveries) {
      Duration ttl = d.item().startsAt() != null && d.item().type() == NotificationService.Type.MANDATORY_EVENT
          ? Duration.between(now, d.item().startsAt()) : TTL;
      push.sendSoon(d.target(), PushCopy.of(d.item(), now), ttl);
    }
    return deliveries.size();
  }
}
