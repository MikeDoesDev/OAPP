package org.orgpoints.notifications;

import java.util.Map;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/**
 * Slack direct messages for the signed-in member only (T17): there is no way to connect or change anyone else. Writes
 * are CSRF-protected and rate-limited like every other write.
 */
@RestController
@RequestMapping("/api/me/slack")
public class SlackController {
  private final SlackAccounts slack;
  private final MemberAccess access;

  public SlackController(SlackAccounts slack, MemberAccess access) {
    this.slack = slack; this.access = access;
  }

  @GetMapping
  public SlackAccounts.Status status(@AuthenticationPrincipal OidcUser user) {
    return slack.status(access.require(user).id());
  }

  @PostMapping
  public SlackAccounts.Status connect(@AuthenticationPrincipal OidcUser user) {
    return slack.connect(access.require(user).id());
  }

  @DeleteMapping
  public Map<String, String> disconnect(@AuthenticationPrincipal OidcUser user) {
    slack.disconnect(access.require(user).id());
    return Map.of("status", "DISCONNECTED");
  }

  @PostMapping("/preferences")
  public Map<String, String> preference(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody NotificationController.Preference body) {
    slack.preference(access.require(user).id(), body.type(), body.enabled());
    return Map.of("status", "SAVED");
  }
}
