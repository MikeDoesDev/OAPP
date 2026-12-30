package org.orgpoints.officer;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * Organization policy as data. Every rule the organization has not finally decided lives here with a safe
 * default, so officers can change it from the Settings screen without new code.
 *
 * <p>To add a setting: add a {@link Definition} to {@link #DEFINITIONS}. It then appears on the officer Settings
 * screen automatically, is validated on save, and every change is written to the audit log. Read it in code with
 * {@link #get}, {@link #flag} or {@link #number}. No migration is needed: a missing row means "use the default".
 */
@Service
public class Settings {

  /** How a setting is edited and validated. */
  public enum Kind { CHOICE, TOGGLE, NUMBER, TEXT }

  /** One choice of a CHOICE setting: the stored value and what the officer reads. */
  public record Option(String value, String label) {}

  /**
   * @param key stable identifier stored in the database
   * @param group heading on the Settings screen
   * @param label the question this setting answers
   * @param help what changes for members, in a sentence or two
   * @param defaultValue used until an officer chooses something else; always the cautious option
   * @param options the allowed values for a CHOICE setting
   * @param min smallest allowed value for a NUMBER setting
   * @param max largest allowed value for a NUMBER setting
   * @param pattern what a TEXT setting must match; empty (not set) is always allowed and is the default
   */
  public record Definition(String key, String group, String label, String help, Kind kind, String defaultValue,
      List<Option> options, int min, int max, String pattern) {
    static Definition choice(String key, String group, String label, String help, String defaultValue, Option... options) {
      return new Definition(key, group, label, help, Kind.CHOICE, defaultValue, List.of(options), 0, 0, null);
    }

    static Definition toggle(String key, String group, String label, String help, boolean defaultValue) {
      return new Definition(key, group, label, help, Kind.TOGGLE, String.valueOf(defaultValue), List.of(), 0, 0, null);
    }

    static Definition number(String key, String group, String label, String help, int defaultValue, int min, int max) {
      return new Definition(key, group, label, help, Kind.NUMBER, String.valueOf(defaultValue), List.of(), min, max, null);
    }

    static Definition text(String key, String group, String label, String help, String pattern) {
      return new Definition(key, group, label, help, Kind.TEXT, "", List.of(), 0, 0, pattern);
    }
  }

  /** A problem a feature reports next to one of its settings, such as the last error from an outside service. */
  public record Status(String message, Instant at) {}

  /**
   * A feature that owns some settings. While its server configuration is missing (an environment variable), its
   * settings are left off the Settings screen; it can also show a status line under one of them.
   */
  public interface Owner {
    List<String> keys();

    boolean configured();

    /** Status lines by setting key; none by default. */
    default Map<String, Status> status() {
      return Map.of();
    }
  }

  // Keys used from code. Keep them next to their definitions below.
  public static final String GD_CALLS = "gd.calls_required";
  public static final String GD_ACTIVITIES = "gd.activities_required";
  public static final String LATE_CREDIT = "checkin.late_credit";
  public static final String GROUP_SEES_ATTENDANCE = "groups.attendance_visible";
  public static final String REQUEST_REVIEWER = "requests.reviewer";
  public static final String POLL_ANONYMOUS = "polls.default_anonymous";
  public static final String AMENDMENT_THRESHOLD = "polls.amendment_threshold";
  public static final String PHOTO_RETENTION_DAYS = "photos.retention_days";
  public static final String REIMBURSEMENT_CLEANUP_DAYS = "reimbursements.cleanup_days";
  public static final String SESSION_IDLE_MINUTES = "session.idle_minutes";
  /** For members who chose "Keep me signed in on this device" (docs/mobile-ux-plan.md, item 1). */
  public static final String SESSION_KEPT_DAYS = "session.kept_days";
  public static final String STORAGE_LIMIT_MB = "storage.limit_mb";
  public static final String ATTENDANCE_HIGH_PERCENT = "attendance.high_percent";
  /** Events whose QR code changes every 30 seconds on a screen (RotatingQr). */
  public static final String ROTATING_QR_GRACE_SECONDS = "checkin.rotating_qr_grace_seconds";
  /** Accountability buddies (T27, officer decision 17): OFF, OFFICERS (officers try it with each other) or EVERYONE. */
  public static final String BUDDIES = "buddies.enabled";
  public static final String BUDDY_ALERT_PERCENT = "buddies.attendance_alert_percent";
  /** Phone notifications (T12, PushNotifications): the master switch, quiet hours and the mandatory event reminder. */
  public static final String PUSH_ENABLED = "push.enabled";
  public static final String PUSH_QUIET_HOURS = "push.quiet_hours";
  public static final String PUSH_REMINDER_HOURS = "push.reminder_hours";
  /** Slack direct messages (T17, SlackNotifications): the master switch. Quiet hours and reminders follow push. */
  public static final String SLACK_ENABLED = "slack.enabled";
  /** Announcements in one Slack channel (T39, SlackChannel): the switch, the channel and which events get an alert. */
  public static final String SLACK_CHANNEL_ENABLED = "slack.channel_enabled";
  public static final String SLACK_CHANNEL_ID = "slack.channel_id";
  public static final String SLACK_CHANNEL_REMINDERS = "slack.channel_reminders";

  static final List<Definition> DEFINITIONS = List.of(
      Definition.number(GD_CALLS, "Points rules", "Gladiator Dash: calls required",
          "How many calls a member needs for Gladiator Dash.", 5, 0, 100),
      Definition.number(GD_ACTIVITIES, "Points rules", "Gladiator Dash: qualifying activities required",
          "How many different qualifying activities a member needs. The Sponsorship Blitz is always required.", 3, 0, 50),
      Definition.choice(LATE_CREDIT, "Points rules", "Credit for late check-ins",
          "Applies only to events where an officer set a \"late after\" time. Late arrivals are always labeled Late.",
          "FULL",
          new Option("FULL", "Full points, labeled Late"),
          new Option("NONE", "No points, labeled Late")),
      Definition.toggle(GROUP_SEES_ATTENDANCE, "Privacy", "Group members can see each other's category progress",
          "Off: a group sees only goals and challenges. On: a group also sees each member's Service, Brotherhood and "
              + "Leadership totals. Individual events are never shown.", false),
      Definition.choice(REQUEST_REVIEWER, "Requests", "Who can decide point requests",
          "Applies to requests where the member named an officer who can confirm.",
          "ANY_OFFICER",
          new Option("ANY_OFFICER", "Any officer"),
          new Option("NAMED_OFFICER", "Only the officer the member named (any officer when no one is named)")),
      Definition.toggle(POLL_ANONYMOUS, "Polls", "New polls are anonymous by default",
          "The default for the \"anonymous\" choice when an officer creates a poll. It can be changed per poll.", false),
      Definition.number(AMENDMENT_THRESHOLD, "Polls", "Amendment votes: percent needed to pass",
          "The default threshold for a new amendment vote. It can be changed per vote.", 67, 50, 100),
      Definition.number(PHOTO_RETENTION_DAYS, "Privacy", "Delete proof and challenge photos after a semester ends",
          "0 keeps photos. Any other number deletes point-request proof photos and challenge photos that many days "
              + "after their semester's end date. Profile photos and goal photos are never deleted by this.", 0, 0, 730),
      Definition.number(REIMBURSEMENT_CLEANUP_DAYS, "Privacy", "Delete receipts and payout details this many days after a reimbursement is finished",
          "Finished means paid, denied or withdrawn. The request, amount and decisions stay. 0 keeps everything.", 0, 0, 1095),
      Definition.choice(SESSION_IDLE_MINUTES, "Sign-in", "Sign out after this long without activity",
          "Shorter is safer on shared computers. Longer is more convenient for the installed app on a member's own phone.",
          "30",
          new Option("30", "30 minutes"),
          new Option("240", "4 hours"),
          new Option("1440", "1 day"),
          new Option("10080", "7 days"),
          new Option("43200", "30 days")),
      Definition.choice(SESSION_KEPT_DAYS, "Sign-in", "Members who keep themselves signed in on their own device stay signed in for",
          "Counted from the last time they used the app, so anyone who opens it regularly never has to sign in again. "
              + "Members who untick \"Keep me signed in\" use the setting above instead.",
          "30",
          new Option("7", "7 days"),
          new Option("30", "30 days"),
          new Option("90", "90 days")),
      Definition.choice(ATTENDANCE_HIGH_PERCENT, "Attendance", "High attendance starts at",
          "Members at or above this share of the semester's events see a High attendance badge on Progress. "
              + "Only they see it; nobody is ranked.",
          "80",
          new Option("70", "70% of events"),
          new Option("75", "75% of events"),
          new Option("80", "80% of events"),
          new Option("85", "85% of events"),
          new Option("90", "90% of events")),
      Definition.number(ROTATING_QR_GRACE_SECONDS, "Attendance", "Rotating QR codes keep working for (seconds)",
          "For events that show their QR code on a screen. A code still works this long after it first appears, so a "
              + "slow sign-in on a weak connection still counts. Shorter makes shared screenshots stop working sooner.",
          90, 60, 600),
      Definition.choice(BUDDIES, "Accountability buddies", "Accountability buddies",
          "Two members who both agree see each other's points, pace, attendance rate and next useful events, and can "
              + "send one check-in a day. Nobody else sees a pair, and there is no list or ranking. While off, members "
              + "see \"Coming soon: accountability buddies\" on Me.",
          "OFF",
          new Option("OFF", "Off: members see \"Coming soon\""),
          new Option("OFFICERS", "Officers only, to try it with each other"),
          new Option("EVERYONE", "Every active member")),
      Definition.number(BUDDY_ALERT_PERCENT, "Accountability buddies", "A buddy's card turns amber below this attendance (%)",
          "The card also turns amber when the buddy is behind pace in any category. Only their buddy sees it.", 40, 0, 100),
      Definition.toggle(PUSH_ENABLED, "Phone notifications", "Send phone notifications",
          "Members who turned on phone notifications get request decisions, new posts and polls, the semester recap "
              + "and mandatory event reminders, following their own notification preferences. Nothing from before this "
              + "is switched on is sent.", false),
      Definition.toggle(PUSH_QUIET_HOURS, "Phone notifications", "Quiet hours, 10 pm to 7 am",
          "Notifications wait until 7 am. A reminder for an event that starts before 7 am still goes at its time.", true),
      Definition.number(PUSH_REMINDER_HOURS, "Phone notifications", "Remind members of mandatory events (hours before)",
          "One reminder, only to active members who haven't checked in or been excused. Never for cancelled events.", 2, 1, 48),
      Definition.toggle(SLACK_ENABLED, "Slack direct messages", "Send Slack direct messages",
          "Members who connect Slack in Me get the same notifications as phones, as direct messages from the One Army "
              + "Points Slack app, following their own preferences. Quiet hours and the reminder time above apply. "
              + "Nothing from before this is switched on is sent. Needs the server's Slack token; without it nothing is sent.", false),
      Definition.toggle(SLACK_CHANNEL_ENABLED, "Slack channel posts", "Post announcements in a Slack channel",
          "New bulletin posts, new polls, new events, a morning update at 8 am (today's events, and the rest of the week "
              + "on Mondays) and alerts 2 hours before events go to the channel below. Never group posts, requests, points "
              + "or anything personal. Nothing from before this is switched on is posted. Posts, polls and new events wait "
              + "for quiet hours to end. Separate from Slack direct messages.", false),
      Definition.text(SLACK_CHANNEL_ID, "Slack channel posts", "Slack channel ID",
          "In Slack, open the channel, click its name, and copy the Channel ID at the bottom of About (it looks like "
              + "C0123ABCD). Then invite the app there: type /invite @One Army Points in the channel.", "^[CG][A-Z0-9]{6,}$"),
      Definition.choice(SLACK_CHANNEL_REMINDERS, "Slack channel posts", "Event reminders in the channel",
          "One alert per event, 2 hours before it starts. Never for calendar-only, all-day or cancelled events, events "
              + "that have started, or events created less than 2 hours before they start.",
          "ALL",
          new Option("OFF", "None"),
          new Option("MANDATORY", "Mandatory events"),
          new Option("ALL", "Every event")),
      Definition.number(STORAGE_LIMIT_MB, "Storage", "Database size limit (MB)",
          "The size your database plan allows. The storage meter warns as the database approaches it.", 1024, 100, 1048576));

  private static final Map<String, Definition> BY_KEY = new LinkedHashMap<>();
  static {
    for (Definition d : DEFINITIONS) BY_KEY.put(d.key(), d);
  }

  private final JdbcTemplate db;
  private final AuditLog audit;
  private final ObjectProvider<Owner> owners;

  public Settings(JdbcTemplate db, AuditLog audit) {
    this(db, audit, null);
  }

  /** {@code owners} is looked up when the screen asks, so a feature may use Settings itself without a cycle. */
  @Autowired
  public Settings(JdbcTemplate db, AuditLog audit, ObjectProvider<Owner> owners) {
    this.db = db;
    this.audit = audit;
    this.owners = owners;
  }

  /** The current value of a setting, or its default when no officer has changed it. */
  public String get(String key) {
    return read(db, key);
  }

  /** Same as {@link #get}, for services that only hold a JdbcTemplate (it joins their transaction). */
  public static String read(JdbcTemplate db, String key) {
    Definition definition = definition(key);
    var rows = db.queryForList("SELECT value FROM settings WHERE key = ?", String.class, key);
    return rows.isEmpty() || !valid(definition, rows.getFirst()) ? definition.defaultValue() : rows.getFirst();
  }

  public boolean flag(String key) {
    return Boolean.parseBoolean(get(key));
  }

  public int number(String key) {
    return Integer.parseInt(get(key));
  }

  /** Every setting with its current value, for the officer Settings screen, without those of unconfigured features. */
  public List<Map<String, Object>> all() {
    var hidden = new HashSet<String>();
    var status = new LinkedHashMap<String, Status>();
    if (owners != null) owners.forEach(owner -> {
      if (owner.configured()) status.putAll(owner.status());
      else hidden.addAll(owner.keys());
    });
    var stored = new LinkedHashMap<String, Map<String, Object>>();
    db.queryForList("""
        SELECT s.key, s.value, s.updated_at, m.display_name AS updated_by_name
        FROM settings s LEFT JOIN members m ON m.id = s.updated_by""").forEach(row -> stored.put((String) row.get("key"), row));
    var result = new ArrayList<Map<String, Object>>();
    for (Definition d : DEFINITIONS) {
      if (hidden.contains(d.key())) continue;
      var row = stored.get(d.key());
      String value = row != null && valid(d, (String) row.get("value")) ? (String) row.get("value") : d.defaultValue();
      var item = new LinkedHashMap<String, Object>();
      item.put("key", d.key());
      item.put("group", d.group());
      item.put("label", d.label());
      item.put("help", d.help());
      item.put("kind", d.kind().name());
      item.put("value", value);
      item.put("defaultValue", d.defaultValue());
      item.put("options", d.options());
      item.put("min", d.min());
      item.put("max", d.max());
      item.put("updatedAt", row == null ? null : row.get("updated_at"));
      item.put("updatedByName", row == null ? null : row.get("updated_by_name"));
      item.put("status", status.get(d.key()));
      result.add(item);
    }
    return result;
  }

  /** Changes a setting. Officers only (checked by the caller); validated here; always audited. */
  @Transactional
  public void set(MemberAccess.Member actor, String key, String rawValue) {
    Definition definition = definition(key);
    String value = rawValue == null ? "" : rawValue.trim();
    if (!valid(definition, value)) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_SETTING", "That value isn't allowed for this setting.");
    }
    if (definition.kind() == Kind.NUMBER) value = String.valueOf(Integer.parseInt(value));
    String before = get(key);
    if (before.equals(value)) return;
    db.update("""
        INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, now())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()""",
        key, value, actor.id());
    audit.record(actor.id(), "SETTING_CHANGED", null, null,
        definition.label() + ": " + display(definition, before) + " → " + display(definition, value));
  }

  private static Definition definition(String key) {
    Definition definition = BY_KEY.get(key);
    if (definition == null) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Unknown setting.");
    return definition;
  }

  private static boolean valid(Definition d, String value) {
    if (value == null) return false;
    switch (d.kind()) {
      case TOGGLE:
        return value.equals("true") || value.equals("false");
      case CHOICE:
        return d.options().stream().anyMatch(o -> o.value().equals(value));
      case TEXT:
        return value.isEmpty() || value.matches(d.pattern());
      default:
        try {
          int n = Integer.parseInt(value);
          return n >= d.min() && n <= d.max();
        } catch (NumberFormatException e) {
          return false;
        }
    }
  }

  /** The value as an officer reads it, for audit entries. */
  private static String display(Definition d, String value) {
    if (d.kind() == Kind.TOGGLE) return value.equals("true") ? "On" : "Off";
    if (d.kind() == Kind.TEXT && value.isEmpty()) return "Not set";
    if (d.kind() == Kind.CHOICE) {
      return d.options().stream().filter(o -> o.value().equals(value)).map(Option::label).findFirst().orElse(value);
    }
    return value;
  }
}
