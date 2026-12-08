# Finance: Reimbursement Requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Any member can ask to be paid back for something they bought for the organization. They say what it was for, the total and whether to pay them by Venmo or Zelle, and they follow it on a card. The Treasurer approves or denies each request and marks it paid once the money is sent.

**Architecture:** This copies the Gladiator Dash requests pattern (V39 `gd_requests`, `GdRequests`, `GdRequestController`, `GdRequestQueue`). V40 adds:

- `reimbursements`, which keeps a copy of the payout details taken when the member sends the request;
- `member_payout`, the member's saved Venmo or Zelle;
- a new `finance` position switch, on for Treasurer.

Requests are not tied to a semester, because money owed carries across semesters. Members use **More → Reimbursements**. A small card shows on the home page while a request is open. Reviewers use a **Reimbursements** tab in Officer Portal → Requests.

**Tech Stack:** Spring Boot 4 (Java 21, JdbcTemplate, Flyway), embedded Postgres tests (`TestDatabase`), React 19 + Vite, Playwright with the mocked API (`e2e/support/demo.ts`).

**Source:** Michael's Wispr Flow notes *OAPP Finance and Lship portal planning* (Dec 6) and *Finance requests* (Dec 7). The spec is in the section below. Leadership portal changes are a separate plan.

---

## Spec (from the notes)

| # | Decision | Where it came from |
|---|---|---|
| F1 | The Treasurer oversees reimbursements. Every member can send one. | Dec 6 note |
| F2 | Fields: what it's for, the total amount, and the payout method: Venmo (handle) or Zelle (phone or email). The member's name and the date come in on their own. | Dec 6 note, Dec 7 "your name would automatically be in there, and then date" |
| F3 | Venmo and Zelle details are saved to the member's account and filled in next time. | Dec 7 note |
| F4 | Members reach it from the **More** tab. Once they send a request, it shows on their **home page**, where they can follow their own requests. | Dec 6 note ("a tab in either the More section or on the homepage… come up on their homepage once they submit") |
| F5 | Each request is its own card that's easy to read at a glance, with small numbers and a status tag in the top-right corner (Waiting, Approved, Paid, Denied). | Dec 7 note on cards and tags |
| F6 | Go ahead before the Treasurer confirms how payouts work. Anything that depends on that stays easy to change. | Dec 7 note |

**Defaults chosen here (each can be changed later; see Open questions):**

- Statuses: Waiting → Approved → Paid, or Denied. A member can withdraw a request while it's waiting.
- A denial needs a reason. Marking a request paid can carry an optional note, such as "Venmo sent 12/8".
- The finance switch is on for Treasurer only. Admins hold every switch, so they have it too. It isn't one of the implicit switches (see Task 2), because it shows members' payment details.
- Nobody can approve, deny or pay their own request.
- Amounts are between $0.01 and $5,000.00, stored as whole cents.
- The purchase date can't be in the future or more than a year back.
- A member can have at most 10 requests waiting.
- Only the member and finance reviewers see payment details. Profiles and the directory never show them.
- No receipt upload in this plan (see Open questions).

## Answers (Michael, December 7, 2026)

Receipts are optional (built in V41). Only the President joins the Treasurer (V41). The $5,000 cap stays. No other payment methods. Approved and Paid stay separate steps.

## Open questions for Michael and the Treasurer (answered above)

These don't block the build. Each has a default above.

1. **Receipts:** should a request need a photo of the receipt? Proof photos already exist (`PhotoProcessor`, point-request photos), so this could be a follow-up task. PDFs would need new code.
2. **Who besides the Treasurer** should get the finance switch: President? A second finance person? An Admin can turn it on in Settings with no code change.
3. **Upper limit:** is $5,000 a sensible maximum?
4. **Cash App / PayPal / check:** are Venmo and Zelle the only ways to pay? A new method is a one-line change to the CHECK constraint plus a radio button.
5. ~~**Paid step:** separate steps or one tap?~~ **Answered (Michael, Dec 7):** separate steps. Submitted → Approved → Paid, or Submitted → Denied.

---

## Ground rules (read before starting)

- Work on branch `claude/zealous-goldberg-4pqidv`. Never merge to `main` without Michael's OK.
- **Back up the database before the app first runs V40.** On Windows that's `scripts\backup.ps1` then `scripts\restore-check.ps1`, and the header must say `orgpoints`. Take a Supabase backup before deploying.
- Flyway has no V14. Never add one. This plan adds **V40** only.
- Never run `PhotoProcessorTest` or `LeadershipChallengeTest`.
- Every commit message ends with the session's attribution lines.
- The server enforces privacy. The frontend only hides what won't work.
- Phone rules: 44 px tap targets, WCAG AA, no state shown by colour alone, reduced motion respected.

**Commands** (Linux/cloud; for Windows, use the paths from the Phase 3 plan):

```bash
# one backend test class
cd backend && mvn -q test -Dtest=ReimbursementsTest
# full backend run
cd backend && mvn -q test "-Dtest=!PhotoProcessorTest,!LeadershipChallengeTest"
# frontend type check, unit tests and one browser spec
cd frontend && npx tsc -b && npm test
cd frontend && npx playwright test e2e/reimbursements.spec.ts --workers=2 --trace off --reporter=line
```

## File map

**Backend (`backend/src/main/java/org/orgpoints/`)**

| File | Change |
|---|---|
| `resources/db/migration/V40__reimbursements.sql` | Create: `member_payout`, `reimbursements`, the `finance` switch, Treasurer gets it |
| `Positions.java` | Modify: add `finance` to `PERMISSIONS` and `DESCRIBE`; leave it out of `IMPLICIT` |
| `MemberAccess.java` | Modify: `finance(user)` |
| `Payouts.java` | Create: validate and normalize Venmo/Zelle; read and save a member's payout |
| `Reimbursements.java` | Create: submit, withdraw, mine, queue, decide, markPaid |
| `ReimbursementController.java` | Create: `/api/me/payout`, `/api/me/reimbursements…`, `/api/finance/reimbursements…` |
| `NotificationService.java` | Modify: decisions and payments go into the member's feed |

**Backend tests (`backend/src/test/java/org/orgpoints/`):** create `ReimbursementsTest.java` and `PayoutsTest.java`; update `PositionPermissionsTest.java` if it lists the switches.

**Frontend (`frontend/src/`)**

