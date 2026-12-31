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

  /** Your own past weeks, and your goals from before weekly goals. */
  @GetMapping("/{semester}/weeks")
  Object history(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return goals.history(member(user), semester);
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

  @PostMapping("/{semester}/goals/copy")
  Object copyLastWeek(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return Map.of("copied", goals.copyLastWeek(member(user), semester));
  }

  @PostMapping("/goals/{id}")
  Object edit(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody GoalService.Edit input) {
    goals.edit(member(user), id, input);
    return SAVED;
  }

  public record Flag(@NotNull Boolean on) {}

  @PostMapping("/goals/{id}/boxes/{box}")
  Object tick(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @PathVariable int box, @Valid @RequestBody Flag input) {
    return goals.tick(member(user), id, box, input.on());
  }

  @PostMapping("/goals/{id}/remove")
  Object remove(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    goals.remove(member(user), id);
    return SAVED;
  }

  @PostMapping("/goals/{id}/hide")
  Object hide(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    goals.hide(member(user), id);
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
