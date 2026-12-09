package org.orgpoints.buddies;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/**
 * Accountability buddies (T27). Every endpoint needs a signed-in active member and the buddies setting switched on
 * for them (404 otherwise); pair endpoints answer only the pair's two members (403 for anyone else). Alumni are
 * stopped earlier by AlumniGate. Writes are CSRF-protected and rate-limited by the shared filters.
 */
@RestController
@RequestMapping("/api/buddies")
public class BuddyController {
  private final Buddies buddies;
  private final MemberAccess access;

  public BuddyController(Buddies buddies, MemberAccess access) {
    this.buddies = buddies;
    this.access = access;
  }

  public record Invite(@NotNull UUID semesterId, @NotNull UUID memberId) {}

  /** Your buddy, the invitation you sent and the ones waiting for you, this semester. */
  @GetMapping
  Object state(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    return buddies.state(access.require(user).id(), semesterId);
  }

  /** Members you could invite, by name (two letters or more). */
  @GetMapping("/search")
  Object search(@AuthenticationPrincipal OidcUser user, @RequestParam String q) {
    return buddies.search(access.require(user).id(), q.length() > 80 ? q.substring(0, 80) : q);
  }

  @PostMapping("/invite")
  Object invite(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Invite body) {
    return buddies.invite(access.require(user).id(), body.semesterId(), body.memberId());
  }

  @PostMapping("/{pairId}/accept")
  Object accept(@AuthenticationPrincipal OidcUser user, @PathVariable UUID pairId) {
    buddies.accept(access.require(user).id(), pairId);
    return Map.of("status", "ACCEPTED");
  }

  /** Ends a pair, declines an invitation or withdraws one. */
  @PostMapping("/{pairId}/end")
  Object end(@AuthenticationPrincipal OidcUser user, @PathVariable UUID pairId) {
    buddies.end(access.require(user).id(), pairId);
    return Map.of("status", "ENDED");
  }

  /** What you see of your buddy: points with pace, attendance rate and their next useful events. */
  @GetMapping("/{pairId}")
  Object view(@AuthenticationPrincipal OidcUser user, @PathVariable UUID pairId) {
    return buddies.view(access.require(user).id(), pairId);
  }

  /** Sends your buddy a check-in notification. One a day per pair. */
  @PostMapping("/{pairId}/check-in")
  Object checkIn(@AuthenticationPrincipal OidcUser user, @PathVariable UUID pairId) {
    return buddies.checkIn(access.require(user).id(), pairId);
  }
}
