package org.orgpoints.notifications;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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
import org.orgpoints.officer.Settings;

/**
 * Announcements in one Slack channel (T39, D26): every two minutes, posts organization-wide news into the channel
 * officers chose: new bulletin posts, new polls and, in Slack blocks ({@link SlackEventMessages}, T47), new events, an
 * update at 8 am Central (today's events; on Mondays the rest of the week too) and an alert "push.reminder_hours"
 * before events ("slack.channel_reminders": none, mandatory or every event). Never group posts, requests, points or anything
 * about one member: alumni and non-members may be in the workspace (D6d, D14).
 *
 * <ul>
 *   <li><b>Off</b> without the server's Slack token, until "slack.channel_enabled" is on, and without a channel.</li>
 *   <li><b>Only what is new</b>: items from after the switch went on, and posts, polls and events from the last day
 *       ({@link Deliveries#FRESH}), so a server that slept never posts a backlog.</li>
 *   <li><b>Once each</b>: an item's key goes into {@code slack_channel_posts} before it is posted. If Slack refuses,
 *       the key is removed again so it is tried later, and nothing more is posted in that run.</li>
 *   <li><b>Quiet hours</b> ("push.quiet_hours"): posts, polls and new events wait until 7 am; alerts go at their
 *       time.</li>
 *   <li><b>Errors</b>: Slack's last error for the channel is kept and shown next to the setting. After one, the next
 *       try waits {@link #BACK_OFF}, so an app that isn't in the channel isn't retried every run.</li>
 * </ul>
 *
 * <p>Everything runs on one thread of its own, so a slow or rate-limited Slack never holds up other jobs.
 */
@Service
public class SlackChannel implements Settings.Owner {
  private static final Logger log = LoggerFactory.getLogger(SlackChannel.class);
  static final Duration BACK_OFF = Duration.ofMinutes(15);
  static final LocalTime MORNING_AT = LocalTime.of(8, 0);
  /** The columns {@link #event} reads. */
  private static final String EVENT = """
      id, title, all_day, mandatory, location, COALESCE(starts_at, opens_at) AS start, COALESCE(ends_at, closes_at) AS finish
      """;
  static final int EXCERPT = 300;
  private static final Duration LONGEST_WAIT = Duration.ofMinutes(1);
  private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("EEEE, MMM d", Locale.US);
  static final String NOT_IN_CHANNEL = "The app isn't in that channel: invite it with /invite @One Army Points";

  /** One message: its key and what it says; a morning with nothing to list has no message and only uses up its key. */
  record Post(String key, Instant at, SlackApi.Message message) {}

  private final JdbcTemplate db;
  private final Clock clock;
  private final SlackApi slack;
  private final String publicUrl;
  private final Executor executor;
  private final SlackNotifications.Pause pause;

  @Autowired
  public SlackChannel(JdbcTemplate db, Clock clock, SlackApi slack, @Value("${app.public-url}") String publicUrl) {
    this(db, clock, slack, publicUrl, new ThreadPoolExecutor(1, 1, 30, TimeUnit.SECONDS, new LinkedBlockingQueue<>(1),
        Thread.ofPlatform().name("slack-channel-", 0).daemon().factory(), new ThreadPoolExecutor.DiscardPolicy()),
        duration -> Thread.sleep(duration));
  }

  SlackChannel(JdbcTemplate db, Clock clock, SlackApi slack, String publicUrl, Executor executor, SlackNotifications.Pause pause) {
    this.db = db; this.clock = clock; this.slack = slack; this.publicUrl = publicUrl; this.executor = executor; this.pause = pause;
  }

  @Scheduled(initialDelayString = "PT90S", fixedDelayString = "PT2M")
  public void scheduled() {
    executor.execute(() -> {
      try {
        int posted = run();
        if (posted > 0) log.info("Posted {} announcements in Slack", posted);
      } catch (RuntimeException e) {
        log.warn("Slack channel run failed", e);
      }
    });
  }

  /** Posts what is due now and returns how many messages were posted. */
  int run() {
    if (!slack.enabled()) return 0;
    var switchedOn = db.queryForList("SELECT updated_at FROM settings WHERE key=? AND value='true'", Timestamp.class, Settings.SLACK_CHANNEL_ENABLED);
    String channel = Settings.read(db, Settings.SLACK_CHANNEL_ID);
    if (switchedOn.isEmpty() || channel.isEmpty()) return 0;
    Instant now = clock.instant();
    var failed = db.queryForList("SELECT failed_at FROM slack_channel_errors WHERE channel_id=?", Timestamp.class, channel);
    if (!failed.isEmpty() && failed.getFirst().toInstant().plus(BACK_OFF).isAfter(now)) return 0;

    int posted = 0;
    for (Post post : due(switchedOn.getFirst().toInstant(), now)) {
      if (db.update("INSERT INTO slack_channel_posts(source_key,posted_at) VALUES (?,?) ON CONFLICT DO NOTHING", post.key(), Timestamp.from(now)) == 0) continue;
      if (post.message() == null) continue;
      String error = send(channel, post.message());
      if (error != null) {
        db.update("DELETE FROM slack_channel_posts WHERE source_key=?", post.key());
        db.update("""
            INSERT INTO slack_channel_errors(channel_id,error,failed_at) VALUES (?,?,?)
            ON CONFLICT (channel_id) DO UPDATE SET error=EXCLUDED.error, failed_at=EXCLUDED.failed_at""", channel, error, Timestamp.from(now));
        log.warn("Slack channel {} refused an announcement ({}); trying again in {} minutes.{}", channel, error, BACK_OFF.toMinutes(),
            invite(error) ? " Invite the app to the channel with /invite @One Army Points." : "");
        return posted;
      }
      posted++;
      db.update("DELETE FROM slack_channel_errors");
    }
    return posted;
  }