| File | Change |
|---|---|
| `features/finance/api.ts` | Create: types, paths, calls, `parseDollars`, `formatCents`, `STATUS` |
| `features/finance/PayoutFields.tsx` | Create: Venmo/Zelle radio and handle input |
| `features/finance/ReimbursementSheet.tsx` | Create: the request form |
| `features/finance/ReimbursementCard.tsx` | Create: one request as a card with a status tag; the list |
| `features/finance/ReimbursementsPage.tsx` | Create: More → Reimbursements |
| `features/finance/HomeReimbursements.tsx` | Create: home card, only while a request is open or recently finished |
| `features/finance/ReimbursementQueue.tsx` | Create: the reviewer queue |
| `features/finance/finance.css` | Create: card and amount styles |
| `app/session.tsx` | Modify: `finance` in `PERMISSIONS`; `canFinance` |
| `app/App.tsx` | Modify: route `/more/reimbursements` |
| `features/me/MorePage.tsx` | Modify: Reimbursements link |
| `features/progress/ProgressPage.tsx` | Modify: `<HomeReimbursements />` |
| `features/officer/requests.ts` | Modify: `reimbursements` area, queue and counts |
| `features/officer/RequestsScreen.tsx` | Modify: show `ReimbursementQueue` |
| `features/officer/PositionPermissions.tsx` | Modify: label for `finance` |

**Browser tests (`frontend/e2e/`):** create `reimbursements.spec.ts`; update `support/demo.ts`.

**Docs:** create `docs/finance.md`; add a line to `IMPLEMENTATION.md`; update the switch table in `docs/positions.md`.

---

### Task 1: V40 migration

**Files:** Create `backend/src/main/resources/db/migration/V40__reimbursements.sql`

- [ ] **Step 1: Write the migration**

```sql
-- V40: Reimbursement requests (docs/superpowers/plans/2026-12-07-finance-reimbursements.md).
-- Members ask to be paid back; finance reviewers (the Treasurer by default) approve, deny and mark paid.
-- Payout details are copied onto each request so a later change to the saved method doesn't change what was asked.
-- Additive only. Back up first.

-- The member's saved payout method (F3). Private: only the member and finance reviewers read it.
CREATE TABLE member_payout (
  member_id  UUID PRIMARY KEY REFERENCES members(id),
  method     TEXT NOT NULL CHECK (method IN ('VENMO', 'ZELLE')),
  handle     TEXT NOT NULL CHECK (length(handle) BETWEEN 3 AND 254),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reimbursements (
  id             UUID PRIMARY KEY,
  member_id      UUID NOT NULL REFERENCES members(id),
  purpose        TEXT NOT NULL CHECK (length(purpose) BETWEEN 3 AND 200),
  amount_cents   INTEGER NOT NULL CHECK (amount_cents BETWEEN 1 AND 500000),
  spent_on       DATE NOT NULL,
  payout_method  TEXT NOT NULL CHECK (payout_method IN ('VENMO', 'ZELLE')),
  payout_handle  TEXT NOT NULL CHECK (length(payout_handle) BETWEEN 3 AND 254),
  status         TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'PAID', 'DENIED', 'WITHDRAWN')),
  submitted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by     UUID REFERENCES members(id),
  decided_at     TIMESTAMPTZ,
  decision_note  TEXT CHECK (length(decision_note) <= 500),
  paid_by        UUID REFERENCES members(id),
  paid_at        TIMESTAMPTZ,
  paid_note      TEXT CHECK (length(paid_note) <= 200),
  CONSTRAINT reimbursements_decided CHECK ((status IN ('APPROVED', 'PAID', 'DENIED')) = (decided_at IS NOT NULL)),
  CONSTRAINT reimbursements_paid CHECK ((status = 'PAID') = (paid_at IS NOT NULL)),
  CONSTRAINT reimbursements_denied_reason CHECK (status <> 'DENIED' OR decision_note IS NOT NULL),
  CONSTRAINT reimbursements_not_self CHECK (decided_by IS NULL OR decided_by <> member_id),
  CONSTRAINT reimbursements_not_self_paid CHECK (paid_by IS NULL OR paid_by <> member_id)
);
CREATE INDEX reimbursements_member_idx ON reimbursements (member_id, submitted_at DESC);
CREATE INDEX reimbursements_open_idx ON reimbursements (status) WHERE status IN ('PENDING', 'APPROVED');

-- The finance switch (Positions.PERMISSIONS). Treasurer gets it. Admin holds every switch already.
ALTER TABLE position_permissions DROP CONSTRAINT position_permissions_permission_check;
ALTER TABLE position_permissions ADD CONSTRAINT position_permissions_permission_check CHECK (permission IN (
  'events_all', 'events_brotherhood', 'events_service', 'events_leadership',
  'requests_all', 'requests_brotherhood', 'requests_service', 'requests_leadership',
  'points_correct', 'gd', 'posts', 'challenges', 'roster', 'semesters', 'positions', 'finance'));
INSERT INTO position_permissions (position_key, permission) VALUES ('treasurer', 'finance');
```

Before running it, check that the constraint name is still `position_permissions_permission_check`: `grep -rn permission_check backend/src/main/resources/db/migration`. V24 used that name.

- [ ] **Step 2: Start a test class that only boots the database** (Flyway runs V40)

Create `backend/src/test/java/org/orgpoints/ReimbursementsTest.java` with the setup below and one table test:

```java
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
}
```

- [ ] **Step 3: Run it.** `mvn -q test -Dtest=ReimbursementsTest`. Expected: PASS, and Flyway logs V40.
- [ ] **Step 4: Commit** with the message `Add V40 reimbursements and member_payout tables`.

---

### Task 2: The finance switch

**Files:** Modify `Positions.java`, `MemberAccess.java`, `frontend/src/app/session.tsx`, `frontend/src/features/officer/PositionPermissions.tsx`. Test: `ReimbursementsTest.java`.

- [ ] **Step 1: Write the failing tests** (add to `ReimbursementsTest`)

```java
  @Test void financeIsTheTreasurersSwitchAndNotImplicit() {
    var db = database.db();
    assertTrue(Positions.permissions(db, treasurer).contains("finance"));
    assertFalse(Positions.permissions(db, president).contains("finance"), "President only if an Admin turns it on");
    var noPosition = database.member("Old Officer", "officer");
    assertFalse(Positions.permissions(db, noPosition).contains("finance"), "officers without a position don't see payment details");
    assertTrue(Positions.PERMISSIONS.contains("finance"));
    assertTrue(Positions.DESCRIBE.containsKey("finance"));
  }
```

- [ ] **Step 2: Run.** Expected: FAIL, because `PERMISSIONS` has no `finance` yet.

- [ ] **Step 3: Implement in `Positions.java`**

Add `"finance"` at the end of `PERMISSIONS`:

```java
      "points_correct", "gd", "posts", "challenges", "roster", "semesters", "positions", "finance");
```

Leave `finance` out of `IMPLICIT`, the same way `challenges` is left out:

