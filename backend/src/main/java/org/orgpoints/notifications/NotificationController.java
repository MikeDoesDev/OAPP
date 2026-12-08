package org.orgpoints.notifications;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

@RestController
@RequestMapping("/api/me/notifications")
public class NotificationController {
  private final NotificationService notifications;
  private final MemberAccess access;
  public NotificationController(NotificationService notifications, MemberAccess access) { this.notifications = notifications; this.access = access; }
  public record Preference(@NotNull NotificationService.Type type, @NotNull Boolean enabled) {}
  public record Read(@NotNull UUID semesterId, @NotNull @Size(max=200) List<@NotNull @Size(max=180) String> keys) {}

  @GetMapping
  public Object feed(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    return notifications.feed(access.require(user).id(), semesterId);
  }
  @GetMapping("/preferences")
  public Object preferences(@AuthenticationPrincipal OidcUser user) { return notifications.preferences(access.require(user).id()); }
  @PostMapping("/preferences")
  public Object preference(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Preference body) {
    notifications.preference(access.require(user).id(), body.type(), body.enabled());
    return Map.of("status", "SAVED");
  }
  @PostMapping("/read")
  public Object read(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Read body) {
    notifications.read(access.require(user).id(), body.semesterId(), body.keys());
    return Map.of("status", "READ");
  }
}
