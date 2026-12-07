package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;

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

  @Test void financeIsTheTreasurersSwitchAndNotImplicit() {
    var db = database.db();
    assertTrue(Positions.permissions(db, treasurer).contains("finance"));
    assertFalse(Positions.permissions(db, president).contains("finance"), "President only if an Admin turns it on");
    var noPosition = database.member("Old Officer", "officer");
    assertFalse(Positions.permissions(db, noPosition).contains("finance"), "officers without a position don't see payment details");
    assertTrue(Positions.PERMISSIONS.contains("finance"));
    assertTrue(Positions.DESCRIBE.containsKey("finance"));
  }
}