```java
  static final java.util.Set<String> IMPLICIT = PERMISSIONS.stream()
      .filter(p -> !p.equals("challenges") && !p.equals("finance"))
      .collect(java.util.stream.Collectors.toUnmodifiableSet());
```

Update the Javadoc above `IMPLICIT` to say: "Never challenges or finance: those come only from an Admin or a position whose switch is on." Add `Map.entry("finance", "review reimbursements and mark them paid")` to `DESCRIBE`.

- [ ] **Step 4: Add `MemberAccess.finance`**

```java
 /** Reviewing reimbursements: an officer whose positions include finance (Treasurer by default, every Admin). */
 @Transactional
 public Member finance(OidcUser user) {
  return can(user,"finance","reimbursements");
 }
```

- [ ] **Step 5: Frontend switch list.** In `app/session.tsx`, append `'finance'` to `PERMISSIONS`. Add `canFinance: can('finance'),` to the object `permissionChecks` returns. In `PositionPermissions.tsx`, append `['finance', 'Reimbursements', 'Approve, deny and mark reimbursements paid; sees members\' Venmo and Zelle'],`.

The member mock in `e2e/support/demo.ts` gives officers every permission when `permissions` is missing (`member.permissions ?? PERMISSIONS`). Officer specs therefore get finance automatically. Add `'finance'` to the Admin row in `/api/officer/positions/permissions`, and put `['finance']` on the treasurer row.

- [ ] **Step 6: Run** `ReimbursementsTest` and `PositionPermissionsTest` (the matrix test compares `Positions.PERMISSIONS`, so it should pass unchanged), then run `npx tsc -b`. Expected: PASS.
- [ ] **Step 7: Commit** with the message `Add the finance switch, on for Treasurer`.

---

### Task 3: Payout details (validate, save, read)

**Files:** Create `Payouts.java` and `PayoutsTest.java`.

Rules:

- **Venmo:** a username of 5–30 letters, digits, `-` or `_`. A leading `@` is removed, and the username is stored without it.
- **Zelle:** a US phone number (10 digits, or 11 starting with 1; stored as 10 digits) or an email address (stored in lower case).

- [ ] **Step 1: Failing test**

```java
package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;

class PayoutsTest {
  @Test void venmoDropsTheAtAndChecksTheShape() {
    assertEquals("alex-member", Payouts.normalize("VENMO", " @alex-member "));
    assertThrows(ApiException.class, () -> Payouts.normalize("VENMO", "abc"));          // too short
    assertThrows(ApiException.class, () -> Payouts.normalize("VENMO", "alex member"));  // space
  }

  @Test void zelleTakesAPhoneOrAnEmail() {
    assertEquals("9795550100", Payouts.normalize("ZELLE", "(979) 555-0100"));
    assertEquals("9795550100", Payouts.normalize("ZELLE", "+1 979 555 0100"));
    assertEquals("alex@example.com", Payouts.normalize("ZELLE", "Alex@Example.com"));
    assertThrows(ApiException.class, () -> Payouts.normalize("ZELLE", "555-0100"));
    assertThrows(ApiException.class, () -> Payouts.normalize("ZELLE", "not an email"));
  }

  @Test void onlyVenmoOrZelle() {
    assertThrows(ApiException.class, () -> Payouts.normalize("CASHAPP", "$alex"));
  }
}
```

