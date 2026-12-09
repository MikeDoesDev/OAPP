package org.orgpoints.group;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.orgpoints.members.MemberAccess;

/**
 * The Group tab's endpoints. Every one requires an active roster member (access.require) and then GoalService
 * checks that the member is in the group the goal belongs to. No role unlocks another group's goals.
 */
@RestController
@RequestMapping("/api/group")
public class GoalController {
  private final MemberAccess access;
  private final GoalService goals;
  private final PlacementService placements;
  private final TransactionTemplate homeRead;

  public GoalController(MemberAccess access, GoalService goals, PlacementService placements,
      PlatformTransactionManager transactions) {
    this.access = access;
    this.goals = goals;
    this.placements = placements;
    homeRead = new TransactionTemplate(transactions);
    homeRead.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    homeRead.setReadOnly(true);
  }

  private static final Map<String, String> SAVED = Map.of("status", "SAVED");

  private UUID member(OidcUser user) {
    return access.require(user).id();
  }

  @GetMapping("/{semester}")
  Map<String, Object> home(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    // First sign-in can update the roster. Start the group snapshot after that transaction.
    UUID id = member(user);
    return homeRead.execute(tx -> {
      var home = goals.home(id, semester);
      home.put("placement", placements.status(id, semester));
      return home;
    });
  }

  @GetMapping("/{semester}/archived")
  Object archived(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return goals.archived(member(user), semester);
  }

  /** A teammate's week (T31): same group only; anyone else is 404, whatever their role. */
  @GetMapping("/{semester}/members/{memberId}/week")
  Object week(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester, @PathVariable UUID memberId) {
    return goals.week(member(user), semester, memberId);
  }

  @PostMapping("/{semester}/goals")
  @ResponseStatus(HttpStatus.CREATED)
  Object create(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester, @Valid @RequestBody GoalService.NewGoal input) {
    return Map.of("id", goals.create(member(user), semester, input));
  }

  @PostMapping("/goals/{id}")
  Object edit(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody GoalService.Edit input) {
    goals.edit(member(user), id, input);
    return SAVED;
  }

  @PostMapping("/goals/{id}/log")
  Object log(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody GoalService.Log input) {
    return goals.log(member(user), id, input);
  }

  public record Flag(@NotNull Boolean on) {}

  @PostMapping("/goals/{id}/complete")
  Object complete(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody Flag input) {
    goals.setCompleted(member(user), id, input.on());
    return SAVED;
  }

  @PostMapping("/goals/{id}/archive")
  Object archive(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody Flag input) {
    goals.setArchived(member(user), id, input.on());
    return SAVED;
  }

  @PostMapping("/goals/{id}/comments")
  Object comment(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody GoalService.Comment input) {
    goals.comment(member(user), id, input);
    return SAVED;
  }

  @PostMapping("/updates/{id}/cheer")
  Object cheer(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody Flag input) {
    goals.cheer(member(user), id, input.on());
    return SAVED;
  }
}
