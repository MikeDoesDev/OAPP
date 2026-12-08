package org.orgpoints.group;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.orgpoints.members.MemberAccess;

@RestController
public class PlacementController {
  private final MemberAccess access;
  private final PlacementService placements;

  public PlacementController(MemberAccess access, PlacementService placements) {
    this.access = access;
    this.placements = placements;
  }

  public record Withdrawal(@NotNull UUID requestId) {}
  public record Approval(UUID groupId) {}
  public record Decline(String note) {}

  @PostMapping("/api/group/{semester}/placement")
  PlacementService.Status request(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return placements.request(access.require(user).id(), semester);
  }

  @PostMapping("/api/group/{semester}/placement/withdraw")
  PlacementService.Status withdraw(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester,
      @Valid @RequestBody Withdrawal input) {
    return placements.withdraw(access.require(user).id(), semester, input.requestId());
  }

  @GetMapping("/api/leadership/{semester}/placements")
  List<PlacementService.Pending> pending(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return placements.pending(access.require(user).id(), semester);
  }

  @PostMapping("/api/leadership/placements/{id}/approve")
  Map<String, String> approve(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id,
      @RequestBody Approval input) {
    return Map.of("status", placements.decide(access.require(user).id(), id, true, input.groupId(), null).state());
  }

  @PostMapping("/api/leadership/placements/{id}/decline")
  Map<String, String> decline(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Decline input) {
    return Map.of("status", placements.decide(access.require(user).id(), id, false, null, input.note()).state());
  }

  @ExceptionHandler(PlacementService.PlacementConflict.class)
  ResponseEntity<?> conflict(PlacementService.PlacementConflict ex) {
    return ResponseEntity.status(ex.status).body(Map.of("code", ex.code, "message", ex.getMessage(), "state", ex.currentState));
  }
}
