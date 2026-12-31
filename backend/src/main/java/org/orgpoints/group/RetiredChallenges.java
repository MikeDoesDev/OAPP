package org.orgpoints.group;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The challenge results endpoint that T43 retired: past challenges show their results themselves. Right after a deploy, a
 * phone opens the previous frontend from its saved copy (sw.js, T24) and still offers it, so it answers with what to do
 * instead of a bare 404, like RetiredGoals. Remove this class, NewChallenge.target and the "completion" case in
 * ChallengeService.log one release after T43.
 */
@RestController
public class RetiredChallenges {
  @GetMapping("/api/leadership/{semester}/results")
  Object results() {
    throw RetiredGoals.updated();
  }
}
