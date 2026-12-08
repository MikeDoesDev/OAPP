package org.orgpoints.platform;

import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Health checks, both public and revealing nothing about the organization.
 *
 * <p>{@code /api/health} is for the host's health check (Render, Heroku): it answers once the app has started. It
 * deliberately doesn't touch the database, so a paused free database doesn't make the host restart the app in a
 * loop; members see the database error on the page instead.
 *
 * <p>{@code /api/health/database} is for an outside uptime monitor (docs/deploy-render.md). It runs one trivial query,
 * so regular pings also count as database activity (a free Supabase project pauses after about a week without any),
 * and it answers 503 when the database can't be reached, so the monitor's alert covers the database too. Never point
 * the host's own health check at it.
 */
@RestController
public class HealthController {
  private final JdbcTemplate db;

  public HealthController(JdbcTemplate db) { this.db = db; }

  @GetMapping("/api/health")
  Map<String, String> health() {
    return Map.of("status", "UP");
  }

  @GetMapping("/api/health/database")
  ResponseEntity<Map<String, String>> database() {
    boolean up;
    try {
      Integer one = db.queryForObject("SELECT 1", Integer.class);
      up = one != null && one == 1;
    } catch (RuntimeException e) {
      up = false;
    }
    return ResponseEntity.status(up ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
        .cacheControl(CacheControl.noStore())
        .body(Map.of("status", up ? "UP" : "DOWN", "database", up ? "UP" : "DOWN"));
  }
}
