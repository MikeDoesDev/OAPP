# Finance: reimbursements

Members ask to be paid back for something they bought for the organization. The Treasurer approves or denies each request and marks it paid once the money is sent. Plan: [2026-12-07-finance-reimbursements.md](../archive/superpowers/plans/2026-12-07-finance-reimbursements.md) (from Michael's Wispr Flow notes of December 6 and 7, 2026).

## Members

- **More → Reimbursements** (`/more/reimbursements`). **Request a reimbursement** asks for:
  - what it was for;
  - the total;
  - the date of purchase (today by default);
  - Venmo (username) or Zelle (phone or email);
  - a receipt photo, if they want (optional).
- The member's name comes from their account.
- **Save this for next time** (on by default) keeps their Venmo or Zelle, which is filled in on the next request.
  A member can also share the saved method on their profile (Me → Settings → Privacy, decision D18); requests are
  never shared.
- Each request is its own card (with **View receipt** when one is attached): what it was for, a status tag in the top-right corner, the amount, the payout, and one line on what happens next. A waiting request can be withdrawn.
- **Home page:** once a member has sent a request, a Reimbursements card shows their open requests (up to three). It also keeps finished ones for two weeks after they're paid or denied. When nothing is open, the card is hidden.
- **Updates:** "Reimbursement approved", "Reimbursement denied" and "Reimbursement paid" appear in their updates. They're covered by the existing request-decision preference.

## Treasurer

- Officer Portal → **Requests → Reimbursements**, for the Treasurer and the President (and every Admin). The Treasurer, who decided nothing before, now has the Requests section with **All · Reimbursements**.
- The list shows waiting requests first, then approved ones still to pay, both oldest first. Paid and denied requests from the last 90 days are under **Recent**.
- **Approve** or **Deny** (a denial needs a reason for the member). Then **Mark paid**, with an optional note such as "Venmo sent 12/8".
- The Requests tab and the More badge count both steps: waiting plus approved-but-unpaid.
- Each card shows the member, the amount and where to send it ("Venmo @name" or "Zelle (979) 555-0100").
- **Download CSV** gives every request except withdrawn ones, for the Treasurer's records: member, purpose, amount,
  dates, status and who decided and paid. Never payout handles or receipts. See
  [officer-portal-and-positions.md](officer-portal-and-positions.md#downloads-csv).

## Rules

| Rule | Value |
|---|---|
| Statuses | Submitted (Waiting) → Approved → Paid, or Submitted → Denied. Withdrawn by the member while waiting. |
| Who reviews | The **finance** switch: Treasurer and President (Michael, Dec 7; V41), and every Admin. An Admin can change this in Settings ([officer-portal-and-positions.md](officer-portal-and-positions.md#what-each-position-can-do)). |
| Not implicit | Officers without a position, and all officers before the first Admin, don't get finance, because it shows payment details. |
| Own requests | Nobody approves, denies or pays their own (`REIMBURSEMENT_SELF`, also a database check). |
| Amount | $0.01 to $5,000.00, stored as whole cents (cap confirmed by Michael, Dec 7). |
| Payout methods | Venmo and Zelle only (confirmed, Dec 7). |
| Receipt | Optional photo (JPEG or PNG, up to 20 MB, re-encoded with metadata stripped), one per request, added while it's waiting. Seen only by the member and finance reviewers. |
| Date | Not in the future, and no more than a year back. |
| Waiting at once | 10 per member. |
| Venmo | 5–30 letters, numbers, `-` or `_`; stored without the `@`. |
| Zelle | A US phone (stored as 10 digits) or an email (stored lower-case). |
| Payout copy | The method and handle are copied onto each request, so changing the saved one later doesn't change what was asked. |
| Semester | Not tied to one. Money owed carries over. |
| Clean-up | Kept forever by default. Officers can set Settings → Privacy → "Delete receipts and payout details this many days after a reimbursement is finished" (0–1095 days; [officer decision 16](../officer-decisions.md#16-how-long-are-receipts-and-payout-details-kept-after-a-reimbursement-is-finished)). |

## Privacy

Venmo and Zelle details and receipt photos are read by the member themselves (`/api/me/payout`, `/api/me/reimbursements`) and by finance reviewers (`/api/finance/reimbursements`). Profiles, the directory and other officers never see them. Alumni can't reach these routes (`AlumniGate` allow-list).

**Clean-up (T18).** With the setting above 0, a nightly job (`ReimbursementCleanup`: 3:30 AM Central, plus a catch-up a
few minutes after each start and every 6 hours) clears every paid, denied or withdrawn request that finished more than
that many days ago: its receipt photo is deleted and its copied handle is replaced by a marker. Finished means
`paid_at` for paid requests and `decided_at` for denied ones; a withdrawal has no time of its own, so withdrawn requests
count from when they were sent. The request, amount, dates and decisions stay. Waiting and approved requests, and the
member's saved payout method, are never touched. The API then returns `payout_handle: null` (never the marker), and the
card says "Venmo: Removed" (or "Zelle: Removed") and "Payout details and any receipt were removed for privacy."

## Audit

Approvals, denials and payments are recorded with the amount, for example "Reimbursement $23.50 for Snacks paid by Venmo." The actions are `REIMBURSEMENT_APPROVED`, `REIMBURSEMENT_DENIED` and `REIMBURSEMENT_PAID`. Each download of the CSV is recorded as `DATA_EXPORTED`. Each clean-up run that removed something writes one `REIMBURSEMENT_DETAILS_DELETED_BY_POLICY` entry with counts only, attributed to the officer who set the policy.

## Server

| Endpoint | Who |
|---|---|
| GET/PUT/DELETE `/api/me/payout` `{method, handle}` | the member |
| POST `/api/me/reimbursements` `{purpose, amountCents, spentOn, payoutMethod, payoutHandle, savePayout}` | the member |
| GET `/api/me/reimbursements` (the last year) | the member |
| POST `/api/me/reimbursements/{id}/withdraw` | the member, while waiting |
| GET `/api/finance/reimbursements` | finance |
| GET `/api/officer/reimbursements.csv?from=&to=` (both optional) | finance |
| POST `/api/finance/reimbursements/{id}/decide` `{approve, note}` | finance |
| POST `/api/finance/reimbursements/{id}/paid` `{note}` | finance, once approved |
| POST `/api/me/reimbursements/{id}/receipt` (multipart `receipt`) | the member, while waiting |
| GET `/api/reimbursements/{id}/receipt` | the member, or finance |

Tables: V40 `member_payout`, `reimbursements`, and the `finance` switch for Treasurer; V41 `reimbursement_receipts`, and finance for President. Back up `reimbursement_receipts` with the other photo tables. Code: `Payouts`, `Reimbursements`, `ReimbursementCleanup`, `ReimbursementController`, `MemberAccess.finance`, and `frontend/src/features/finance/`.

## Tests

`ReimbursementsTest`, `ReimbursementCleanupTest`, `PayoutsTest` and `PositionPermissionsTest` on the server; `frontend/src/features/finance/api.test.ts` (money parsing, payout labels); `frontend/e2e/reimbursements.spec.ts` in the browser.

## Decisions (Michael, December 7, 2026)

- Approved and Paid stay separate steps.
- Receipt photos are optional.
- Only the President joins the Treasurer as a reviewer (plus Admins, who hold every switch).
- The $5,000 cap stays.
- No payment methods besides Venmo and Zelle.
