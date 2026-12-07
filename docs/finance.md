# Finance: reimbursements

Members ask to be paid back for something they bought for the organization. The Treasurer approves or denies each request and marks it paid once the money is sent. Plan: `docs/superpowers/plans/2026-12-07-finance-reimbursements.md` (from Michael's Wispr Flow notes of December 6 and 7, 2026).

## Members

- **More → Reimbursements** (`/more/reimbursements`). **Request a reimbursement** asks for:
  - what it was for;
  - the total;
  - the date of purchase (today by default);
  - Venmo (username) or Zelle (phone or email).
- The member's name comes from their account.
- **Save this for next time** (on by default) keeps their Venmo or Zelle, which is filled in on the next request.
- Each request is its own card: what it was for, a status tag in the top-right corner, the amount, the payout, and one line on what happens next. A waiting request can be withdrawn.
- **Home page:** once a member has sent a request, a Reimbursements card shows their open requests (up to three). It also keeps finished ones for two weeks after they're paid or denied. When nothing is open, the card is hidden.
- **Updates:** "Reimbursement approved", "Reimbursement denied" and "Reimbursement paid" appear in their updates. They're covered by the existing request-decision preference.

## Treasurer

- Officer Portal → **Requests → Reimbursements**. The Treasurer, who decided nothing before, now has the Requests section with **All · Reimbursements**.
- The list shows waiting requests first, then approved ones still to pay, both oldest first. Paid and denied requests from the last 90 days are under **Recent**.
- **Approve** or **Deny** (a denial needs a reason for the member). Then **Mark paid**, with an optional note such as "Venmo sent 12/8".
- The Requests tab and the More badge count both steps: waiting plus approved-but-unpaid.
- Each card shows the member, the amount and where to send it ("Venmo @name" or "Zelle (979) 555-0100").

## Rules

| Rule | Value |
|---|---|
| Statuses | Submitted (Waiting) → Approved → Paid, or Submitted → Denied. Withdrawn by the member while waiting. |
| Who reviews | The **finance** switch: Treasurer by default, and every Admin. An Admin can give it to another position in Settings. |
| Not implicit | Officers without a position, and all officers before the first Admin, don't get finance, because it shows payment details. |
| Own requests | Nobody approves, denies or pays their own (`REIMBURSEMENT_SELF`, also a database check). |
| Amount | $0.01 to $5,000.00, stored as whole cents. |
| Date | Not in the future, and no more than a year back. |
| Waiting at once | 10 per member. |
| Venmo | 5–30 letters, numbers, `-` or `_`; stored without the `@`. |
| Zelle | A US phone (stored as 10 digits) or an email (stored lower-case). |
| Payout copy | The method and handle are copied onto each request, so changing the saved one later doesn't change what was asked. |
| Semester | Not tied to one. Money owed carries over. |

## Privacy

Venmo and Zelle details are read by the member themselves (`/api/me/payout`, `/api/me/reimbursements`) and by finance reviewers (`/api/finance/reimbursements`). Profiles, the directory and other officers never see them. Alumni can't reach these routes (`AlumniGate` allow-list).

## Audit

Approvals, denials and payments are recorded with the amount, for example "Reimbursement $23.50 for Snacks paid by Venmo." The actions are `REIMBURSEMENT_APPROVED`, `REIMBURSEMENT_DENIED` and `REIMBURSEMENT_PAID`.

## Server

| Endpoint | Who |
|---|---|
| GET/PUT/DELETE `/api/me/payout` `{method, handle}` | the member |
| POST `/api/me/reimbursements` `{purpose, amountCents, spentOn, payoutMethod, payoutHandle, savePayout}` | the member |
| GET `/api/me/reimbursements` (the last year) | the member |
| POST `/api/me/reimbursements/{id}/withdraw` | the member, while waiting |
| GET `/api/finance/reimbursements` | finance |
| POST `/api/finance/reimbursements/{id}/decide` `{approve, note}` | finance |
| POST `/api/finance/reimbursements/{id}/paid` `{note}` | finance, once approved |

Tables (V40): `member_payout`, `reimbursements`; `finance` added to `position_permissions` and given to Treasurer. Code: `Payouts`, `Reimbursements`, `ReimbursementController`, `MemberAccess.finance`, and `frontend/src/features/finance/`.

## Tests

`ReimbursementsTest`, `PayoutsTest` and `PositionPermissionsTest` on the server; `frontend/src/features/finance/api.test.ts` (money parsing); `frontend/e2e/reimbursements.spec.ts` in the browser.

## Open questions (defaults in place)

1. Should a request need a receipt photo? There's no upload yet.
2. Should anyone besides the Treasurer get finance? An Admin can switch it on in Settings.
3. Is $5,000 the right maximum? It's `Reimbursements.MAX_CENTS` plus the V40 check.
4. Should there be other payout methods (Cash App, PayPal, check)?
