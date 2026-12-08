# Officer Portal

The current styling is retained. The Officer Portal entry sits above the desktop profile; on mobile it appears beneath the member navigation. Ordinary members do not receive officer records, and every officer endpoint checks the account's active roster role on the server.

## Start the updated version

If an older Spring Boot instance is running, press Ctrl+C in that application's terminal. Keep Docker Desktop and the database running. From the project root run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/run.ps1
```

Open http://localhost:8080, sign in, and select Officer Portal. A browser reload alone does not replace an already-running backend with the new code.

## Events and passwords

Events retains event creation, point/category assignment, check-in windows, QR/link generation and closure. Enable Require check-in password when creating a protected event. Passwords must contain 4–72 UTF-8 bytes (ASCII letters/numbers are straightforward). Passwords are case-sensitive, stored as BCrypt hashes, never included in the QR/link, and never returned by event previews. Blank password disables protection for a new event.

Members enter the password on the event check-in page. Five wrong attempts lock that member/event combination for up to five minutes. Officers can replace the password from View attendance; the old value cannot be recovered. Replacement resets guessing limits for the new password. A password is an additional attendance check, not proof of physical presence.

All events / Upcoming-open / Past-closed filters operate within the selected semester. View attendance shows valid attendee count, names/emails, timestamps, original points, entry source and revoked/valid status. Closed events retain their history.

## Live updates

Officer event lists, attendance, member totals and member details refresh every five seconds while visible. Members' personal progress/history refresh the same way. Polling pauses while the page is hidden and refreshes when it becomes visible. Failed requests preserve the last results and show an outdated-data warning; access-denied responses clear protected data. Each officer view shows its last successful refresh time.

## Corrections

- Add missed attendance from the event view. This records the officer's addition time, not a fabricated member check-in time. It awards that event's points once and requires an active member and reason. Existing revoked attendance must be restored instead of being duplicated.
- Revoke or restore credit from an event attendance row. The original attendance row, timestamp and awarded amount remain stored. Revoked rows contribute zero to current totals. Members cannot check in again to undo a revocation.
- Use Member points -> View / adjust for signed category corrections not associated with one event. For example, enter -1 to remove one point or 2 to add two points. The form shows before/after totals and asks for confirmation.

All corrections require a reason and store actor, member, semester, action, amount and time in point_audit. Category-only deltas live in point_adjustments. Repeated submissions with the same request ID cannot apply the same correction twice. Corrections that would make totals negative are rejected; reverse conflicting earlier adjustments before revoking credit if needed. Members see only their own corrections and reasons.

Current totals = non-revoked attendance snapshots + category adjustments. Do not manually overwrite totals or sum all original attendance rows without filtering revoked records.

## Database change and backup

V2__officer_portal.sql adds password settings, failed-attempt counters, attendance status/source and point correction/audit tables. Existing records are preserved. Before applying it to the local database, a data snapshot was saved under the sibling org-points-tools/backups directory. That snapshot contains roster information and is intentionally excluded from the source archive. A data snapshot is restored into an empty database with the original schema migrated first; do not replay it on top of existing rows.

## Verification

Backend tests use a real isolated PostgreSQL instance, not the user's database. Tests cover protected check-in, throttling, concurrency, idempotent corrections, reversal, nonnegative totals, role enforcement and audit history. Browser tests use synthetic API responses to check desktop/mobile officer navigation, live refresh, failed-refresh handling and correction/password forms. Live Google sign-in is not automated by those browser tests.

Google Sheets synchronization, GD tasks and official overall eligibility remain separate pending work.
