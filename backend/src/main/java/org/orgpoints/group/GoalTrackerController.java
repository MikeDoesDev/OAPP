package org.orgpoints.group;

import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.orgpoints.members.MemberAccess;

/**
 * The goal tracker (T32): a member's goals over the semester, day by day. Yours, or a teammate's when you are in the
 * same group that semester; GoalTracker checks that for every read.
 */
@RestController
public class GoalTrackerController {
  private final MemberAccess access;
  private final GoalTracker tracker;
  private final TransactionTemplate read;

  public GoalTrackerController(MemberAccess access, GoalTracker tracker, PlatformTransactionManager transactions) {
    this.access = access;
    this.tracker = tracker;
    // Goals, logs and targets from one snapshot, so a log saved mid-read can't land in one and not the others.
    read = new TransactionTemplate(transactions);
    read.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    read.setReadOnly(true);
  }

  /** {@code member}: whose tracker; yourself when left out. */
  @GetMapping("/api/group/{semester}/tracker")
  Map<String, Object> tracker(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester, @RequestParam(required = false) UUID member) {
    UUID viewer = access.require(user).id();
    return read.execute(tx -> tracker.tracker(viewer, semester, member == null ? viewer : member));
  }
}
