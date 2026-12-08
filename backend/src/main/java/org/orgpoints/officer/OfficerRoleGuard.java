package org.orgpoints.officer;

import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.orgpoints.platform.ApiException;

/** One lock order for role, appointment and roster-access writers: advisory lock, then member rows. */
public final class OfficerRoleGuard {
  private OfficerRoleGuard() {}
  public static void lock(JdbcTemplate db) {
    db.queryForList("SELECT pg_advisory_xact_lock(728194031)");
  }
  public static void require(JdbcTemplate db, UUID actor) {
    lock(db);
    if (db.queryForObject("SELECT count(*) FROM members WHERE id=? AND active AND role='officer'",
        Integer.class, actor) != 1) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Officer access is required.");
    }
  }
}
