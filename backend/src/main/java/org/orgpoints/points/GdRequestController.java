package org.orgpoints.points;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/** Gladiator Dash requests: members ask; officers with the gd switch and the GD leads review. */
@RestController
@RequestMapping("/api")
public class GdRequestController {
  private final GdRequests requests;
  private final MemberAccess access;

  public GdRequestController(GdRequests requests, MemberAccess access) {
    this.requests = requests;
    this.access = access;
  }

  @PostMapping("/me/gd-requests")
  Object submit(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody GdRequests.NewRequest r) {
    return Map.of("id", requests.submit(access.require(user).id(), r));
  }

  @GetMapping("/me/gd-requests")
  Object mine(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    return requests.mine(access.require(user).id(), semesterId);
  }

  @PostMapping("/me/gd-requests/{id}/withdraw")
  Object withdraw(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    requests.withdraw(access.require(user).id(), id);
    return Map.of("status", "WITHDRAWN");
  }

  /** Same people who record Gladiator Dash (MemberAccess.gd): reading the queue needs the right to decide it. */
  @GetMapping("/gd/requests")
  Object queue(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.gd(user);
    return requests.queue(semesterId);
  }

  @PostMapping("/gd/requests/{id}/decide")
  Object decide(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody GdRequests.Decision d) {
    requests.decide(access.gd(user), id, d);
    return Map.of("status", d.approve() ? "APPROVED" : "DENIED");
  }
}