- [ ] **Step 2: Run.** Expected: FAIL (the class doesn't exist yet).

- [ ] **Step 3: Implement `Payouts.java`**

```java
package org.orgpoints;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * How a member wants to be paid back (F2, F3): Venmo username or Zelle phone/email. Saved per member and copied onto
 * each reimbursement. Private: read only by the member and by finance reviewers (through the queue).
 */
@Service
public class Payouts {
  private static final Pattern VENMO = Pattern.compile("^[A-Za-z0-9_-]{5,30}$");
  private static final Pattern EMAIL = Pattern.compile("^[^@\\s]{1,64}@[^@\\s]+\\.[^@\\s]{2,}$");
  private final JdbcTemplate db;

  public Payouts(JdbcTemplate db) { this.db = db; }

  static ApiException bad(String message) { return new ApiException(HttpStatus.BAD_REQUEST, "PAYOUT", message); }

  /** The stored form of a handle, or a 400 that says what to fix. */
  static String normalize(String method, String raw) {
    String s = raw == null ? "" : raw.trim();
    if ("VENMO".equals(method)) {
      if (s.startsWith("@")) s = s.substring(1);
      if (!VENMO.matcher(s).matches()) throw bad("Enter your Venmo username: 5 to 30 letters, numbers, - or _.");
      return s;
    }
    if ("ZELLE".equals(method)) {
      if (s.contains("@")) {
        if (s.length() > 254 || !EMAIL.matcher(s).matches()) throw bad("Enter the email address your Zelle uses.");
        return s.toLowerCase(Locale.ROOT);
      }
      String digits = s.replaceAll("\\D", "");
      if (digits.length() == 11 && digits.startsWith("1")) digits = digits.substring(1);
      if (digits.length() != 10) throw bad("Enter the phone number your Zelle uses, with area code.");
      return digits;
    }
    throw bad("Choose Venmo or Zelle.");
  }

  /** The member's saved method, or null. */
  public Map<String, Object> saved(UUID member) {
    var rows = db.queryForList("SELECT method, handle FROM member_payout WHERE member_id = ?", member);
    if (rows.isEmpty()) return null;
    var out = new LinkedHashMap<String, Object>();
    out.put("method", rows.getFirst().get("method"));
    out.put("handle", rows.getFirst().get("handle"));
    return out;
  }

  /** Saves (or replaces) the member's method. Returns the stored handle. */
  public String save(UUID member, String method, String raw) {
    String handle = normalize(method, raw);
    db.update("""
        INSERT INTO member_payout (member_id, method, handle) VALUES (?, ?, ?)
        ON CONFLICT (member_id) DO UPDATE SET method = EXCLUDED.method, handle = EXCLUDED.handle, updated_at = now()""",
        member, method, handle);
    return handle;
  }

  public void forget(UUID member) {
    db.update("DELETE FROM member_payout WHERE member_id = ?", member);
  }
}
```

- [ ] **Step 4: Run** `PayoutsTest`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Validate and save Venmo and Zelle payout details`.

---

### Task 4: `Reimbursements` service

**Files:** Create `Reimbursements.java`. Test: `ReimbursementsTest.java`.

- [ ] **Step 1: Failing tests** (add to `ReimbursementsTest`)

```java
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
```

The audit table is `audit_log (id, actor_id, action, member_id, semester_id, detail)`, as `AuditLog.record` writes it.

- [ ] **Step 2: Run.** Expected: FAIL (`Reimbursements` doesn't exist yet).

- [ ] **Step 3: Implement `Reimbursements.java`**

```java
package org.orgpoints;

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

  public Reimbursements(JdbcTemplate db, AttendanceService attendance, Payouts payouts, AuditLog audit) {
    this.db = db;
    this.attendance = attendance;
    this.payouts = payouts;
    this.audit = audit;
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

  private static final String COLUMNS = """
      r.id, r.purpose, r.amount_cents, r.spent_on, r.payout_method, r.payout_handle, r.status, r.submitted_at,
      r.decided_at, r.decision_note, d.display_name AS decided_by_name, r.paid_at, r.paid_note, p.display_name AS paid_by_name""";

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
}
```

`AttendanceService.today()` gives today's date in Central time, the same as in GdRequests.

- [ ] **Step 4: Run** `ReimbursementsTest`. Expected: PASS.
- [ ] **Step 5: Commit** with the message `Reimbursement requests: submit, withdraw, decide, mark paid`.

---

### Task 5: Controller and notifications

**Files:** Create `ReimbursementController.java`. Modify `NotificationService.java`. Test: `ReimbursementsTest.java`.

- [ ] **Step 1: Controller**

```java
package org.orgpoints;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;

/** Reimbursements: members ask (and keep a saved payout method); finance reviewers decide and mark paid. */
@RestController
@RequestMapping("/api")
public class ReimbursementController {
  private final Reimbursements reimbursements;
  private final Payouts payouts;
  private final MemberAccess access;

  public ReimbursementController(Reimbursements reimbursements, Payouts payouts, MemberAccess access) {
    this.reimbursements = reimbursements;
    this.payouts = payouts;
    this.access = access;
  }

  public record PayoutInput(@NotBlank @Pattern(regexp = "VENMO|ZELLE") String method, @NotBlank @Size(max = 254) String handle) {}

  @GetMapping("/me/payout")
  Object payout(@AuthenticationPrincipal OidcUser user) {
    var saved = payouts.saved(access.require(user).id());
    return saved == null ? Map.of() : saved;
  }

  @PutMapping("/me/payout")
  Object savePayout(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody PayoutInput in) {
    return Map.of("method", in.method(), "handle", payouts.save(access.require(user).id(), in.method(), in.handle()));
  }

  @DeleteMapping("/me/payout")
  Object forgetPayout(@AuthenticationPrincipal OidcUser user) {
    payouts.forget(access.require(user).id());
    return Map.of();
  }

  @PostMapping("/me/reimbursements")
  Object submit(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Reimbursements.NewRequest r) {
    return Map.of("id", reimbursements.submit(access.require(user).id(), r));
  }

  @GetMapping("/me/reimbursements")
  Object mine(@AuthenticationPrincipal OidcUser user) {
    return reimbursements.mine(access.require(user).id());
  }

  @PostMapping("/me/reimbursements/{id}/withdraw")
  Object withdraw(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    reimbursements.withdraw(access.require(user).id(), id);
    return Map.of("status", "WITHDRAWN");
  }

  /** Reading the queue shows payment details, so it needs the finance switch, the same as deciding. */
  @GetMapping("/finance/reimbursements")
  Object queue(@AuthenticationPrincipal OidcUser user) {
    access.finance(user);
    return reimbursements.queue();
  }

  @PostMapping("/finance/reimbursements/{id}/decide")
  Object decide(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody Reimbursements.Decision d) {
    reimbursements.decide(access.finance(user), id, d);
    return Map.of("status", d.approve() ? "APPROVED" : "DENIED");
  }

  @PostMapping("/finance/reimbursements/{id}/paid")
  Object paid(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody Reimbursements.Payment p) {
    reimbursements.markPaid(access.finance(user), id, p);
    return Map.of("status", "PAID");
  }
}
```

Alumni: `AlumniGate` uses an allow-list, so alumni can't reach these routes and nothing needs to change.

- [ ] **Step 2: Notifications.** In `NotificationService.feed`, add these branches to the `source` CTE after the absence branch. The members' feed shows decisions and payments, and the existing `REQUEST_DECISION` preference covers them:

```sql
          UNION ALL
          SELECT 'reimbursement:'||id||':'||decided_at, 'REQUEST_DECISION',
            'Reimbursement '||CASE WHEN status = 'DENIED' THEN 'denied' ELSE 'approved' END, '/more/reimbursements', decided_at
          FROM reimbursements WHERE member_id=? AND status IN ('APPROVED','PAID','DENIED') AND decided_at IS NOT NULL
          UNION ALL
          SELECT 'reimbursement-paid:'||id, 'REQUEST_DECISION', 'Reimbursement paid', '/more/reimbursements', paid_at
          FROM reimbursements WHERE member_id=? AND status = 'PAID'
```

Add the two `member` arguments to the parameter list in the right places. They come after the absence pair (`member, semester`) and before the first `Timestamp.from(now)`.

- [ ] **Step 3: Failing then passing test** (add to `ReimbursementsTest`)

```java
  @Test void theMemberIsToldWhenItsApprovedAndPaid() {
    UUID id = service().submit(alex.id(), req(2350));
    service().decide(treasurer, id, new Reimbursements.Decision(true, null));
    service().markPaid(treasurer, id, new Reimbursements.Payment(null));
    UUID semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    var titles = database.bean(NotificationService.class).feed(alex.id(), semester).items().stream().map(NotificationService.Item::title).toList();
    assertTrue(titles.contains("Reimbursement approved"));
    assertTrue(titles.contains("Reimbursement paid"));
  }
```

- [ ] **Step 4: Run** `ReimbursementsTest`, `NotificationCalendarTest` and `CommunicationTest`. Expected: PASS.
- [ ] **Step 5: Run the full backend suite**, leaving out the two classes the ground rules exclude. Expected: PASS.
- [ ] **Step 6: Commit** with the message `Reimbursement endpoints and member notifications`.

---

### Task 6: Frontend API module

**Files:** Create `frontend/src/features/finance/api.ts`. Add a unit test in `frontend/src/features/finance/api.test.ts` (same runner as `lib/format.test.ts`).

- [ ] **Step 1: Failing unit test**

```ts
import {describe, expect, it} from 'vitest';
import {formatCents, parseDollars} from '@/features/finance/api';

describe('money', () => {
  it('parses what people type without float errors', () => {
    expect(parseDollars('23.5')).toBe(2350);
    expect(parseDollars('$1,234.56')).toBe(123456);
    expect(parseDollars('0.29')).toBe(29);
    expect(parseDollars('12')).toBe(1200);
    expect(parseDollars('')).toBeNull();
    expect(parseDollars('1.234')).toBeNull();
    expect(parseDollars('abc')).toBeNull();
  });
  it('formats cents as dollars', () => {
    expect(formatCents(2350)).toBe('$23.50');
    expect(formatCents(123456)).toBe('$1,234.56');
  });
});
```

`npm test` runs `vitest run`.

- [ ] **Step 2: Implement**

```ts
import {api} from '@/lib/api';

export type PayoutMethod = 'VENMO' | 'ZELLE';
export type ReimbursementStatus = 'PENDING' | 'APPROVED' | 'PAID' | 'DENIED' | 'WITHDRAWN';

/** One reimbursement, as the member and finance reviewers see it. spent_on comes from the DB: read it with dateOnly. */
export type Reimbursement = {
  id: string;
  purpose: string;
  amount_cents: number;
  spent_on: string;
  payout_method: PayoutMethod;
  payout_handle: string;
  status: ReimbursementStatus;
  submitted_at: string;
  decided_at: string | null;
  decision_note: string | null;
  decided_by_name: string | null;
  paid_at: string | null;
  paid_note: string | null;
  paid_by_name: string | null;
  /** Reviewer queue only. */
  member_name?: string;
  member_id?: string;
};

export type SavedPayout = {method?: PayoutMethod; handle?: string};

export const financePaths = {
  mine: '/api/me/reimbursements',
  payout: '/api/me/payout',
  queue: '/api/finance/reimbursements',
};

export const submitReimbursement = (body: {purpose: string; amountCents: number; spentOn: string; payoutMethod: PayoutMethod; payoutHandle: string; savePayout: boolean}) =>
  api.post<{id: string}>(financePaths.mine, body);
export const withdrawReimbursement = (id: string) => api.post<unknown>(`/api/me/reimbursements/${id}/withdraw`, {});
export const decideReimbursement = (id: string, approve: boolean, note: string | null) =>
  api.post<unknown>(`/api/finance/reimbursements/${id}/decide`, {approve, note});
export const markReimbursementPaid = (id: string, note: string | null) => api.post<unknown>(`/api/finance/reimbursements/${id}/paid`, {note});

/** "$1,234.56" → 123456. Null when it isn't a money amount with at most two decimals. String math, never floats. */
export function parseDollars(text: string): number | null {
  const s = text.replace(/[$,\s]/g, '');
  const m = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

const USD = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
export const formatCents = (cents: number) => USD.format(cents / 100);

/** The tag in each card's top-right corner (F5). Words, not just colour. */
export const STATUS: Record<ReimbursementStatus, {label: string; tone: 'warning' | 'info' | 'success' | 'danger' | 'neutral'}> = {
  PENDING: {label: 'Waiting', tone: 'warning'},
  APPROVED: {label: 'Approved', tone: 'info'},
  PAID: {label: 'Paid', tone: 'success'},
  DENIED: {label: 'Denied', tone: 'danger'},
  WITHDRAWN: {label: 'Withdrawn', tone: 'neutral'},
};

export const payoutLabel = (method: PayoutMethod, handle: string) =>
  method === 'VENMO' ? `Venmo @${handle}` : `Zelle ${/^\d{10}$/.test(handle) ? `(${handle.slice(0, 3)}) ${handle.slice(3, 6)}-${handle.slice(6)}` : handle}`;
```

`lib/api.ts` has only `get`, `post` and `postForm`. The frontend saves the payout through `savePayout` on submit. `PUT` and `DELETE /api/me/payout` stay on the server for a later "Payment details" screen on the Me tab.

- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Commit** with the message `Finance API module with money parsing`.

---

### Task 7: Member screens (form, cards, More page, home card)

**Files:** Create `PayoutFields.tsx`, `ReimbursementSheet.tsx`, `ReimbursementCard.tsx`, `ReimbursementsPage.tsx`, `HomeReimbursements.tsx` and `finance.css`. Modify `App.tsx`, `MorePage.tsx` and `ProgressPage.tsx`. Test: `e2e/reimbursements.spec.ts` and `e2e/support/demo.ts`.

- [ ] **Step 1: Mock data in `demo.ts`** (add to the `map`)

```ts
    '/api/me/payout': {method: 'VENMO', handle: 'alex-member'},
    '/api/me/reimbursements': [
      {id: 'f1', purpose: 'Snacks for MSC tabling', amount_cents: 2350, spent_on: '2026-12-01', payout_method: 'VENMO', payout_handle: 'alex-member',
        status: 'PENDING', submitted_at: daysAgo(1), decided_at: null, decision_note: null, decided_by_name: null, paid_at: null, paid_note: null, paid_by_name: null},
      {id: 'f2', purpose: 'Gas for Blitz run', amount_cents: 1800, spent_on: '2026-11-20', payout_method: 'VENMO', payout_handle: 'alex-member',
        status: 'PAID', submitted_at: daysAgo(10), decided_at: daysAgo(8), decision_note: null, decided_by_name: 'Tess Treasurer', paid_at: daysAgo(3), paid_note: 'Venmo sent', paid_by_name: 'Tess Treasurer'}],
    '/api/finance/reimbursements': [
      {id: 'f3', purpose: 'Water for Kyle Field cleanup', amount_cents: 4199, spent_on: '2026-11-30', payout_method: 'ZELLE', payout_handle: '9795550101',
        status: 'PENDING', submitted_at: daysAgo(2), decided_at: null, decision_note: null, decided_by_name: null, paid_at: null, paid_note: null, paid_by_name: null,
        member_name: 'Ben Hardy', member_id: 'x0'},
      {id: 'f4', purpose: 'Banner printing', amount_cents: 6500, spent_on: '2026-11-25', payout_method: 'VENMO', payout_handle: 'carlos-r',
        status: 'APPROVED', submitted_at: daysAgo(5), decided_at: daysAgo(4), decision_note: null, decided_by_name: 'Alex Member', paid_at: null, paid_note: null, paid_by_name: null,
        member_name: 'Carlos Reyes', member_id: 'x1'}],
```

- [ ] **Step 2: Write the failing browser test** in `frontend/e2e/reimbursements.spec.ts`

```ts
import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

test('a member sends a reimbursement with their saved Venmo', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role: 'member', onWrite: (path, body) => { writes.push({path, body}); return {id: 'new'}; }});
  await page.goto('/more');
  await page.getByRole('link', {name: /Reimbursements/}).click();
  await expect(page).toHaveURL(/\/more\/reimbursements$/);
  await page.getByRole('button', {name: 'Request a reimbursement'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request a reimbursement'});
  await sheet.getByLabel('What was it for?').fill('Cups for the car wash');
  await sheet.getByLabel('Total').fill('$12.40');
  await expect(sheet.getByLabel('Venmo username')).toHaveValue('alex-member'); // saved (F3)
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect(sheet).toHaveCount(0);
  expect(writes[0]).toEqual({path: '/api/me/reimbursements', body: expect.objectContaining({
    purpose: 'Cups for the car wash', amountCents: 1240, payoutMethod: 'VENMO', payoutHandle: 'alex-member', savePayout: true})});
  await expectNoSidewaysScroll(page);
});

test('Zelle takes a phone number, and a bad amount is caught before sending', async ({page}) => {
  const bodies: unknown[] = [];
  await mockApi(page, {role: 'member', onWrite: (_p, body) => { bodies.push(body); return {id: 'new'}; }});
  await page.goto('/more/reimbursements');
  await page.getByRole('button', {name: 'Request a reimbursement'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request a reimbursement'});
  await sheet.getByLabel('What was it for?').fill('Stamps');
  await sheet.getByLabel('Total').fill('12.345');
  await sheet.getByRole('radio', {name: 'Zelle'}).check();
  await sheet.getByLabel('Zelle phone or email').fill('979 555 0100');
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect(sheet.getByText('Enter an amount like 12.50.')).toBeVisible();
  expect(bodies).toHaveLength(0);
});

test('each request is its own card with a status tag', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/more/reimbursements');
  const waiting = page.getByRole('article', {name: /Snacks for MSC tabling/});
  await expect(waiting.getByText('Waiting')).toBeVisible();
  await expect(waiting.getByText('$23.50')).toBeVisible();
  const paid = page.getByRole('article', {name: /Gas for Blitz run/});
  await expect(paid.getByText('Paid')).toBeVisible();
  await expect(paid.getByText(/Venmo sent/)).toBeVisible();
  expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
});

test('the home page shows open reimbursements', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const card = page.getByRole('region', {name: 'Reimbursements'});
  await expect(card.getByText('Snacks for MSC tabling')).toBeVisible();
  await expect(card.getByText('Waiting')).toBeVisible();
  await card.getByRole('link', {name: /See all/}).click();
  await expect(page).toHaveURL(/\/more\/reimbursements$/);
});

test('no open requests: no home card', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/reimbursements': []}});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: 'Keep showing up, Alex.'})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Reimbursements'})).toHaveCount(0);
});
```

Check what `mockApi` passes to `onWrite` for the path and how it matches GET paths with no query string. Mirror `gd-requests.spec.ts`.

- [ ] **Step 3: Run it.** Expected: FAIL (no link, no route).

- [ ] **Step 4: `PayoutFields.tsx`**

```tsx
import {Field} from '@/components/kit';
import type {PayoutMethod} from '@/features/finance/api';

