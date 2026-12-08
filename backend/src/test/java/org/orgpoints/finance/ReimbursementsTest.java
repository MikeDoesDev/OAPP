package org.orgpoints.finance;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.notifications.NotificationService;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiException;
import org.orgpoints.points.AttendanceService;

/** Reimbursement requests: members ask, finance reviewers decide and mark paid. */
class ReimbursementsTest {
  static TestDatabase database;
  MemberAccess.Member treasurer, president, alex, ben;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    officerIn("Ada Admin", "admin"); // switches only apply once an Admin exists
    treasurer = officerIn("Tess Treasurer", "treasurer");
    president = officerIn("Pres Officer", "president");
    alex = database.member("Alex Member", "member");
    ben = database.member("Ben Member", "member");
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private String code(Runnable r) { return assertThrows(ApiException.class, r::run).code; }

  @Test void theTableRefusesBadRows() {
    var db = database.db();
    String insert = "INSERT INTO reimbursements (id, member_id, purpose, amount_cents, spent_on, payout_method, payout_handle) VALUES (?, ?, ?, ?, DATE '2026-12-01', ?, ?)";
    db.update(insert, UUID.randomUUID(), alex.id(), "Tabling snacks", 2350, "VENMO", "alex-member");
    assertThrows(DataIntegrityViolationException.class, () -> db.update(insert, UUID.randomUUID(), alex.id(), "Tabling snacks", 0, "VENMO", "alex-member"), "amount above zero");
    assertThrows(DataIntegrityViolationException.class, () -> db.update(insert, UUID.randomUUID(), alex.id(), "Tabling snacks", 500001, "VENMO", "alex-member"), "amount cap");
    assertThrows(DataIntegrityViolationException.class, () -> db.update(insert, UUID.randomUUID(), alex.id(), "Tabling snacks", 100, "CASHAPP", "alex-member"), "methods");
    assertThrows(DataIntegrityViolationException.class, () -> db.update(insert, UUID.randomUUID(), alex.id(), "x", 100, "VENMO", "alex-member"), "purpose length");
  }

  @Test void financeIsTheTreasurerAndPresidentsSwitchAndNotImplicit() {
    var db = database.db();
    assertTrue(Positions.permissions(db, treasurer).contains("finance"));
    assertTrue(Positions.permissions(db, president).contains("finance"), "Michael, Dec 7: the President reviews too (V41)");
    var vp = officerIn("Vic VP", "vice_president");
    assertFalse(Positions.permissions(db, vp).contains("finance"), "only Treasurer and President");
    var noPosition = database.member("Old Officer", "officer");
    assertFalse(Positions.permissions(db, noPosition).contains("finance"), "officers without a position don't see payment details");
    assertTrue(Positions.PERMISSIONS.contains("finance"));
    assertTrue(Positions.DESCRIBE.containsKey("finance"));
  }
  private Reimbursements service() { return database.bean(Reimbursements.class); }
  private LocalDate today() { return database.bean(AttendanceService.class).today(); }
  private Reimbursements.NewRequest req(int cents) {
    return new Reimbursements.NewRequest("Snacks for tabling", cents, today(), "VENMO", "@alex-member", true);
  }

  @Test void aMemberAsksAndTheirVenmoIsSaved() {
    UUID id = service().submit(alex.id(), req(2350));
    var mine = service().mine(alex.id());
    assertEquals(1, mine.size());
    assertEquals(id, mine.getFirst().get("id"));
    assertEquals("PENDING", mine.getFirst().get("status"));
    assertEquals(2350, mine.getFirst().get("amount_cents"));
    assertEquals("alex-member", mine.getFirst().get("payout_handle"));
    assertEquals("alex-member", database.bean(Payouts.class).saved(alex.id()).get("handle"));
  }

  @Test void notSavingLeavesTheSavedMethodAlone() {
    database.bean(Payouts.class).save(alex.id(), "ZELLE", "9795550100");
    service().submit(alex.id(), new Reimbursements.NewRequest("Gas for the Blitz run", 1800, today(), "VENMO", "alex-member", false));
    assertEquals("ZELLE", database.bean(Payouts.class).saved(alex.id()).get("method"));
  }

  @Test void datesAndAmountsAreChecked() {
    assertEquals("REIMBURSEMENT", code(() -> service().submit(alex.id(), new Reimbursements.NewRequest("Snacks", 100, today().plusDays(1), "VENMO", "alex-member", false))));
    assertEquals("REIMBURSEMENT", code(() -> service().submit(alex.id(), new Reimbursements.NewRequest("Snacks", 100, today().minusDays(366), "VENMO", "alex-member", false))));
    assertEquals("REIMBURSEMENT", code(() -> service().submit(alex.id(), req(0))));
    assertEquals("REIMBURSEMENT", code(() -> service().submit(alex.id(), req(500001))));
  }

  @Test void tenWaitingAtMost() {
    for (int i = 0; i < Reimbursements.MAX_PENDING; i++) service().submit(alex.id(), req(100 + i));
    assertEquals("REIMBURSEMENT", code(() -> service().submit(alex.id(), req(999))));
  }

  @Test void withdrawOnlyYourOwnWaitingRequest() {
    UUID id = service().submit(alex.id(), req(2350));
    assertEquals("REIMBURSEMENT", code(() -> service().withdraw(ben.id(), id)));
    service().withdraw(alex.id(), id);
    assertEquals("WITHDRAWN", service().mine(alex.id()).getFirst().get("status"));
    assertEquals("REIMBURSEMENT", code(() -> service().withdraw(alex.id(), id)));
  }

