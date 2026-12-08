package org.orgpoints.finance;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.platform.Csv;
import org.orgpoints.platform.PhotoProcessor;
import org.orgpoints.points.AttendanceService;

/**
 * Reimbursement requests (docs/finance.md). A member asks to be paid back; a finance reviewer (finance switch:
 * Treasurer by default, every Admin) approves or denies, then marks it paid once the money is sent. Nobody reviews
 * their own. Payout details are copied onto the request. Not tied to a semester: money owed carries over.
 */
@Service
public class Reimbursements {
  static final int MAX_PENDING = 10;
  static final int MAX_CENTS = 500_000;

  private final JdbcTemplate db;
  private final AttendanceService attendance;
  private final Payouts payouts;
  private final AuditLog audit;
  private final PhotoProcessor photos;

  public Reimbursements(JdbcTemplate db, AttendanceService attendance, Payouts payouts, AuditLog audit, PhotoProcessor photos) {
    this.db = db;
    this.attendance = attendance;
    this.payouts = payouts;
    this.audit = audit;
    this.photos = photos;
  }

  public record NewRequest(
      @NotBlank @Size(min = 3, max = 200) String purpose,
      @NotNull Integer amountCents,
      @NotNull LocalDate spentOn,
      @NotBlank @Pattern(regexp = "VENMO|ZELLE") String payoutMethod,
      @NotBlank @Size(max = 254) String payoutHandle,
      Boolean savePayout) {}

  public record Decision(@NotNull Boolean approve, @Size(max = 500) String note) {}
  public record Payment(@Size(max = 200) String note) {}

  private static ApiException bad(String m) { return new ApiException(HttpStatus.BAD_REQUEST, "REIMBURSEMENT", m); }
  private static ApiException conflict(String m) { return new ApiException(HttpStatus.CONFLICT, "REIMBURSEMENT", m); }
  private static String clean(String s) { return s == null || s.isBlank() ? null : s.trim(); }
  static String dollars(int cents) { return String.format("$%d.%02d", cents / 100, cents % 100); }

  @Transactional
  public UUID submit(UUID member, NewRequest r) {
    String purpose = clean(r.purpose());
    if (purpose == null || purpose.length() < 3) throw bad("Say what it was for.");
    int cents = r.amountCents();
    if (cents < 1 || cents > MAX_CENTS) throw bad("Enter an amount between $0.01 and " + dollars(MAX_CENTS) + ".");
    LocalDate today = attendance.today();
    if (r.spentOn().isAfter(today)) throw bad("The date can't be in the future.");
    if (r.spentOn().isBefore(today.minusDays(365))) throw bad("Requests must be within a year of the purchase.");
    String handle = Payouts.normalize(r.payoutMethod(), r.payoutHandle());
    Integer pending = db.queryForObject("SELECT count(*) FROM reimbursements WHERE member_id = ? AND status = 'PENDING'", Integer.class, member);
    if (pending != null && pending >= MAX_PENDING) throw conflict("You have " + MAX_PENDING + " requests waiting. Wait for the Treasurer.");
    if (Boolean.TRUE.equals(r.savePayout())) payouts.save(member, r.payoutMethod(), handle);

    UUID id = UUID.randomUUID();
    db.update("""
        INSERT INTO reimbursements (id, member_id, purpose, amount_cents, spent_on, payout_method, payout_handle)
        VALUES (?, ?, ?, ?, ?, ?, ?)""", id, member, purpose, cents, r.spentOn(), r.payoutMethod(), handle);
    return id;
  }

  public void withdraw(UUID member, UUID id) {
    int n = db.update("UPDATE reimbursements SET status = 'WITHDRAWN' WHERE id = ? AND member_id = ? AND status = 'PENDING'", id, member);
    if (n != 1) throw conflict("Only your own waiting requests can be withdrawn.");
  }