/** Venmo or Zelle, and where to send it. Controlled; the server normalizes and checks (Payouts.normalize). */
export function PayoutFields({method, handle, onMethod, onHandle}: {
  method: PayoutMethod; handle: string; onMethod: (m: PayoutMethod) => void; onHandle: (h: string) => void;
}) {
  return (
    <>
      <fieldset className="choice-row">
        <legend>Pay me by</legend>
        {(['VENMO', 'ZELLE'] as const).map((m) => (
          <label key={m} className="choice">
            <input type="radio" name="payoutMethod" value={m} checked={method === m} onChange={() => onMethod(m)} />
            {m === 'VENMO' ? 'Venmo' : 'Zelle'}
          </label>
        ))}
      </fieldset>
      {method === 'VENMO' ? (
        <Field label="Venmo username" hint="Without the @ is fine.">
          <input value={handle} onChange={(e) => onHandle(e.target.value)} required maxLength={31} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </Field>
      ) : (
        <Field label="Zelle phone or email" hint="The one your bank uses for Zelle.">
          <input value={handle} onChange={(e) => onHandle(e.target.value)} required maxLength={254} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </Field>
      )}
    </>
  );
}
```

Look for existing radio-group classes before adding new ones (`grep -n "choice\|radio" frontend/src/styles/kit.css`). Reuse what's there.

- [ ] **Step 5: `ReimbursementSheet.tsx`**

```tsx
import {useEffect, useState, type FormEvent} from 'react';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {PayoutFields} from '@/features/finance/PayoutFields';
import {financePaths, parseDollars, submitReimbursement, type PayoutMethod, type SavedPayout} from '@/features/finance/api';
import {todayCentral} from '@/lib/format';
import {useLiveQuery} from '@/lib/useLiveQuery';

