package org.orgpoints.group;

import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

@RestController
@RequestMapping("/api/leadership/{semester}")
public class LeadershipHistoryController {
  private final MemberAccess access;
  private final LeadershipHistory history;
  public LeadershipHistoryController(MemberAccess access, LeadershipHistory history) {
    this.access=access; this.history=history;
  }
  @GetMapping("/audit") Object audit(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester,
      @RequestParam(defaultValue="0") int offset) {
    return history.audit(access.require(user).id(), semester, offset);
  }
  @GetMapping("/results") Object results(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return history.results(access.require(user).id(), semester);
  }
  @GetMapping("/group-progress") Object progress(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return history.progress(access.require(user).id(), semester);
  }
}
