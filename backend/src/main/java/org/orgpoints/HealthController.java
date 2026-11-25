package org.orgpoints;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * For the host's health check (Render, Heroku): answers once the app has started, without signing in.
 * It deliberately doesn't touch the database, so a paused free database doesn't make the host restart the app in a
 * loop; members see the database error on the page instead. It reveals nothing about the organization.
 */
@RestController
public class HealthController {
  @GetMapping("/api/health")
  Map<String, String> health() {
    return Map.of("status", "UP");
  }
}
