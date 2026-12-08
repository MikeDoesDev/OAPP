package org.orgpoints.platform;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.officer.Settings;

/**
 * Optional clean-up of old photos, and the storage meter.
 *
 * <p>Photos are kept forever unless officers set "Delete proof and challenge photos after a semester ends" to a
 * number of days. Then, once a day, proof photos on point requests and photos on challenge entries are deleted for
 * semesters that ended more than that many days ago. The requests, entries, points and decisions themselves are
 * never touched. Profile photos and goal photos are never deleted here. Semesters without an end date are skipped.
 */
@Service
public class PhotoRetention {
  private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(PhotoRetention.class);

  private final JdbcTemplate db;
  private final Settings settings;
  private final AuditLog audit;
  private final Clock clock;

  public PhotoRetention(JdbcTemplate db, Settings settings, AuditLog audit, Clock clock) {
    this.db = db;
    this.settings = settings;
    this.audit = audit;
    this.clock = clock;
  }

  /** Runs every night at 3:30 AM Central. Does nothing while the setting is 0 (keep). */
  @Scheduled(cron = "0 30 3 * * *", zone = "America/Chicago")
  public void nightly() {
    try {
      int deleted = sweep();
      if (deleted > 0) log.info("Photo retention removed {} photos", deleted);
    } catch (RuntimeException e) {
      log.error("Photo retention failed; nothing was deleted", e);
    }
  }

  /**
   * A free host that sleeps when idle can miss 3:30 AM entirely, so the same clean-up also runs a few minutes after
   * every start and every 6 hours. It is safe to repeat: photos already deleted aren't counted again.
   */
  @Scheduled(initialDelayString = "PT3M", fixedDelayString = "PT6H")
  public void catchUp() {
    nightly();
  }

  /** Deletes photos past the retention period. Returns how many were deleted. */
  @Transactional
  public int sweep() {
    int days = settings.number(Settings.PHOTO_RETENTION_DAYS);
    if (days <= 0) return 0;
    LocalDate cutoff = LocalDate.now(clock.withZone(ZoneId.of("America/Chicago"))).minusDays(days);
    int proofs = db.update("""
        DELETE FROM point_request_photos p USING point_requests r, semesters s
        WHERE p.request_id = r.id AND s.id = r.semester_id AND s.ends_on IS NOT NULL AND s.ends_on < ?""", cutoff);
    int challengePhotos = db.update("""
        DELETE FROM challenge_log_photos p USING challenge_logs l, leadership_challenges c, semesters s
        WHERE p.log_id = l.id AND c.id = l.challenge_id AND s.id = c.semester_id AND s.ends_on IS NOT NULL AND s.ends_on < ?""", cutoff);
    int total = proofs + challengePhotos;
    if (total > 0) {
      // The audit entry is attributed to the officer who set the policy.
      var actor = db.queryForList("SELECT updated_by FROM settings WHERE key = ? AND updated_by IS NOT NULL", UUID.class, Settings.PHOTO_RETENTION_DAYS);
      if (!actor.isEmpty()) {
        audit.record(actor.getFirst(), "PHOTOS_DELETED_BY_POLICY", null, null,
            "Automatic clean-up deleted " + proofs + " proof photos and " + challengePhotos + " challenge photos from semesters that ended before "
                + cutoff + " (policy: " + days + " days).");
      }
    }
    return total;
  }

  /** Database and photo sizes for the officer storage meter. Sizes are in bytes. */
  public Map<String, Object> storage() {
    long database = number("SELECT pg_database_size(current_database())");
    var photos = new LinkedHashMap<String, Object>();
    long photoBytes = 0;
    String[][] tables = {
        {"Profile photos", "member_photos"}, {"Goal photos", "goal_photos"},
        {"Challenge photos", "challenge_log_photos"}, {"Proof photos", "point_request_photos"}};
    for (String[] table : tables) {
      long bytes = number("SELECT COALESCE(sum(octet_length(image)), 0) FROM " + table[1]);
      long count = number("SELECT count(*) FROM " + table[1]);
      photos.put(table[0], Map.of("bytes", bytes, "count", count));
      photoBytes += bytes;
    }
    long limit = settings.number(Settings.STORAGE_LIMIT_MB) * 1024L * 1024L;
    var result = new LinkedHashMap<String, Object>();
    result.put("databaseBytes", database);
    result.put("photoBytes", photoBytes);
    result.put("limitBytes", limit);
    result.put("percentUsed", limit == 0 ? 0 : Math.round(database * 1000.0 / limit) / 10.0);
    result.put("photos", photos);
    result.put("retentionDays", settings.number(Settings.PHOTO_RETENTION_DAYS));
    return result;
  }

  private long number(String sql) {
    Long value = db.queryForObject(sql, Long.class);
    return value == null ? 0 : value;
  }
}
