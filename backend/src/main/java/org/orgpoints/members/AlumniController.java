package org.orgpoints.members;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;

/** Alumni: work profile, the map, and the officers' graduation tools (docs/decisions.md D6-D7). */
@RestController
@RequestMapping("/api")
public class AlumniController {
  private final MemberAccess access;
  private final Alumni alumni;

  public AlumniController(MemberAccess access, Alumni alumni) { this.access = access; this.alumni = alumni; }

  public record Graduation(@NotNull List<UUID> memberIds) {}

  @GetMapping("/me/work")
  Object work(@AuthenticationPrincipal OidcUser user) { return alumni.work(access.require(user).id()); }

  @PostMapping("/me/work")
  Object saveWork(@AuthenticationPrincipal OidcUser user, @RequestBody Alumni.WorkInput input) {
    alumni.saveWork(access.require(user).id(), input);
    return Map.of("status", "SAVED");
  }

  /** Members and alumni (D6). */
  @GetMapping("/alumni/map")
  Object map(@AuthenticationPrincipal OidcUser user) { access.require(user); return alumni.map(); }

  @GetMapping("/officer/graduates")
  Object graduates(@AuthenticationPrincipal OidcUser user) { access.officer(user); return alumni.graduates(); }

  /** Confirm graduates in bulk at the May handover (D6a). */
  @PostMapping("/officer/graduates")
  Object graduate(@AuthenticationPrincipal OidcUser user, @RequestBody Graduation input) {
    return Map.of("graduated", alumni.graduate(access.can(user, "roster", "managing the roster"), input.memberIds()));
  }

  @PostMapping("/officer/alumni/{id}/return")
  Object returnToRoster(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    alumni.returnToRoster(access.can(user, "roster", "managing the roster"), id);
    return Map.of("status", "RETURNED");
  }
}