/** The request form (F2). Name and submitted time come from the session; the date defaults to today. */
export function ReimbursementSheet({onClose, onSent}: {onClose: () => void; onSent: () => void}) {
  const toast = useToast();
  const saved = useLiveQuery<SavedPayout>(financePaths.payout);
  const today = todayCentral();
  const [method, setMethod] = useState<PayoutMethod>('VENMO');
  const [handle, setHandle] = useState('');
  const [save, setSave] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [prefilled, setPrefilled] = useState(false);

  // Fill in the saved method once (F3).
  useEffect(() => {
    if (prefilled || !saved.data) return;
    if (saved.data.method && saved.data.handle) {
      setMethod(saved.data.method);
      setHandle(saved.data.handle);
    }
    setPrefilled(true);
  }, [saved.data, prefilled]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const cents = parseDollars(String(f.get('amount') ?? ''));
    if (cents === null || cents < 1) {
      setError('Enter an amount like 12.50.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await submitReimbursement({
        purpose: String(f.get('purpose') ?? '').trim(),
        amountCents: cents,
        spentOn: String(f.get('spentOn') ?? today),
        payoutMethod: method,
        payoutHandle: handle.trim(),
        savePayout: save,
      });
      toast.success('Request sent. The Treasurer will look at it.');
      onSent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title="Request a reimbursement" description="For something you paid for on the organization's behalf.">
      <form className="form-stack" onSubmit={submit} noValidate>
        <Field label="What was it for?">
          <input name="purpose" required minLength={3} maxLength={200} autoComplete="off" />
        </Field>
        <Field label="Total" hint="The amount on the receipt.">
          <input name="amount" required inputMode="decimal" autoComplete="off" placeholder="0.00" />
        </Field>
        <Field label="Date of purchase">
          <input name="spentOn" type="date" required defaultValue={today} max={today} />
        </Field>
        <PayoutFields method={method} handle={handle} onMethod={(m) => { setMethod(m); setHandle(''); }} onHandle={setHandle} />
        <label className="check-row">
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          Save this for next time
        </label>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy}>{busy ? 'Sending…' : 'Send request'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
```

`noValidate` makes the form check the amount itself, so the error is in words ("Enter an amount like 12.50.") instead of the browser's own bubble. Reuse a checkbox-row class if `kit.css` already has one.

- [ ] **Step 6: `ReimbursementCard.tsx`.** A card with the tag in the top-right corner (F5):

```tsx
import {Badge} from '@/components/kit';
import {STATUS, formatCents, payoutLabel, type Reimbursement} from '@/features/finance/api';
import {calendarDay, dateOnly, relativeTime} from '@/lib/format';

/** One request as its own card: what, how much, the tag top-right, and one line about what's next. */
export function ReimbursementCard({r, action}: {r: Reimbursement; action?: React.ReactNode}) {
  const s = STATUS[r.status];
  const titleId = `reimb-${r.id}`;
  return (
    <article className="money-card" aria-labelledby={titleId}>
      <div className="card-top">
        <h3 id={titleId}>{r.purpose}</h3>
        <Badge tone={s.tone}>{s.label}</Badge>
      </div>
      <p className="money-amount">{formatCents(r.amount_cents)}</p>
      <p className="muted small">
        {calendarDay(dateOnly(r.spent_on))} · {payoutLabel(r.payout_method, r.payout_handle)}
        {r.member_name ? ` · ${r.member_name}` : ''}
      </p>
      <p className="small">{nextLine(r)}</p>
      {action}
    </article>
  );
}

function nextLine(r: Reimbursement): string {
  switch (r.status) {
    case 'PENDING': return `Sent ${relativeTime(r.submitted_at)}. Waiting for the Treasurer.`;
    case 'APPROVED': return `Approved by ${r.decided_by_name ?? 'the Treasurer'}. Payment is on its way.`;
    case 'PAID': return `Paid ${relativeTime(r.paid_at!)}${r.paid_note ? `: ${r.paid_note}` : '.'}`;
    case 'DENIED': return `Denied: ${r.decision_note}`;
    default: return 'Withdrawn.';
  }
}
```

Import `type ReactNode` from `react` instead of using `React.ReactNode` if the project's lint rules ask for that.

- [ ] **Step 7: `ReimbursementsPage.tsx`**

```tsx
import {useState} from 'react';
import {Receipt} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {EmptyState, PageHeader, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {ReimbursementCard} from '@/features/finance/ReimbursementCard';
import {ReimbursementSheet} from '@/features/finance/ReimbursementSheet';
import {financePaths, withdrawReimbursement, type Reimbursement} from '@/features/finance/api';
import {useLiveQuery} from '@/lib/useLiveQuery';

/** More → Reimbursements (F4): ask, then follow each request as a card. */
export function ReimbursementsPage() {
  const toast = useToast();
  const {data, error, refresh} = useLiveQuery<Reimbursement[]>(financePaths.mine);
  const [open, setOpen] = useState(false);
  const rows = Array.isArray(data) ? data.filter((r) => r.status !== 'WITHDRAWN') : null;

  async function withdraw(r: Reimbursement) {
    try {
      await withdrawReimbursement(r.id);
      toast.success('Request withdrawn.');
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Reimbursements" back={{to: '/more', label: 'More'}}
        description="Paid for something for the organization? Ask to be paid back by Venmo or Zelle."
        actions={<Button onClick={() => setOpen(true)}>Request a reimbursement</Button>} />
      {error && <ErrorMessage message={error} />}
      {!rows && !error && <SkeletonRows count={2} label="Loading your reimbursements" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Receipt} title="No requests yet">Your requests show here, each with where it stands.</EmptyState>
      )}
      <div className="money-list">
        {rows?.map((r) => (
          <ReimbursementCard key={r.id} r={r} action={r.status === 'PENDING' && (
            <Button variant="ghost" onClick={() => void withdraw(r)}>Withdraw<span className="sr-only"> {r.purpose}</span></Button>
          )} />
        ))}
      </div>
      {open && <ReimbursementSheet onClose={() => setOpen(false)} onSent={() => { setOpen(false); refresh(); }} />}
    </>
  );
}
```

`useToast()` returns `{success, error}`, and `PageHeader` takes `actions`.

- [ ] **Step 8: `HomeReimbursements.tsx`.** The card shows only while something is open, or for 14 days after a request is paid or denied (F4):

```tsx
import {ChevronRight} from 'lucide-react';
import {ReimbursementCard} from '@/features/finance/ReimbursementCard';
import {financePaths, type Reimbursement} from '@/features/finance/api';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

const RECENT_MS = 14 * 86_400_000;

export function HomeReimbursements() {
  const {data} = useLiveQuery<Reimbursement[]>(financePaths.mine);
  const now = Date.now();
  const shown = (Array.isArray(data) ? data : []).filter((r) =>
    r.status === 'PENDING' || r.status === 'APPROVED'
    || ((r.status === 'PAID' || r.status === 'DENIED') && now - new Date(r.paid_at ?? r.decided_at!).getTime() < RECENT_MS)).slice(0, 3);
  if (shown.length === 0) return null;
  return (
    <section className="panel" aria-labelledby="home-reimbursements">
      <div className="section-heading">
        <h2 id="home-reimbursements">Reimbursements</h2>
        <Link to="/more/reimbursements" className="text-link">See all<ChevronRight size={16} aria-hidden="true" /></Link>
      </div>
      <div className="money-list">{shown.map((r) => <ReimbursementCard key={r.id} r={r} />)}</div>
    </section>
  );
}
```

- [ ] **Step 9: Wire up the pieces**
  - `App.tsx` `Screen`: before the community line, add `if (path === '/more/reimbursements') return <ReimbursementsPage />;`. Import it normally: it's small and every member uses it.
  - `MorePage.tsx`: add a link after Officer Portal with the `Receipt` icon, **Reimbursements**, and the subtitle "Get paid back for something you bought". It goes to `/more/reimbursements`.
  - `ProgressPage.tsx`: put `<HomeReimbursements />` right after `<NeedsAttention … />`, so a member sees money they're owed before reference material.

- [ ] **Step 10: `finance.css`**, imported from `ReimbursementsPage.tsx` and `HomeReimbursements.tsx`. It follows the cleaner-card direction (F5): small amount text, the tag in the corner, a compact card.

```css
.money-list { display: grid; gap: 0.75rem; }
.money-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 0.875rem 1rem; display: grid; gap: 0.25rem; }
.money-card .card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 0.75rem; }
.money-card h3 { font-size: 1rem; font-weight: 600; margin: 0; overflow-wrap: anywhere; }
.money-amount { font-size: 1.25rem; font-weight: 600; font-variant-numeric: tabular-nums; margin: 0; }
```

`--surface`, `--border` and `--radius` are defined in `styles.css` for both light and dark themes.

- [ ] **Step 11: Run** `npx tsc -b`, then `npx playwright test e2e/reimbursements.spec.ts --workers=2 --trace off`. Expected: PASS. Then run the specs that touch the home and More pages: `progress-record`, `app-shell`, `a11y`, `tap-targets` and `short-screens`.
- [ ] **Step 12: Commit** with the message `Members ask for reimbursements and follow them as cards`.

---

### Task 8: Reviewer queue in Officer Portal → Requests

**Files:** Create `ReimbursementQueue.tsx`. Modify `features/officer/requests.ts` and `RequestsScreen.tsx`. Test: `e2e/reimbursements.spec.ts`.

- [ ] **Step 1: Failing browser tests** (append)

```ts
test('the Treasurer approves, then marks paid', async ({page}) => {
  const writes: string[] = [];
  await mockApi(page, {role: 'officer', onWrite: (path) => { writes.push(path); return {}; }});
  await page.goto('/officer/requests/reimbursements');
  const waiting = page.getByRole('article', {name: /Water for Kyle Field cleanup/});
  await expect(waiting.getByText('Zelle (979) 555-0101')).toBeVisible();
  await waiting.getByRole('button', {name: /Approve/}).click();
  expect(writes).toContain('/api/finance/reimbursements/f3/decide');
  const approved = page.getByRole('article', {name: /Banner printing/});
  await approved.getByRole('button', {name: /Mark paid/}).click();
  await page.getByLabel('Note for the member').fill('Venmo sent');
  await page.getByRole('button', {name: 'Confirm paid'}).click();
  expect(writes).toContain('/api/finance/reimbursements/f4/paid');
});

