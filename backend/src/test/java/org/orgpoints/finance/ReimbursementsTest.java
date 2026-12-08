package org.orgpoints.finance;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.notifications.NotificationService;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.Csv;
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

  private List<String> lines(Csv csv) {
    return new String(csv.bytes(), StandardCharsets.UTF_8).substring(1).lines().toList();
  }

  @Test void theTreasurersSpreadsheetHasNoPayoutHandlesOrWithdrawnRequests() {
    UUID paid = service().submit(alex.id(), new Reimbursements.NewRequest("=Snacks, water", 2350, today(), "VENMO", "alex-member", false));
    service().decide(treasurer, paid, new Reimbursements.Decision(true, null));
    service().markPaid(president, paid, new Reimbursements.Payment("Sent"));
    UUID waiting = service().submit(ben.id(), new Reimbursements.NewRequest("Water", 900, today(), "ZELLE", "(979) 555-0101", false));
    service().withdraw(ben.id(), service().submit(ben.id(), req(100)));
    database.db().update("""
        UPDATE reimbursements SET submitted_at = '2026-11-10T02:00:00Z', decided_at = '2026-11-10T15:00:00Z', paid_at = '2026-11-11T05:30:00Z'
        WHERE id = ?""", paid); // submitted Nov 9, 8 pm Central; paid Nov 10, 11:30 pm Central
    database.db().update("UPDATE reimbursements SET submitted_at = '2026-11-10T16:00:00Z' WHERE id = ?", waiting);

    var csv = service().export(treasurer, null, null);
    assertEquals(List.of(
        "Member,Purpose,Amount (USD),Spent on,Status,Submitted on,Decided on,Decided by,Paid on,Paid by",
        "Alex Member,\"'=Snacks, water\",23.50,2026-11-10,Paid,2026-11-09,2026-11-10,Tess Treasurer,2026-11-10,Pres Officer",
        "Ben Member,Water,9.00,2026-11-10,Waiting,2026-11-10,,,,"), lines(csv), "oldest first; withdrawn requests left out");
    var lines = lines(csv);
    String all = String.join("\n", lines);
    assertFalse(all.contains("alex-member") || all.contains("9795550101"), "payout handles never leave the queue");
    assertEquals("one-army-reimbursements-" + today() + ".csv", csv.download().getHeaders().getContentDisposition().getFilename());
    assertEquals("Downloaded reimbursements as CSV (2 rows).", database.db().queryForObject(
        "SELECT detail FROM audit_log WHERE action = 'DATA_EXPORTED' AND actor_id = ?", String.class, treasurer.id()));
  }

  @Test void theSpreadsheetCanCoverADateRange() {
    UUID early = service().submit(alex.id(), req(1000));
    service().submit(ben.id(), req(2000));
    database.db().update("UPDATE reimbursements SET submitted_at = '2026-09-02T04:00:00Z' WHERE id = ?", early); // Sep 1 Central
    var september = LocalDate.parse("2026-09-01");
    assertEquals(1, service().export(treasurer, september, september.plusDays(29)).rows(), "only the September request");
    assertEquals(1, service().export(treasurer, september.plusDays(1), null).rows(), "from Sep 2 on");
    assertEquals(1, service().export(treasurer, null, september).rows(), "through Sep 1");
    assertEquals("REIMBURSEMENT", code(() -> service().export(treasurer, september, september.minusDays(1))));
    assertTrue(database.db().queryForObject("SELECT detail FROM audit_log WHERE action = 'DATA_EXPORTED' ORDER BY created_at DESC LIMIT 1", String.class)
        .startsWith("Downloaded reimbursements submitted"));
  }

  @Test void onlyFinanceReviewersDownloadIt() throws Exception {
    officerIn("Vic VP", "vice_president");
    var mvc = MockMvcBuilders.standaloneSetup(new ReimbursementController(service(), database.bean(Payouts.class), database.bean(MemberAccess.class)))
        .setControllerAdvice(new ApiErrors())
        .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
    try {
      for (String who : List.of("alex.member@example.com", "vic.vp@example.com")) {
        signIn(who);
        mvc.perform(get("/api/officer/reimbursements.csv")).andExpect(status().isForbidden());
      }
      assertEquals(0, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'DATA_EXPORTED'", Integer.class));
      signIn("tess.treasurer@example.com");
      mvc.perform(get("/api/officer/reimbursements.csv?from=2026-09-01&to=2026-12-31")).andExpect(status().isOk())
          .andExpect(header().string("Content-Type", "text/csv;charset=UTF-8"))
          .andExpect(header().string("Content-Disposition", "attachment; filename=\"one-army-reimbursements-" + today() + ".csv\""))
          .andExpect(header().string("Cache-Control", "no-store"));
      assertEquals(1, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'DATA_EXPORTED'", Integer.class));
    } finally {
      SecurityContextHolder.clearContext();
    }
  }

  private static void signIn(String email) {
    var token = new OidcIdToken("test", Instant.now(), Instant.now().plusSeconds(300),
        Map.of("sub", email, "email", email, "email_verified", true));
    var user = new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")), token);
    SecurityContextHolder.getContext().setAuthentication(
        UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
  }
}
