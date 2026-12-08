package org.orgpoints.notifications;

import java.util.Map;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/**
 * Phone notifications for the signed-in member's own devices (T9). Alumni may use them too: nothing sent carries
 * points. Writes are CSRF-protected like every other write; the test is limited to 3 an hour (RateLimitFilter).
 */
@RestController
@RequestMapping("/api")
public class PushController {
  private final PushSubscriptions push;
  private final MemberAccess access;

  public PushController(PushSubscriptions push, MemberAccess access) {
    this.push = push; this.access = access;
  }

  public record Endpoint(@NotBlank @Size(max = 1000) String endpoint) {}

  /** Whether push is set up on this server, and the key browsers subscribe with. */
  @GetMapping("/push/config")
  public PushSubscriptions.Config config(@AuthenticationPrincipal OidcUser user) {
    access.require(user);
    return push.config();
  }

  @PostMapping("/me/push-subscriptions")
  public Map<String, String> save(@AuthenticationPrincipal OidcUser user, @RequestBody PushSubscriptions.Device device) {
    push.save(access.require(user).id(), device);
    return Map.of("status", "SAVED");
  }

  @DeleteMapping("/me/push-subscriptions")
  public Map<String, String> remove(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Endpoint body) {
    push.remove(access.require(user).id(), body.endpoint());
    return Map.of("status", "REMOVED");
  }

  @PostMapping("/me/push-subscriptions/test")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public Map<String, String> test(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Endpoint body) {
    push.sendTest(access.require(user).id(), body.endpoint());
    return Map.of("status", "SENDING");
  }
}