  @Test void approveThenPay() {
    UUID id = service().submit(alex.id(), req(2350));
    service().decide(treasurer, id, new Reimbursements.Decision(true, null));
    assertEquals("APPROVED", service().mine(alex.id()).getFirst().get("status"));
    service().markPaid(treasurer, id, new Reimbursements.Payment("Venmo sent 12/8"));
    var row = service().mine(alex.id()).getFirst();
    assertEquals("PAID", row.get("status"));
    assertEquals("Venmo sent 12/8", row.get("paid_note"));
    assertEquals("Tess Treasurer", row.get("paid_by_name"));
    // Audited with the amount
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'REIMBURSEMENT_PAID' AND detail LIKE '%$23.50%'", Integer.class));
  }

  @Test void denyNeedsAReasonAndCantBePaid() {
    UUID id = service().submit(alex.id(), req(2350));
    assertEquals("REIMBURSEMENT", code(() -> service().decide(treasurer, id, new Reimbursements.Decision(false, " "))));
    service().decide(treasurer, id, new Reimbursements.Decision(false, "Not an org purchase."));
    assertEquals("REIMBURSEMENT", code(() -> service().markPaid(treasurer, id, new Reimbursements.Payment(null))));
  }

  @Test void payingNeedsApprovalFirst() {
    UUID id = service().submit(alex.id(), req(2350));
    assertEquals("REIMBURSEMENT", code(() -> service().markPaid(treasurer, id, new Reimbursements.Payment(null))));
  }

  @Test void nobodyDecidesTheirOwn() {
    UUID id = service().submit(treasurer.id(), new Reimbursements.NewRequest("Stamps", 1200, today(), "ZELLE", "9795550100", false));
    assertEquals("REIMBURSEMENT_SELF", code(() -> service().decide(treasurer, id, new Reimbursements.Decision(true, null))));
  }

  @Test void theQueueShowsOpenFirstWithPayoutDetails() {
    UUID first = service().submit(alex.id(), req(1000));
    UUID second = service().submit(ben.id(), new Reimbursements.NewRequest("Water", 900, today(), "ZELLE", "(979) 555-0101", false));
    service().decide(treasurer, first, new Reimbursements.Decision(true, null));
    var queue = service().queue();
    assertEquals(List.of(second, first), queue.stream().map(r -> r.get("id")).toList(), "waiting first, then approved-unpaid");
    assertEquals("9795550101", queue.getFirst().get("payout_handle"));
    assertEquals("Ben Member", queue.getFirst().get("member_name"));
  }
  @Test void theMemberIsToldWhenItsApprovedAndPaid() {
    UUID id = service().submit(alex.id(), req(2350));
    service().decide(treasurer, id, new Reimbursements.Decision(true, null));
    service().markPaid(treasurer, id, new Reimbursements.Payment(null));
    UUID semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    var titles = database.bean(NotificationService.class).feed(alex.id(), semester).items().stream().map(NotificationService.Item::title).toList();
    assertTrue(titles.contains("Reimbursement approved"));
    assertTrue(titles.contains("Reimbursement paid"));
  }

  private static byte[] png() {
    try {
      var image = new java.awt.image.BufferedImage(40, 30, java.awt.image.BufferedImage.TYPE_INT_RGB);
      var out = new java.io.ByteArrayOutputStream();
      javax.imageio.ImageIO.write(image, "png", out);
      return out.toByteArray();
    } catch (java.io.IOException e) {
      throw new IllegalStateException(e);
    }
  }

  @Test void aReceiptIsOptionalAndSeenOnlyByTheMemberAndFinance() {
    UUID id = service().submit(alex.id(), req(2350));
    assertEquals(Boolean.FALSE, service().mine(alex.id()).getFirst().get("has_receipt"));
    assertEquals("FORBIDDEN", code(() -> service().attachReceipt(ben.id(), id, png())), "only the owner adds one");
    service().attachReceipt(alex.id(), id, png());
    assertEquals(Boolean.TRUE, service().mine(alex.id()).getFirst().get("has_receipt"));
    assertEquals(Boolean.TRUE, service().queue().getFirst().get("has_receipt"));
    assertEquals("REIMBURSEMENT", code(() -> service().attachReceipt(alex.id(), id, png())), "one per request");

    assertTrue(service().receipt(alex, id).length > 0);
    assertTrue(service().receipt(treasurer, id).length > 0);
    assertTrue(service().receipt(president, id).length > 0);
    assertEquals("FORBIDDEN", code(() -> service().receipt(ben, id)));
    var vp = officerIn("Vic VP", "vice_president");
    assertEquals("FORBIDDEN", code(() -> service().receipt(vp, id)), "officers without finance don't see receipts");
  }

  @Test void receiptsAreAddedOnlyWhileWaiting() {
    UUID id = service().submit(alex.id(), req(2350));
    service().decide(treasurer, id, new Reimbursements.Decision(true, null));
    assertEquals("REIMBURSEMENT", code(() -> service().attachReceipt(alex.id(), id, png())));
    assertEquals("NOT_FOUND", code(() -> service().receipt(alex, id)));
  }
}