test('denying needs a reason', async ({page}) => {
  await mockApi(page, {role: 'officer', onWrite: () => ({})});
  await page.goto('/officer/requests/reimbursements');
  const waiting = page.getByRole('article', {name: /Water for Kyle Field cleanup/});
  await waiting.getByRole('button', {name: /Deny/}).click();
  await expect(page.getByRole('button', {name: 'Send denial'})).toBeDisabled();
});

test('the Requests tab counts reimbursements waiting', async ({page}) => {
  await mockApi(page, {role: 'officer'});
  await page.goto('/officer/requests');
  await expect(page.getByRole('link', {name: /Reimbursements/})).toContainText('2'); // 1 waiting + 1 to pay
});

test('a member without the finance switch has no Reimbursements tab', async ({page}) => {
  await mockApi(page, {role: 'officer', overrides: {'/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer', positions: ['brotherhood'],
    canAdmin: false, adminExists: true, permissions: ['events_brotherhood', 'requests_brotherhood']}}});
  await page.goto('/officer/requests');
  await expect(page.getByRole('link', {name: /Reimbursements/})).toHaveCount(0);
});
```

Check how `TabLinks` renders `count` so the count assertion matches the real markup. `requests-by-area.spec.ts` shows how.

- [ ] **Step 2: Run.** Expected: FAIL.

- [ ] **Step 3: `requests.ts`**
  - Add `'reimbursements'` to `RequestArea` and set `AREA_LABELS.reimbursements = 'Reimbursements'`.
  - In `visibleAreas`, after the absences line, add `if (perms.canFinance) areas.push('reimbursements');`.
  - In `useRequestQueues`, add `const finance = useLiveQuery<Reimbursement[]>(on && perms.canFinance ? financePaths.queue : null);` and `const financeRows = list<Reimbursement>(finance.data);`.
  - Add a count that treats both waiting and approved-but-unpaid as needing the Treasurer: `const toAct = (financeRows ?? []).filter((r) => r.status === 'PENDING' || r.status === 'APPROVED').length;`. Set `counts.reimbursements = toAct` and add `toAct` to `counts.all`.
  - Return `finance` and `financeRows`.

- [ ] **Step 4: `ReimbursementQueue.tsx`.** Build it from `GdRequestQueue`. Use `ReimbursementCard` for each row:
  - Waiting rows get **Approve** and **Deny** (deny opens the reason form; the **Send denial** button stays disabled until there's text).
  - Approved rows get **Mark paid**, which opens a small inline form: "Note for the member" (optional, max 200) and **Confirm paid**.
  - Decided rows go under `<details><summary>Recent (n)</summary>`.
  - The member's name is in each card. The payout line is the most prominent thing after the amount, because the Treasurer needs it to send money.
  - Hide every action button on the reviewer's own request (`r.member_id === member.id`) and show "Someone else reviews your own request." in its place. The server enforces this too.

- [ ] **Step 5: `RequestsScreen.tsx`:** `{(area === 'all' || area === 'reimbursements') && areas.includes('reimbursements') && <ReimbursementQueue rows={financeRows} error={finance.error} refresh={finance.refresh} />}`, and add `finance.refresh()` to `refreshAll`.

- [ ] **Step 6: Run** `reimbursements.spec.ts`, `requests-by-area.spec.ts`, `officer.spec.ts` and `positions.spec.ts`. Expected: PASS.
- [ ] **Step 7: Commit** with the message `Treasurer reviews reimbursements in Officer Portal Requests`.

---

### Task 9: Docs, full run, push

- [ ] **Step 1: `docs/finance.md`.** Cover what members see, what the Treasurer sees, the statuses, the rules (the defaults list from the Spec), the endpoints, privacy (who reads payment details), the Open questions, and the tests.
- [ ] **Step 2: `docs/positions.md`:** add `finance | review reimbursements and mark them paid; sees members' Venmo/Zelle | Treasurer` to the switch table. Replace "Treasurer has no switches" with "Treasurer has the finance switch only; it isn't implicit for officers without a position."
- [ ] **Step 3: `IMPLEMENTATION.md`:** one paragraph in the style of the others, pointing to `docs/finance.md`.
- [ ] **Step 4: Full checks.** Run the backend suite (leaving out the two excluded classes), `npx tsc -b`, `npm test`, `npm run build`, and the full Playwright suite with `--workers=2 --trace off`. Fix anything this work broke. Report anything that was already failing without fixing it here.
- [ ] **Step 5: Commit** (`Finance docs`) and push: `git push -u origin claude/zealous-goldberg-4pqidv`.

---

## Self-review against the spec

| Spec | Task |
|---|---|
| F1 Treasurer oversees, every member can ask | 2 (switch), 4 (service), 8 (queue) |
| F2 purpose, amount, Venmo/Zelle; name and date filled in | 4, 7 (sheet: date defaults to today, name from session) |
| F3 saved Venmo/Zelle | 3, 4 (`savePayout`), 7 (prefill) |
| F4 More tab, then on the home page once sent | 7 (MorePage link, `HomeReimbursements`) |
| F5 each request its own card, tag top-right | 7 (`ReimbursementCard`), 8 (the same card in the queue) |
| F6 build now, easy to change later | Open questions; methods and limits live in one CHECK and one constant |

**Out of scope here (later plans):** the home-page card cleanup Michael described on Dec 7 (smaller numbers on the later cards, a consistent digital-card style everywhere), and the Leadership portal changes (Dec 6 and Dec 7 notes). `ReimbursementCard` and `.money-card` are a first try at that card style, so check them before that cleanup.
