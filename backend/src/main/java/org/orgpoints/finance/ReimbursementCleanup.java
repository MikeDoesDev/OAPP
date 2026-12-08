package org.orgpoints.finance;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.AuditLog;

/**
 * Optional clean-up of receipts and payout details on finished reimbursements (officer decision 16).
 *
 * <p>Kept forever unless officers set "Delete receipts and payout details this many days after a reimbursement is
 * finished". Then, once a day, every PAID, DENIED or WITHDRAWN request that finished more than that many days ago
 * loses its receipt photo, and its copied Venmo/Zelle handle is replaced by {@link #REMOVED}. The request, amount,
 * dates and decisions stay. Waiting and approved requests, and the member's saved payout method, are never touched.
 *
 * <p>Finished means paid_at for PAID and decided_at for DENIED. A withdrawal has no time of its own, so WITHDRAWN
 * requests count from submitted_at (they can only be withdrawn while waiting).
 */
@Service
public class ReimbursementCleanup {
  /** Stored in place of a removed handle. Fits the column's length check and can't be a real Venmo or Zelle handle. */
  static final String REMOVED = "(removed)";

  private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(ReimbursementCleanup.class);
  private static final String FINISHED_BEFORE = """
      r.status IN ('PAID', 'DENIED', 'WITHDRAWN') AND COALESCE(r.paid_at, r.decided_at, r.submitted_at) < ?""";

  private final JdbcTemplate db;
  private final Settings settings;
  private final AuditLog audit;
  private final Clock clock;

  public ReimbursementCleanup(JdbcTemplate db, Settings settings, AuditLog audit, Clock clock) {
    this.db = db;
    this.settings = settings;
    this.audit = audit;
    this.clock = clock;
  }

  /** Runs every night at 3:30 AM Central. Does nothing while the setting is 0 (keep). */
  @Scheduled(cron = "0 30 3 * * *", zone = "America/Chicago")
  public void nightly() {
    try {
      int removed = sweep();
      if (removed > 0) log.info("Reimbursement clean-up removed {} receipts and payout handles", removed);
    } catch (RuntimeException e) {
      log.error("Reimbursement clean-up failed; nothing was deleted", e);
    }
  }

  /**
   * A free host that sleeps when idle can miss 3:30 AM entirely, so the same clean-up also runs a few minutes after
   * every start and every 6 hours. It is safe to repeat: details already removed aren't counted again.
   */
  @Scheduled(initialDelayString = "PT3M", fixedDelayString = "PT6H")
  public void catchUp() {
    nightly();
  }

  /** Removes details from requests finished longer ago than the setting. Returns how many receipts and handles were removed. */
  @Transactional
  public int sweep() {
    int days = settings.number(Settings.REIMBURSEMENT_CLEANUP_DAYS);
    if (days <= 0) return 0;
    Timestamp cutoff = Timestamp.from(clock.instant().minus(Duration.ofDays(days)));
    int receipts = db.update("DELETE FROM reimbursement_receipts x USING reimbursements r WHERE x.request_id = r.id AND "
        + FINISHED_BEFORE, cutoff);
    int handles = db.update("UPDATE reimbursements r SET payout_handle = ? WHERE r.payout_handle <> ? AND "
        + FINISHED_BEFORE, REMOVED, REMOVED, cutoff);
    if (receipts + handles > 0) {
      // The audit entry is attributed to the officer who set the policy, as with photo retention.
      var actor = db.queryForList("SELECT updated_by FROM settings WHERE key = ? AND updated_by IS NOT NULL", UUID.class,
          Settings.REIMBURSEMENT_CLEANUP_DAYS);
      if (!actor.isEmpty()) {
        audit.record(actor.getFirst(), "REIMBURSEMENT_DETAILS_DELETED_BY_POLICY", null, null,
            "Automatic clean-up removed " + receipts + " receipts and the payout details of " + handles
                + " reimbursements finished more than " + days + " days ago.");
      }
    }
    return receipts + handles;
  }
}