  /** Everything due now, oldest first. Keys follow NotificationService.SOURCE where they mean the same item. */
  List<Post> due(Instant since, Instant now) {
    var posts = new ArrayList<Post>();
    boolean quiet = Boolean.parseBoolean(Settings.read(db, Settings.PUSH_QUIET_HOURS)) && Deliveries.quietEnds(now) != null;
    Timestamp from = Timestamp.from(since), to = Timestamp.from(now), fresh = Timestamp.from(now.minus(Deliveries.FRESH));
    if (!quiet) {
      db.query("""
          SELECT id, title, body, created_at FROM communication_posts
          WHERE NOT removed AND created_at BETWEEN ? AND ? AND created_at > ?""", rs -> {
        posts.add(new Post("post:" + rs.getObject("id", UUID.class), rs.getTimestamp("created_at").toInstant(), SlackApi.Message.text(
            SlackNotifications.text(publicUrl, "New bulletin post: " + rs.getString("title"), excerpt(rs.getString("body")), "/more/bulletin"))));
      }, from, to, fresh);
      db.query("""
          SELECT id, question, opens_at, closes_at FROM communication_polls
          WHERE opens_at BETWEEN ? AND ? AND opens_at > ? AND closes_at > ?""", rs -> {
        Instant closes = rs.getTimestamp("closes_at").toInstant();
        posts.add(new Post("poll:" + rs.getObject("id", UUID.class), rs.getTimestamp("opens_at").toInstant(), SlackApi.Message.text(
            SlackNotifications.text(publicUrl, "New poll: " + rs.getString("question"),
                "Closes " + closes.atZone(PushCopy.CENTRAL).format(DATE) + " at " + PushCopy.time(closes), "/more/polls"))));
      }, from, to, fresh, to);
      newEvents(from, to, fresh, posts);
    }
    var semester = db.queryForList("SELECT id FROM semesters ORDER BY starts_on DESC NULLS LAST, name DESC LIMIT 1", UUID.class);
    if (!semester.isEmpty()) {
      alerts(semester.getFirst(), since, now, posts);
      morning(semester.getFirst(), since, now, posts);
    }
    posts.sort(Comparator.comparing(Post::at));
    return posts;
  }

  /**
   * One post per event created in the window: never a calendar-only event, a cancelled (closed) one or one that has
   * already started (an officer adding a past event). An edit later posts nothing.
   */
  private void newEvents(Timestamp from, Timestamp to, Timestamp fresh, List<Post> posts) {
    db.query("SELECT " + EVENT + """
        , created_at FROM events
        WHERE kind='POINTS' AND NOT closed AND created_at BETWEEN ? AND ? AND created_at > ?
          AND COALESCE(starts_at, opens_at) > ?""", rs -> {
      var event = event(rs);
      posts.add(new Post("new-event:" + event.id(), rs.getTimestamp("created_at").toInstant(), SlackEventMessages.newEvent(publicUrl, event)));
    }, from, to, fresh, to);
  }

  /**
   * The alert "push.reminder_hours" before an event starts, for the events "slack.channel_reminders" names. Never for
   * a calendar-only, all-day, cancelled (closed) or started event, nor for one created less than that before it
   * starts: its new-event post said it all. The key holds the start, so a moved event gets a fresh alert.
   */
  private void alerts(UUID semester, Instant since, Instant now, List<Post> posts) {
    String which = Settings.read(db, Settings.SLACK_CHANNEL_REMINDERS);
    if (which.equals("OFF")) return;
    int hours = Integer.parseInt(Settings.read(db, Settings.PUSH_REMINDER_HOURS));
    Duration ahead = Duration.ofHours(hours);
    Timestamp alertFrom = Timestamp.from(since.plus(ahead)), alertTo = Timestamp.from(now.plus(ahead));
    db.query("SELECT " + EVENT + """
        FROM events
        WHERE semester_id=? AND kind='POINTS' AND NOT closed AND NOT all_day AND (mandatory OR ?)
          AND COALESCE(starts_at, opens_at) > ? AND COALESCE(starts_at, opens_at) BETWEEN ? AND ?
          AND (created_at IS NULL OR created_at <= COALESCE(starts_at, opens_at) - make_interval(hours => ?))""", rs -> {
      var event = event(rs);
      posts.add(new Post("channel-event:" + event.id() + ":" + event.start(), event.start().minus(ahead), SlackEventMessages.alert(publicUrl, event, hours, now)));
    }, semester, which.equals("ALL"), Timestamp.from(now), alertFrom, alertTo, hours);
  }

