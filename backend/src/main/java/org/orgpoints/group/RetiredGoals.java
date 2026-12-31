package org.orgpoints.group;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.orgpoints.platform.ApiException;

/**
 * The goal endpoints that weekly goals (T42) retired. Right after a deploy, a phone opens the previous frontend from its
 * saved copy (sw.js, T24) and still calls them, so they answer with what to do instead of a bare 404. They read and
 * change nothing. Remove this class, and what GoalService keeps for it, one release after T42.
 */
@RestController
public class RetiredGoals {
  static ApiException updated() {
    return new ApiException(HttpStatus.GONE, "APP_UPDATED", "One Army Points was updated. Close the app and open it again.");
  }

  @GetMapping({"/api/group/{semester}/tracker", "/api/group/{semester}/archived"})
  Object read() {
    throw updated();
  }

  @PostMapping({"/api/group/goals/{id}/log", "/api/group/goals/{id}/complete", "/api/group/goals/{id}/archive"})
  Object write() {
    throw updated();
  }
}
