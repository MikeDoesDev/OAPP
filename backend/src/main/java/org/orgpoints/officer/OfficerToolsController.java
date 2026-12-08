package org.orgpoints.officer;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.AuditService;

@RestController
@RequestMapping("/api/officer")
public class OfficerToolsController {
  private final MemberAccess access;
  private final OfficerRoles roles;
  private final AuditService audit;
  private final OfficerDashboard dashboard;
  private final Positions positions;
  public OfficerToolsController(MemberAccess access, OfficerRoles roles, AuditService audit, OfficerDashboard dashboard, Positions positions) {
    this.access = access; this.roles = roles; this.audit = audit; this.dashboard = dashboard; this.positions = positions;
  }
  public record PositionChange(@NotNull @Pattern(regexp="[a-z_]{2,40}") String position, boolean hold) {}

  /** The positions officers can be given, in display order. */
  @GetMapping("/positions")
  Object positions(@AuthenticationPrincipal OidcUser user) {
    access.officer(user); return positions.catalog();
  }
  public record PermissionChange(@NotNull @Pattern(regexp="[a-z_]{2,40}") String permission, boolean on) {}

  /** Each position with its switches (what it can do). Every officer can read it; only an Admin changes it. */
  @GetMapping("/positions/permissions")
  Object permissions(@AuthenticationPrincipal OidcUser user) {
    access.officer(user); return positions.matrix();
  }
  @PostMapping("/positions/{position}/permissions")
  Object setPermission(@AuthenticationPrincipal OidcUser user, @PathVariable String position, @Valid @RequestBody PermissionChange change) {
    return Map.of("changed", positions.setPermission(access.admin(user), position, change.permission(), change.on()));
  }
  /** The Admin position needs an Admin; other positions need the "positions" switch (President by default). */
  @PostMapping("/positions/{memberId}")
  Object setPosition(@AuthenticationPrincipal OidcUser user, @PathVariable UUID memberId, @Valid @RequestBody PositionChange change) {
    var actor = access.officer(user);
    return Map.of("changed", positions.set(actor, memberId, change.position(), change.hold()));
  }
  public record RoleChange(@NotNull @Pattern(regexp="officer|leadership") String role, UUID semesterId, boolean grant) {}

  @GetMapping("/roles")
  Object roles(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.officer(user); return roles.list(semesterId);
  }
  @PostMapping("/roles/{id}")
  Object change(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody RoleChange change) {
    var actor = access.officer(user);
    return Map.of("changed", roles.change(actor.id(), id, change.role(), change.semesterId(), change.grant()));
  }
  @GetMapping("/audit")
  Object audit(@AuthenticationPrincipal OidcUser user, @RequestParam(required=false) UUID semesterId,
      @RequestParam(required=false) UUID memberId, @RequestParam(required=false) UUID officerId,
      @RequestParam(required=false) String action, @RequestParam(required=false) LocalDate from,
      @RequestParam(required=false) LocalDate to, @RequestParam(defaultValue="0") int page,
      @RequestParam(defaultValue="25") int size) {
    access.admin(user); return audit.search(semesterId, memberId, officerId, action, from, to, page, size);
  }
  @GetMapping("/dashboard")
  Object dashboard(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.officer(user); return dashboard.summary(semesterId);
  }
}
