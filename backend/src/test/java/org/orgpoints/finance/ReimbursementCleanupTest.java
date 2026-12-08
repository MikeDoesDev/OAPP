package org.orgpoints.finance;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Settings;

/** Officer decision 16: receipts and payout handles on finished reimbursements are removed after a set number of days. */
class ReimbursementCleanupTest {
  static TestDatabase database;
  MemberAccess.Member officer, alex, tess;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset(); // "now" is 2026-11-10T18:00Z
    officer = database.member("Olivia Officer", "officer");
    tess = database.member("Tess Treasurer", "officer");
    alex = database.member("Alex Member", "member");
    database.bean(Payouts.class).save(alex.id(), "VENMO", "alex-member");
  }

  private ReimbursementCleanup cleanup() { return database.bean(ReimbursementCleanup.class); }
  private void keepFor(int days) { database.bean(Settings.class).set(officer, Settings.REIMBURSEMENT_CLEANUP_DAYS, String.valueOf(days)); }
  private static Timestamp at(String instant) { return instant == null ? null : Timestamp.from(Instant.parse(instant)); }

  /** A request with a receipt, finished (or not) at the given times. */
  private UUID request(String status, String submitted, String decided, String paid) {
    UUID id = UUID.randomUUID();
    database.db().update("""
        INSERT INTO reimbursements (id, member_id, purpose, amount_cents, spent_on, payout_method, payout_handle, status,
          submitted_at, decided_by, decided_at, decision_note, paid_by, paid_at)
        VALUES (?, ?, 'Snacks for tabling', 2350, DATE '2026-01-01', 'VENMO', 'alex-member', ?, ?, ?, ?, ?, ?, ?)""",
        id, alex.id(), status, at(submitted), decided == null ? null : tess.id(), at(decided),
        "DENIED".equals(status) ? "Not an org expense" : null, paid == null ? null : tess.id(), at(paid));
    database.db().update("INSERT INTO reimbursement_receipts (request_id, image) VALUES (?, ?)", id, new byte[512]);
    return id;
  }

  private String handle(UUID id) {
    return database.db().queryForObject("SELECT payout_handle FROM reimbursements WHERE id = ?", String.class, id);
  }

  private boolean hasReceipt(UUID id) {
    return database.db().queryForObject("SELECT count(*) FROM reimbursement_receipts WHERE request_id = ?", Integer.class, id) == 1;
  }

  private void assertCleared(UUID id) {
    assertEquals(ReimbursementCleanup.REMOVED, handle(id));
    assertFalse(hasReceipt(id));
  }

  private void assertKept(UUID id) {
    assertEquals("alex-member", handle(id));
    assertTrue(hasReceipt(id));
  }

  @Test void finishedRequestsPastTheWindowLoseTheirReceiptAndHandle() {
    UUID paidOld = request("PAID", "2026-08-20T12:00:00Z", "2026-08-25T12:00:00Z", "2026-09-01T12:00:00Z");
    UUID paidRecently = request("PAID", "2026-08-01T12:00:00Z", "2026-08-02T12:00:00Z", "2026-11-01T12:00:00Z"); // counts from paid_at
    UUID deniedOld = request("DENIED", "2026-08-20T12:00:00Z", "2026-09-01T12:00:00Z", null);
    UUID deniedRecently = request("DENIED", "2026-08-20T12:00:00Z", "2026-11-05T12:00:00Z", null);
    UUID withdrawnOld = request("WITHDRAWN", "2026-09-01T12:00:00Z", null, null);
    UUID pending = request("PENDING", "2026-01-05T12:00:00Z", null, null);
    UUID approved = request("APPROVED", "2026-01-05T12:00:00Z", "2026-01-06T12:00:00Z", null);

    keepFor(30);
    assertEquals(6, cleanup().sweep(), "3 receipts and 3 handles");

    assertCleared(paidOld);
    assertCleared(deniedOld);
    assertCleared(withdrawnOld);
    assertKept(paidRecently);
    assertKept(deniedRecently);
    assertKept(pending);
    assertKept(approved);
    // The request, amount and decisions stay; the member's saved method is untouched.
    var row = database.db().queryForMap("SELECT status, amount_cents, paid_by, paid_at FROM reimbursements WHERE id = ?", paidOld);
    assertEquals("PAID", row.get("status"));
    assertEquals(2350, row.get("amount_cents"));
    assertEquals(tess.id(), row.get("paid_by"));
    assertNotNull(row.get("paid_at"));
    assertEquals("alex-member", database.bean(Payouts.class).saved(alex.id()).get("handle"));
  }

  @Test void zeroKeepsEverything() {
    UUID old = request("PAID", "2024-01-01T12:00:00Z", "2024-01-02T12:00:00Z", "2024-01-03T12:00:00Z");
    assertEquals(0, cleanup().sweep()); // default
    keepFor(0);
    assertEquals(0, cleanup().sweep());
    assertKept(old);
  }

  @Test void itIsSafeToRepeatAndWritesOneAuditEntryPerRunThatRemovedSomething() {
    request("PAID", "2026-08-20T12:00:00Z", "2026-08-25T12:00:00Z", "2026-09-01T12:00:00Z");
    keepFor(30);
    assertEquals(2, cleanup().sweep());
    assertEquals(0, cleanup().sweep());
    var entries = database.db().queryForList("SELECT actor_id, member_id, detail FROM audit_log WHERE action = 'REIMBURSEMENT_DETAILS_DELETED_BY_POLICY'");
    assertEquals(1, entries.size(), "only the run that removed something");
    var entry = entries.getFirst();
    assertEquals(officer.id(), entry.get("actor_id"), "attributed to the officer who set the policy");
    assertNull(entry.get("member_id"));
    String detail = (String) entry.get("detail");
    assertTrue(detail.contains("1 receipts") && detail.contains("30 days"), detail);
    assertFalse(detail.contains("Alex") || detail.contains("alex-member") || detail.contains("Snacks"), "count only, no member details");
  }

  @Test void screensGetNoHandleAndHowLongInsteadOfTheMarker() {
    UUID old = request("PAID", "2026-08-20T12:00:00Z", "2026-08-25T12:00:00Z", "2026-09-01T12:00:00Z");
    UUID waiting = request("PENDING", "2026-11-09T12:00:00Z", null, null);
    keepFor(60);
    cleanup().sweep();
    var mine = database.bean(Reimbursements.class).mine(alex.id());
    var cleared = mine.stream().filter(r -> old.equals(r.get("id"))).findFirst().orElseThrow();
    assertNull(cleared.get("payout_handle"));
    assertEquals(60, cleared.get("removed_after_days"));
    assertEquals(false, cleared.get("has_receipt"));
    var open = mine.stream().filter(r -> waiting.equals(r.get("id"))).findFirst().orElseThrow();
    assertEquals("alex-member", open.get("payout_handle"));
    assertNull(open.get("removed_after_days"));
    assertTrue(database.bean(Reimbursements.class).queue().stream().allMatch(r -> !ReimbursementCleanup.REMOVED.equals(r.get("payout_handle"))));
  }
}
