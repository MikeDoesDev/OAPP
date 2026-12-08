package org.orgpoints.points;

import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.orgpoints.members.MemberAccess;

/** The signed-in member's own semester recap. There is no way to ask for someone else's. */
@RestController
public class SemesterRecapController {
  private final SemesterRecap recap;
  private final MemberAccess access;

  public SemesterRecapController(SemesterRecap recap, MemberAccess access) {
    this.recap = recap;
    this.access = access;
  }

  @GetMapping("/api/me/recap")
  Object recap(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    return recap.of(access.require(user).id(), semesterId);
  }
}
