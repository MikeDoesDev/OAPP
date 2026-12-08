package org.orgpoints.events;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/** Automatic Google Calendar sync. Admin only, like the rest of Settings. */
@RestController
@RequestMapping("/api/officer/calendar-sync")
public class CalendarSyncController {
  private final MemberAccess access;
  private final CalendarSync sync;

  public CalendarSyncController(MemberAccess access, CalendarSync sync) {
    this.access = access;
    this.sync = sync;
  }

  public record Address(@NotBlank @Size(max = 400) String address) {}

  @GetMapping
  Object status(@AuthenticationPrincipal OidcUser user) {
    access.admin(user);
    return sync.status();
  }

  @PostMapping
  Object configure(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Address input) {
    return sync.configure(access.admin(user), input.address());
  }

  @PostMapping("/run")
  Object run(@AuthenticationPrincipal OidcUser user) {
    access.admin(user);
    sync.run();
    return sync.status();
  }

  @PostMapping("/remove")
  Object remove(@AuthenticationPrincipal OidcUser user) {
    sync.remove(access.admin(user));
    return Map.of("status", "REMOVED");
  }
}
