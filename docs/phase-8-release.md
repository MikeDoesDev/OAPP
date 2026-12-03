# Phase 3 of the December plan: requests by area and Gladiator Dash requests (December 2026)

This is Phase 3 of `docs/superpowers/specs/2026-12-02-progress-events-gd-design.md` (decisions 8–16), built from
`docs/superpowers/plans/2026-12-02-phase-3-requests-and-gladiator-dash.md`. It's on the local branch
`feature/phase-8-requests-gd`, which starts from the Phase 2 branch. Nothing is pushed or deployed.

**This phase changes the database (V39).** Back up before running it anywhere:
- Local: `scripts\backup.ps1`, then `scripts\restore-check.ps1` (the backup header says `orgpoints`). Done on
  3 December before V39.
- Supabase, before deploying: a backup whose header says `dbname: postgres`.

## What changed

| Area | What people see | How to check it locally |
|---|---|---|
| **Gladiator Dash card** | Three rows on Progress: **Calls · 3 of 5**, **Sponsorship Blitz · not yet**, **Qualifying activities · 1 of 3**. Each row has its own button and lists your requests: Waiting, Approved, or Denied with the reviewer's note. A waiting request can be withdrawn. | Progress, as any member. |
| **Log a call** | One call per request: who you called, company (optional), when (not in the future), how it went (20–1000 characters). Each approval adds one call. | Progress → Log a call. |
| **Sponsorship Blitz** | Always a request: when, which run (a Blitz event from the calendar, or "Other run or companies"), and notes of at least 150 characters, with a counter. Approval marks the Blitz done. | Progress → Request (Blitz row). |
| **Qualifying activities** | Checking in at a **Gladiator Dash** event counts by itself. For a missed check-in, pick the event; for one not on the calendar, give its name and date. Approving a missed check-in records the check-in. | Make an event with Type Gladiator Dash, then Request on the Activities row. |
| **Who reviews GD requests** | Officers with the **Gladiator Dash** switch (President and VP by default) in Officer Portal → Requests → Gladiator Dash, and the **GD Marketing** and **GD Logistics** roles in Me → Your responsibilities. A denial needs a note; every decision is in the audit history. | Approve one and watch the member's card change. |
| **Requests by area** | Officer Portal → **Requests** has tabs **All · Service · Brotherhood · Leadership · Gladiator Dash · Absences**, each with its waiting count. An officer sees only the areas their position decides; President and VP see all. An officer who decides nothing (Social, Treasurer and Fundraising by default) has no Requests section. | Settings → Positions to try a chair. |
| **Excused absences by area** | An absence goes to the event's area: the chair of that area plus President and VP. Gladiator Dash and Blitz events go to positions with the Gladiator Dash switch. Meetings with no type go to President and VP. | Requests → Absences. |
| **Waiting counts** | The Requests tab and the More tab count only what you can decide, plus Gladiator Dash requests if you review them. | — |
| **Old address** | `/officer/absences` opens Requests → Absences. | — |
| **Request points** | No longer lists Gladiator Dash or Blitz events (they earn no points). It points members to the GD card instead, and the server refuses them too. | Progress → My record → Request points. |
| **Activity list retired** | Settings and the Workspace no longer edit a Gladiator Dash activity list. Activities are calendar events now. | — |
| **New semester form** | "Carry over" (which copied the activity list) is gone. **Also close** the current semester now works on its own. | Officer Portal → Admin → Semester → Start a semester. |

## Decision taken

Andrew chose (3 December) to **keep old activity completions as they are** rather than turning old activities into
dated events. Completions already recorded still count toward "Qualifying activities". Officers can still tick or
untick them in a member's Gladiator Dash form; that part of the form only shows when the semester has an old list.

## Database change (V39)

- A new `gd_requests` table: kind (call, Blitz, activity), the form fields, status (waiting, approved, denied,
  withdrawn), who decided, the note and timestamps. The database refuses requests that don't match their kind.
- Nothing else changes. Old Gladiator Dash records (`gd_status`, `gd_activities`, `gd_completions`) are untouched.

## Found while building

- The excused-absence queue let any officer with "decide every request" approve, and showed everyone else a
  "your position doesn't include" line. It now follows the event's area, matching the server.
- Old tests expected the Gladiator Dash record's activity list in its old shape. The record now has the done
  activities (`activities`) and the old list separately (`legacyActivities`) for the officer form.
- On phones a request's date could break across two lines ("Nov / 5"); dates now stay together.

## Tests run

- **Backend, full run** (without the two photo suites): 33 classes, 227 tests, 0 failures, 0 errors, 2 skipped by
  design. New: `GdRequestsTest` (10) and `AbsenceRoutingTest` (2).
- **Browser, full run** (desktop and phone): 446 tests, 425 passed, 0 failed, 21 skipped (desktop-only or phone-only).
  New: `gd-requests.spec.ts` (6, including an accessibility scan) and `requests-by-area.spec.ts` (4).
- **Production build:** succeeds (built by `scripts\restart.ps1`).
- **Local database:** backed up and restore-checked first; V39 applied ("now at version v39"), `gd_requests` empty,
  health UP.
- **Real phones:** not run.
- **Signed-in screens on the real server:** need Andrew's Google sign-in; Andrew tested locally on 3 December.
