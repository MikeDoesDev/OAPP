package org.orgpoints.members;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.officer.Responsibilities;
import org.orgpoints.platform.ApiException;
import org.orgpoints.points.GladiatorDash;

/**
 * "Your responsibilities" for Head CCA, Class Candidate Advisors and the GD role, and the grant screen for Admins
 * (docs/decisions.md D1). Every read is limited to the viewer's own scope by {@link Responsibilities}.
 */
@RestController
@RequestMapping("/api")
public class WorkspaceController {
  private final MemberAccess access;
  private final Responsibilities responsibilities;
  private final GladiatorDash gladiatorDash;

  public WorkspaceController(MemberAccess access, Responsibilities responsibilities, GladiatorDash gladiatorDash) {
    this.access = access; this.responsibilities = responsibilities; this.gladiatorDash = gladiatorDash;
  }

  public record Grant(@NotNull UUID memberId, @NotNull @Pattern(regexp = "head_cca|cca|gd_marketing|gd_logistics") String role, boolean hold, LocalDate endsOn) {}
  public record Assignment(@NotNull UUID memberId, UUID ccaId) {}

  @GetMapping("/me/workspace")
  Object workspace(@AuthenticationPrincipal OidcUser user, @RequestParam(required = false) UUID semesterId) {
    return responsibilities.workspace(access.require(user), semesterId);
  }

  /** The Head CCA appoints or removes a Class Candidate Advisor. */
  @PostMapping("/workspace/advisors")
  Object advisor(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Grant input) {
    if (!input.role().equals("cca")) throw new ApiException(org.springframework.http.HttpStatus.FORBIDDEN, "RESPONSIBILITY_LIMIT", "Only an Admin can give this role.");
    responsibilities.set(access.require(user), input.memberId(), "cca", input.hold(), input.endsOn());
    return Map.of("status", "SAVED");
  }

  /** The Head CCA puts a member with an advisor (ccaId null takes them off). */
  @PostMapping("/workspace/assignments")
  Object assign(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Assignment input) {
    responsibilities.assign(access.require(user), input.memberId(), input.ccaId());
    return Map.of("status", "SAVED");
  }

  /** Gladiator Dash checklists for every active member: the GD role's screen (names and GD progress only). */
  @GetMapping("/workspace/gd")
  Object gd(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.gdReader(user);
    return responsibilities.gdMembers(semesterId, gladiatorDash);
  }

  /** Officers see who holds what, plus the permission preview. */
  @GetMapping("/officer/responsibilities")
  Object list(@AuthenticationPrincipal OidcUser user) {
    access.officer(user);
    return Map.of("holders", responsibilities.list(), "roles", Responsibilities.describe());
  }

  /** Admins (and the "positions" switch) give or take away any of these roles. */
  @PostMapping("/officer/responsibilities")
  Object grant(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Grant input) {
    responsibilities.set(access.officer(user), input.memberId(), input.role(), input.hold(), input.endsOn());
    return Map.of("status", "SAVED");
  }
}