  /** One optional receipt photo (V41), added by the member while the request is waiting. */
  @Transactional
  public void attachReceipt(UUID member, UUID id, byte[] upload) {
    var rows = db.queryForList("SELECT member_id, status FROM reimbursements WHERE id = ? FOR UPDATE", id);
    if (rows.isEmpty() || !member.equals(rows.getFirst().get("member_id"))) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "You can only add a receipt to your own requests.");
    }
    if (!"PENDING".equals(rows.getFirst().get("status"))) throw conflict("This request was already reviewed.");
    Integer has = db.queryForObject("SELECT count(*) FROM reimbursement_receipts WHERE request_id = ?", Integer.class, id);
    if (has != null && has > 0) throw conflict("This request already has a receipt.");
    db.update("INSERT INTO reimbursement_receipts (request_id, image) VALUES (?, ?)", id, photos.normalize(upload));
  }

  /** Receipts are seen by the member who asked and by finance reviewers, never by other members or officers. */
  public byte[] receipt(MemberAccess.Member viewer, UUID id) {
    var rows = db.queryForList("""
        SELECT x.image, r.member_id FROM reimbursement_receipts x JOIN reimbursements r ON r.id = x.request_id
        WHERE x.request_id = ?""", id);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No receipt for this request.");
    boolean allowed = viewer.id().equals(rows.getFirst().get("member_id")) || Positions.permissions(db, viewer).contains("finance");
    if (!allowed) throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Receipts are visible to the Treasurer and the member who asked.");
    return (byte[]) rows.getFirst().get("image");
  }

  private Map<String, Object> lockForReview(MemberAccess.Member reviewer, UUID id) {
    var rows = db.queryForList("SELECT * FROM reimbursements WHERE id = ? FOR UPDATE", id);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Request not found.");
    var r = rows.getFirst();
    if (reviewer.id().equals(r.get("member_id"))) {
      throw new ApiException(HttpStatus.FORBIDDEN, "REIMBURSEMENT_SELF", "Someone else with the finance switch has to review your own request.");
    }
    return r;
  }

  @Transactional
  public void decide(MemberAccess.Member reviewer, UUID id, Decision d) {
    String note = clean(d.note());
    if (!d.approve() && note == null) throw bad("Give the member a short reason for the denial.");
    var r = lockForReview(reviewer, id);
    if (!"PENDING".equals(r.get("status"))) throw conflict("That request was already decided or withdrawn.");
    db.update("UPDATE reimbursements SET status = ?, decided_by = ?, decided_at = now(), decision_note = ? WHERE id = ?",
        d.approve() ? "APPROVED" : "DENIED", reviewer.id(), note, id);
    audit.record(reviewer.id(), d.approve() ? "REIMBURSEMENT_APPROVED" : "REIMBURSEMENT_DENIED", (UUID) r.get("member_id"), null,
        "Reimbursement " + describe(r) + (d.approve() ? " approved." : " denied: " + note));
  }

  @Transactional
  public void markPaid(MemberAccess.Member reviewer, UUID id, Payment p) {
    var r = lockForReview(reviewer, id);
    if (!"APPROVED".equals(r.get("status"))) throw conflict("Approve the request before marking it paid.");
    db.update("UPDATE reimbursements SET status = 'PAID', paid_by = ?, paid_at = now(), paid_note = ? WHERE id = ?",
        reviewer.id(), clean(p.note()), id);
    audit.record(reviewer.id(), "REIMBURSEMENT_PAID", (UUID) r.get("member_id"), null,
        "Reimbursement " + describe(r) + " paid by " + ("VENMO".equals(r.get("payout_method")) ? "Venmo" : "Zelle") + ".");
  }

  private static String describe(Map<String, Object> r) {
    return dollars((Integer) r.get("amount_cents")) + " for " + r.get("purpose");
  }

  /** After ReimbursementCleanup, payout_handle reads null, never the stored marker. */
  private static final String COLUMNS = """
      r.id, r.purpose, r.amount_cents, r.spent_on, r.payout_method, r.status, r.submitted_at,
      NULLIF(r.payout_handle, '%s') AS payout_handle,
      r.decided_at, r.decision_note, d.display_name AS decided_by_name, r.paid_at, r.paid_note, p.display_name AS paid_by_name,
      EXISTS (SELECT 1 FROM reimbursement_receipts x WHERE x.request_id = r.id) AS has_receipt""".formatted(ReimbursementCleanup.REMOVED);

  /** The member's own requests from the last year, newest first (withdrawn ones included). */
  public List<Map<String, Object>> mine(UUID member) {
    return db.queryForList("""
        SELECT %s FROM reimbursements r
        LEFT JOIN member_public_identity d ON d.id = r.decided_by LEFT JOIN member_public_identity p ON p.id = r.paid_by
        WHERE r.member_id = ? AND r.submitted_at > now() - interval '365 days'
        ORDER BY r.submitted_at DESC""".formatted(COLUMNS), member);
  }

  /** Reviewer queue: waiting (oldest first), then approved and not yet paid (oldest first), then finished in the last 90 days. */
  public List<Map<String, Object>> queue() {
    return db.queryForList("""
        SELECT %s, m.display_name AS member_name, r.member_id
        FROM reimbursements r
        JOIN member_public_identity m ON m.id = r.member_id
        LEFT JOIN member_public_identity d ON d.id = r.decided_by LEFT JOIN member_public_identity p ON p.id = r.paid_by
        WHERE r.status IN ('PENDING', 'APPROVED')
           OR (r.status IN ('PAID', 'DENIED') AND COALESCE(r.paid_at, r.decided_at) > now() - interval '90 days')
        ORDER BY CASE r.status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,
                 CASE WHEN r.status IN ('PENDING', 'APPROVED') THEN r.submitted_at END ASC,
                 COALESCE(r.paid_at, r.decided_at) DESC
        LIMIT 300""".formatted(COLUMNS));
  }

  private static final Map<String, String> STATUS = Map.of("PENDING", "Waiting", "APPROVED", "Approved", "PAID", "Paid", "DENIED", "Denied");

  /**
   * The Treasurer's record: every request submitted from {@code from} through {@code to} (Central dates; either may be
   * left out), oldest first, without withdrawn ones. Never payout handles or receipts. Audited.
   */
  @Transactional
  public Csv export(MemberAccess.Member reviewer, LocalDate from, LocalDate to) {
    if (from != null && to != null && from.isAfter(to)) throw bad("The start date must be on or before the end date.");
    var csv = new Csv(Csv.fileName("reimbursements", attendance.today().toString()),
        "Member", "Purpose", "Amount (USD)", "Spent on", "Status", "Submitted on", "Decided on", "Decided by", "Paid on", "Paid by");
    db.queryForList("""
        SELECT m.display_name AS member_name, r.purpose, r.amount_cents, r.spent_on, r.status, r.submitted_at,
               r.decided_at, d.display_name AS decided_by_name, r.paid_at, p.display_name AS paid_by_name
        FROM reimbursements r
        JOIN member_public_identity m ON m.id = r.member_id
        LEFT JOIN member_public_identity d ON d.id = r.decided_by LEFT JOIN member_public_identity p ON p.id = r.paid_by
        WHERE r.status <> 'WITHDRAWN'
          AND (?::date IS NULL OR (r.submitted_at AT TIME ZONE 'America/Chicago')::date >= ?::date)
          AND (?::date IS NULL OR (r.submitted_at AT TIME ZONE 'America/Chicago')::date <= ?::date)
        ORDER BY r.submitted_at, r.id""", from, from, to, to).forEach(r -> csv.row(
        r.get("member_name"), r.get("purpose"), BigDecimal.valueOf((Integer) r.get("amount_cents"), 2),
        r.get("spent_on").toString(), STATUS.get((String) r.get("status")), Csv.centralDate(r.get("submitted_at")),
        Csv.centralDate(r.get("decided_at")), r.get("decided_by_name"), Csv.centralDate(r.get("paid_at")), r.get("paid_by_name")));
    String range = from == null && to == null ? "" : " submitted " + (from == null ? "" : "from " + from + " ") + (to == null ? "" : "through " + to);
    audit.record(reviewer.id(), "DATA_EXPORTED", null, null, "Downloaded reimbursements" + range.stripTrailing() + " as CSV (" + csv.rows() + " rows).");
    return csv;
  }
}
