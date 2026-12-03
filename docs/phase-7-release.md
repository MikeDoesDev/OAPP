# Phase 2 of the December plan: event types, bulk Edit events, and officer tools on event pages (December 2026)

This is Phase 2 of `docs/superpowers/specs/2026-12-02-progress-events-gd-design.md` (decisions 15 and 17–22), built
from `docs/superpowers/plans/2026-12-02-phase-2-event-types-and-tools.md`. It's on the local branch
`feature/phase-7-event-tools`, which starts from the Phase 1 branch. Nothing is pushed or deployed.

**This phase changes the database (V38).** Back up before running it anywhere:
- Local: `scripts\backup.ps1`, then `scripts\restore-check.ps1` (the backup header says `orgpoints`).
- Supabase, before deploying: a backup whose header says `dbname: postgres`.

## What changed

| Area | What people see | How to check it locally |
|---|---|---|
| **One type per event** | The event forms have one **Type** choice: None, Service, Brotherhood, Leadership, Gladiator Dash or Sponsorship Blitz. Only the first three earn points, so **Points** appears only for them. | Officer Portal → Events → Create event, or open an event → Edit event. |
| **Mandatory without points** | **Mandatory event** is always offered. A meeting with no type that's mandatory still gets a QR check-in, counts for the attendance streak, and shows members "Attendance only" instead of points. An event with no type that isn't mandatory is calendar-only. | Edit an event: Type None, tick Mandatory, save. Open it as a member. |
| **Edit events (bulk)** | Officer Portal → Events has **Edit events** next to Create event. It turns on checkboxes and becomes **Cancel**. Search (e.g. "Still Creek"), tap **Select all shown**, and a bar shows "2 selected · Edit events". The form sets the type and points on every selected event. Selections stay when you search again. Events your position doesn't run show **Locked**. | Select two events and give them a type. |
| **Past check-ins keep their points** | If a selected event already has check-ins, the form says so, and the result says "N already had check-ins; those members keep their points." | — |
| **Officer tools on event pages** | On the normal event page (Events tab and calendar), officers who run that kind of event get an **Officer tools** card: **Show link and QR**, **Change type or points** (or **Assign points** on a calendar-only event), **Edit event**, and **N checked in** (opens live attendance). Members never see it. | Open an event as an officer, then as a member. |
| **Who runs which events** | Service, Brotherhood and Leadership events: that chair (and President/VP). Gladiator Dash and Sponsorship Blitz: positions with the **Gladiator Dash** switch (President, VP, and anyone an Admin gives it to). Meetings with no type: President and VP (all events). | Settings → Positions. |
| **Permission defaults** | **Social** no longer has "all events" (it keeps Posts). **Fundraising** no longer has Gladiator Dash. An Admin can turn either back on in Settings. | Settings → Positions. |
| **Event wording** | Gladiator Dash, Blitz and typeless events never show "0 points". The officer list's column is **Type**. | — |

## Database change (V38)

- Events and check-ins accept the two new types, or no type. Only Service, Brotherhood and Leadership may carry
  points. The database refuses anything else.
- A check-in event may have no type (a meeting). Officer corrections on such a check-in are recorded with no type.
- Two permission defaults are removed: Social's "all events" and Fundraising's "Gladiator Dash".
- Nothing else changes. Existing events keep their type and points, and point totals still add up only Service,
  Brotherhood and Leadership.

## Found while building

- The officer audit table required a type on every correction, so adding a missed check-in to a typeless meeting
  would have failed. V38 relaxes that column too.
- The member event page, the event list line, "Copy for Slack" and calendar downloads printed "type · points". For
  a meeting that would have shown "null · 0 points". They now show "Attendance only" or "Gladiator Dash".
- Position switches only apply once an Admin exists, so the new server tests appoint one first.
- On the phone, the faded semester picker is now hidden rather than just transparent, so keyboard focus can't land on
  an invisible control. The accessibility sweep also waits for fades to finish, so it never checks the bar halfway
  through one.
- A chair who picks Type None sees Mandatory disabled, with the reason: meetings with no type belong to the President
  and VP. Before, the save would have been refused.
- Pending point requests on a Gladiator Dash event no longer add a "Gladiator Dash" line to pending totals.

## Not in this phase

- **Phase 3:** request tabs by area, absences routed by area, and the Gladiator Dash request forms (calls, Blitz,
  activities).

## Tests run

| Kind | Result |
|---|---|
| Backend new: `EventTypesTest` (6) | Passed |
| Backend updated: `CalendarEventsTest` (wording "now has check-in"), `PositionPermissionsTest` (new defaults) | Passed |
| Backend full suite (photo suites skipped as usual) | 215 tests in 31 classes, 0 failures, 2 skipped (by design). `AttendanceDatabaseTest` and `EventTypesTest` rerun after the last server change: passed. |
| Browser new: `bulk-edit` (2), `event-types` (5), `officer-event-tools` (3), on desktop and phone | 20 passed |
| Browser full suite (desktop and simulated iPhone) | 403 passed, 0 failed, 21 skipped (desktop-only or phone-only cases). Both accessibility sweeps: 0 violations. |
| Local database | Backed up and restore-checked first. V38 applied in 0.1 s; the app started. All 201 events kept their types; Social now has only Posts, Fundraising nothing. Signed-in screens not tried (needs your Google sign-in). |
| Real phones | Not run |
