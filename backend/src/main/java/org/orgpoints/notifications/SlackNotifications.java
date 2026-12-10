package org.orgpoints.notifications;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.*;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Slack direct messages (docs/delivery-plan.md T17, D24): every two minutes, sends connected members in Slack exactly
 * what their phones would get ({@link Deliveries}: same items, rules and switch-on guard), once per member and item,
 * with the same wording ({@link PushCopy}). Members can also turn single types off for Slack only; those are marked
 * handled without sending, so turning one back on never sends old items. Switch: "slack.enabled".
 *
 * <p>Picking what is due is one quick query on the scheduler thread; sending happens on one thread of its own, so a
 * slow or rate-limited Slack (429, Retry-After) never holds up other jobs or a request. A member whose Slack account is
 * gone (deactivated, not found) is disconnected.
 */
@Service
public class SlackNotifications {
  private static final Logger log = LoggerFactory.getLogger(SlackNotifications.class);
  static final int ATTEMPTS = 3;
  private static final Duration LONGEST_WAIT = Duration.ofMinutes(1);

  private static final String ACCOUNTS = """
      SELECT d.key, d.type, d.title, d.href, d.detail, d.starts_at, d.member_id, a.slack_user_id
      FROM due d JOIN sent s ON s.member_id=d.member_id AND s.source_key=d.key JOIN slack_accounts a ON a.member_id=d.member_id
      LEFT JOIN notification_preferences p ON p.member_id=d.member_id AND p.type=d.type
      WHERE COALESCE(p.slack, true)
      """;

  record Delivery(UUID member, String slackUser, PushCopy.Item item) {}

  /** Waits before a retry; a field so tests don't sleep. */
  interface Pause { void sleep(Duration duration) throws InterruptedException; }

  private final JdbcTemplate db;
  private final Clock clock;
  private final SlackApi slack;
  private final String publicUrl;
  private final Executor executor;
  private final Pause pause;

  @Autowired
  public SlackNotifications(JdbcTemplate db, Clock clock, SlackApi slack, @Value("${app.public-url}") String publicUrl) {
    this(db, clock, slack, publicUrl, new ThreadPoolExecutor(1, 1, 30, TimeUnit.SECONDS, new LinkedBlockingQueue<>(50),
        Thread.ofPlatform().name("slack-", 0).daemon().factory()), duration -> Thread.sleep(duration));
  }

  SlackNotifications(JdbcTemplate db, Clock clock, SlackApi slack, String publicUrl, Executor executor, Pause pause) {
    this.db = db; this.clock = clock; this.slack = slack; this.publicUrl = publicUrl; this.executor = executor; this.pause = pause;
  }

  @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT2M")
  public void scheduled() {
    try {
      int due = run();
      if (due > 0) log.info("Sending {} Slack messages", due);
    } catch (RuntimeException e) {
      log.warn("Slack messages run failed", e);
    }
  }

  /** Records what is due now, hands it to the sending thread, and returns how many messages that is. */
  int run() {
    if (!slack.enabled()) return 0;
    Instant now = clock.instant();
    List<Delivery> deliveries = Deliveries.due(db, now, Deliveries.Channel.SLACK, ACCOUNTS,
        (rs, n) -> new Delivery(rs.getObject("member_id", UUID.class), rs.getString("slack_user_id"), Deliveries.item(rs)));
    if (deliveries.isEmpty()) return 0;
    try {
      executor.execute(() -> deliveries.forEach(d -> send(d, now)));
    } catch (RejectedExecutionException e) {
      // The sending thread is far behind; these were recorded, so they are skipped rather than sent twice.
      log.warn("Slack sending is backed up; skipped {} messages", deliveries.size());
    }
    return deliveries.size();
  }

  /** Sends one message, waiting out rate limits; forgets the member's Slack account when Slack says it is gone. */
  void send(Delivery delivery, Instant now) {
    String text = text(PushCopy.of(delivery.item(), now));
    for (int attempt = 1; attempt <= ATTEMPTS; attempt++) {
      var reply = slack.postMessage(delivery.slackUser(), text);
      switch (reply.outcome()) {
        case OK, FAILED -> { return; }
        case GONE -> {
          db.update("DELETE FROM slack_accounts WHERE member_id=? AND slack_user_id=?", delivery.member(), delivery.slackUser());
          return;
        }
        case RATE_LIMITED -> {
          if (attempt == ATTEMPTS) {
            log.warn("Slack kept rate limiting; one message not sent");
            return;
          }
          try {
            pause.sleep(reply.retryAfter().compareTo(LONGEST_WAIT) > 0 ? LONGEST_WAIT : reply.retryAfter());
          } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return;
          }
        }
      }
    }
  }

  /** The phone's title in bold, its line, and a link to the screen it opens. */
  String text(PushSubscriptions.Message message) {
    return text(publicUrl, message.title(), message.body(), message.url());
  }

  /** A Slack message: the title in bold, the body if any, and a link to {@code path} in the app. Shared with SlackChannel. */
  static String text(String publicUrl, String title, String body, String path) {
    String link = "<" + publicUrl.replaceAll("/+$", "") + path + "|Open in One Army Points>";
    return "*" + escape(title) + "*\n" + (body.isEmpty() ? "" : escape(body) + "\n") + link;
  }

  /** Slack's three control characters; everything else is shown as typed. */
  static String escape(String text) {
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
  }

  @PreDestroy
  void stop() {
    if (executor instanceof ExecutorService service) service.shutdown();
  }
}
