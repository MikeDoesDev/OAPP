package org.orgpoints.community;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/**
 * "Discuss in Slack" links (docs/decisions.md D17, first step). Officers with the "posts" switch set one link per
 * topic; members read them. Ordinary links only: nothing is posted to Slack, and the officers-only channel link is
 * never sent to members.
 */
@RestController
@RequestMapping("/api")
public class SlackLinks {
  static final List<String> TOPICS = List.of("general", "Service", "Brotherhood", "Leadership", "officers");
  private static final Pattern URL = Pattern.compile("^https://[A-Za-z0-9-]+\\.slack\\.com/[^\\s\"'<>]{1,280}$");
  private final JdbcTemplate db;
  private final MemberAccess access;
  private final AuditLog audit;
  private final Clock clock;

  public SlackLinks(JdbcTemplate db, MemberAccess access, AuditLog audit, Clock clock) {
    this.db = db; this.access = access; this.audit = audit; this.clock = clock;
  }

  public record Link(String label, String url) {}

  /** Members get every topic but "officers"; officers get all of them. */
  @GetMapping("/slack/links")
  public Map<String, Object> links(@AuthenticationPrincipal OidcUser user) {
    boolean officer = "officer".equals(access.require(user).role());
    var out = new LinkedHashMap<String, Object>();
    for (var row : db.queryForList("SELECT topic, label, url FROM slack_channels ORDER BY topic")) {
      if (!officer && "officers".equals(row.get("topic"))) continue;
      out.put((String) row.get("topic"), Map.of("label", row.get("label"), "url", row.get("url")));
    }
    return out;
  }

  /** Sets (or, with an empty url, clears) one topic's link. */
  @PostMapping("/officer/slack/links/{topic}")
  public Map<String, Object> save(@AuthenticationPrincipal OidcUser user, @PathVariable String topic, @RequestBody Link input) {
    var actor = access.can(user, "posts", "bulletin posts, polls and documents");
    if (!TOPICS.contains(topic)) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Unknown topic.");
    String url = input.url() == null ? "" : input.url().trim();
    if (url.isEmpty()) {
      db.update("DELETE FROM slack_channels WHERE topic=?", topic);
      audit.record(actor.id(), "SLACK_LINK_CLEARED", null, null, topic);
      return Map.of("status", "CLEARED");
    }
    if (!URL.matcher(url).matches())
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_LINK", "Use a Slack link like https://yourteam.slack.com/archives/C0123.");
    String label = input.label() == null || input.label().isBlank() ? "#" + topic.toLowerCase(Locale.ROOT) : input.label().trim();
    if (label.length() > 80) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_LINK", "Keep the channel name under 80 characters.");
    db.update("""
        INSERT INTO slack_channels(topic,label,url,updated_by,updated_at) VALUES (?,?,?,?,?)
        ON CONFLICT (topic) DO UPDATE SET label=EXCLUDED.label, url=EXCLUDED.url, updated_by=EXCLUDED.updated_by, updated_at=EXCLUDED.updated_at""",
        topic, label, url, actor.id(), Timestamp.from(clock.instant()));
    audit.record(actor.id(), "SLACK_LINK_SET", null, null, topic + " → " + label);
    return Map.of("status", "SAVED");
  }
}
