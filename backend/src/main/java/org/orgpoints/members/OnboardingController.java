package org.orgpoints.members;

import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/me/onboarding")
public class OnboardingController {
  private final MemberAccess access;
  private final Onboarding onboarding;

  public OnboardingController(MemberAccess access, Onboarding onboarding) {
    this.access = access;
    this.onboarding = onboarding;
  }

  @GetMapping
  Onboarding.Summary summary(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semester) {
    return onboarding.summary(access.require(user).id(), semester);
  }

  public record Review(@NotNull UUID semester) {}
  public record Dismiss(@NotNull UUID semester, @NotNull Boolean dismissed) {}

  @PostMapping("/points-reviewed")
  Onboarding.Summary review(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Review action) {
    return onboarding.review(access.require(user).id(), action.semester());
  }

  @PostMapping("/dismiss")
  Onboarding.Summary dismiss(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Dismiss action) {
    return onboarding.dismiss(access.require(user).id(), action.semester(), action.dismissed());
  }
}
