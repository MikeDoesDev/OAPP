package org.orgpoints.notifications;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The two Slack Web API methods the app uses (T17), over the JDK's HttpClient: {@code users.lookupByEmail} finds a
 * member who connected Slack, and {@code chat.postMessage} sends them a direct message from the app's bot, or posts in
 * the officers' announcements channel (T39, {@link SlackChannel}).
 *
 * <p>Off without {@code SLACK_BOT_TOKEN}. The token goes only in the Authorization header and is never logged.
 */
@Service
public class SlackApi {
  private static final Logger log = LoggerFactory.getLogger(SlackApi.class);
  private static final Duration TIMEOUT = Duration.ofSeconds(10);
  /** Slack errors that mean this member's Slack account can't be reached any more: forget it. */
  static final Set<String> GONE = Set.of("users_not_found", "user_not_found", "channel_not_found", "user_disabled", "cannot_dm_bot", "is_archived");

  enum Outcome { OK, GONE, RATE_LIMITED, FAILED }

  /** What Slack answered: the outcome, the user ID for a lookup, how long to wait when rate limited, and Slack's error code. */
  record Reply(Outcome outcome, String userId, Duration retryAfter, String error) {
    static Reply of(Outcome outcome) {
      return new Reply(outcome, null, null, null);
    }

    static Reply failed(Outcome outcome, String error) {
      return new Reply(outcome, null, null, error);
    }
  }

  /** A message: its text, which is also the notification preview when it has blocks, and its Block Kit blocks or null. */
  record Message(String text, List<Map<String, Object>> blocks) {
    static Message text(String text) {
      return new Message(text, null);
    }
  }

  private final String baseUrl;
  private final String token;
  private final HttpClient http;
  private final ObjectMapper json = new ObjectMapper();

  @Autowired
  public SlackApi(@Value("${app.slack.bot-token:}") String token) {
    this("https://slack.com/api", token, HttpClient.newBuilder().connectTimeout(TIMEOUT).build());
    if (!enabled()) log.info("Slack messages are off: set SLACK_BOT_TOKEN to turn them on.");
  }

  SlackApi(String baseUrl, String token, HttpClient http) {
    this.baseUrl = baseUrl; this.token = token == null ? "" : token.trim(); this.http = http;
  }

  boolean enabled() {
    return !token.isEmpty();
  }

  /** The Slack user with this email in the workspace, or GONE when there is none (or it was deactivated). */
  Reply lookupByEmail(String email) {
    var request = request("users.lookupByEmail?email=" + URLEncoder.encode(email, StandardCharsets.UTF_8)).GET().build();
    return call("users.lookupByEmail", request, body -> {
      JsonNode user = body.path("user");
      return user.path("deleted").asBoolean(false) || user.path("is_bot").asBoolean(false)
          ? Reply.of(Outcome.GONE) : new Reply(Outcome.OK, user.path("id").asString(), null, null);
    });
  }

  /**
   * Posts in a channel the bot was invited to, or sends a direct message: Slack opens the bot's conversation with the
   * user when the channel is their user ID.
   */
  Reply postMessage(String channel, String text) {
    return postMessage(channel, Message.text(text));
  }

  /** The same, with blocks when the message has them. */
  Reply postMessage(String channel, Message message) {
    var fields = new LinkedHashMap<String, Object>(Map.of("channel", channel, "text", message.text(), "unfurl_links", false, "unfurl_media", false));
    if (message.blocks() != null) fields.put("blocks", message.blocks());
    String body = json.writeValueAsString(fields);
    var request = request("chat.postMessage").header("Content-Type", "application/json; charset=utf-8")
        .POST(HttpRequest.BodyPublishers.ofString(body)).build();
    return call("chat.postMessage", request, ok -> Reply.of(Outcome.OK));
  }

  private HttpRequest.Builder request(String path) {
    return HttpRequest.newBuilder(URI.create(baseUrl + "/" + path)).timeout(TIMEOUT).header("Authorization", "Bearer " + token);
  }

  private Reply call(String method, HttpRequest request, java.util.function.Function<JsonNode, Reply> onOk) {
    try {
      var response = http.send(request, HttpResponse.BodyHandlers.ofString());
      if (response.statusCode() == 429) {
        long seconds = response.headers().firstValue("Retry-After").map(SlackApi::seconds).orElse(1L);
        return new Reply(Outcome.RATE_LIMITED, null, Duration.ofSeconds(seconds), "ratelimited");
      }
      if (response.statusCode() != 200) {
        log.warn("Slack {} answered HTTP {}", method, response.statusCode());
        return Reply.of(Outcome.FAILED);
      }
      JsonNode body = json.readTree(response.body());
      if (body.path("ok").asBoolean(false)) return onOk.apply(body);
      String error = body.path("error").asString("unknown");
      if (GONE.contains(error)) return Reply.failed(Outcome.GONE, error);
      // Token-level errors (invalid_auth, account_inactive, token_revoked, missing_scope) are the server's problem,
      // not the member's: log the code, keep their account.
      log.warn("Slack {} failed: {}", method, error);
      return Reply.failed(Outcome.FAILED, error);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return Reply.of(Outcome.FAILED);
    } catch (Exception e) {
      log.warn("Slack {} failed: {}", method, e.getClass().getSimpleName());
      return Reply.of(Outcome.FAILED);
    }
  }

  private static long seconds(String value) {
    try {
      return Math.max(0, Long.parseLong(value.trim()));
    } catch (NumberFormatException e) {
      return 1;
    }
  }
}