  /**
   * The update at 8 am Central, or later that day if the server was asleep; once per day. Today's events that haven't
   * ended, calendar-only ones included as in Wave 7's digest, and on Mondays the rest of the week. Cancelled events
   * (closed before check-in opened) are left out; a day with nothing to list uses up its key and posts nothing.
   */
  private void morning(UUID semester, Instant since, Instant now, List<Post> posts) {
    ZonedDateTime local = now.atZone(PushCopy.CENTRAL);
    if (local.toLocalTime().isBefore(MORNING_AT)) return;
    LocalDate today = local.toLocalDate();
    Instant at = today.atTime(MORNING_AT).atZone(PushCopy.CENTRAL).toInstant();
    if (at.isBefore(since)) return;
    var todays = events(semester, today, today.plusDays(1), now).stream().filter(event -> event.end().isAfter(now)).toList();
    var restOfWeek = today.getDayOfWeek() == DayOfWeek.MONDAY ? events(semester, today.plusDays(1), today.plusWeeks(1), now) : List.<SlackEventMessages.Event>of();
    posts.add(new Post("morning:" + today, at, SlackEventMessages.morning(publicUrl, today, todays, restOfWeek)));
  }

  /** The semester's events from one day (Central) up to another, cancelled ones left out, in order. */
  private List<SlackEventMessages.Event> events(UUID semester, LocalDate first, LocalDate until, Instant now) {
    return db.query("SELECT " + EVENT + """
        FROM events
        WHERE semester_id=? AND COALESCE(starts_at, opens_at) >= ? AND COALESCE(starts_at, opens_at) < ?
          AND NOT (closed AND COALESCE(closed_at, ?) < opens_at)
        ORDER BY start, title""", (rs, row) -> event(rs), semester,
        Timestamp.from(first.atStartOfDay(PushCopy.CENTRAL).toInstant()), Timestamp.from(until.atStartOfDay(PushCopy.CENTRAL).toInstant()),
        Timestamp.from(now));
  }

  private static SlackEventMessages.Event event(ResultSet rs) throws SQLException {
    return new SlackEventMessages.Event(rs.getObject("id", UUID.class), rs.getString("title"), rs.getTimestamp("start").toInstant(),
        rs.getTimestamp("finish").toInstant(), rs.getBoolean("all_day"), rs.getBoolean("mandatory"), rs.getString("location"));
  }

  /** Posts one message, waiting out rate limits. Returns null when posted, otherwise Slack's error code. */
  String send(String channel, SlackApi.Message message) {
    for (int attempt = 1; ; attempt++) {
      var reply = slack.postMessage(channel, message);
      if (reply.outcome() == SlackApi.Outcome.OK) return null;
      if (reply.outcome() != SlackApi.Outcome.RATE_LIMITED || attempt == SlackNotifications.ATTEMPTS) {
        return reply.error() == null ? "no_answer" : reply.error();
      }
      try {
        pause.sleep(reply.retryAfter().compareTo(LONGEST_WAIT) > 0 ? LONGEST_WAIT : reply.retryAfter());
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
        return "interrupted";
      }
    }
  }

  /** The first {@link #EXCERPT} characters of a bulletin post's text. */
  static String excerpt(String body) {
    String text = body.strip();
    return text.length() <= EXCERPT ? text : text.substring(0, EXCERPT - 1).stripTrailing() + "…";
  }

  private static boolean invite(String error) {
    return error.equals("not_in_channel") || error.equals("channel_not_found");
  }

  @Override
  public List<String> keys() {
    return List.of(Settings.SLACK_CHANNEL_ENABLED, Settings.SLACK_CHANNEL_ID, Settings.SLACK_CHANNEL_REMINDERS);
  }

  @Override
  public boolean configured() {
    return slack.enabled();
  }

  /** Slack's last error for the chosen channel, under the channel setting, until a post succeeds. */
  @Override
  public Map<String, Settings.Status> status() {
    String channel = Settings.read(db, Settings.SLACK_CHANNEL_ID);
    var rows = db.queryForList("SELECT error, failed_at FROM slack_channel_errors WHERE channel_id=?", channel);
    if (rows.isEmpty()) return Map.of();
    String error = (String) rows.getFirst().get("error");
    String message = invite(error) ? NOT_IN_CHANNEL : "Slack answered \"" + error + "\". The app tries again every " + BACK_OFF.toMinutes() + " minutes.";
    return Map.of(Settings.SLACK_CHANNEL_ID, new Settings.Status(message, ((Timestamp) rows.getFirst().get("failed_at")).toInstant()));
  }

  @PreDestroy
  void stop() {
    if (executor instanceof ExecutorService service) service.shutdown();
  }
}
