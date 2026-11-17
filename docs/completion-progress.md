# Remaining feature completion — November 15, 2026

Scope authorized: finish officer roles, audit and dashboard; communication; leadership history; documentation and integrated checks. No push or production deployment.

## Workstreams
- Officer tools: role management, unified audit and dashboard implemented.
- Community: bulletin, polls and resource library implemented, with paged posts/replies/polls.
- Notifications/calendar: private in-app feed, preferences and revocable calendar subscription implemented.
- Leadership: history, audited challenge publishing/removal, opt-in group totals implemented.
- Integration: keep existing phone tabs; More is reachable from Me, with desktop sidebar link. No new paid services.
- Final verification: build, full backend/browser/API suites, accessibility, screenshot review, dependency audit, backup and restore before local database migration.

## Decisions
- Preserve the existing officer and semester-specific Leadership Officer model; do not invent extra officer ranks.
- Communication is in-app only. No external messages or Web Push.
- Group attendance sharing stays off by default; enabling shares category totals only, never events, excuses or photos.
- Ended challenge standings include subsequent audited corrections; explicitly label this instead of claiming immutable results.
- Existing policy settings remain officer-configurable; no unresolved organization policy is silently finalized.

## Evidence
- Initial leadership regression: 15 tests, one expected failure showing missing publish/removal audit records. Adding transactional audit records fixes the underlying gap.
- Full backend suite: 112 tests passed, zero failures/errors. Leadership suite included 15 passing tests.
- Frontend typecheck/build and 4 API-client tests passed. Current npm registry audit reported zero vulnerabilities.
- Browser coverage: the final full run passed 155 cases and skipped 4, with one animation-timing accessibility assertion failing. After waiting for the dialog animation to finish, all 18 affected checks passed, including that case and two new storage-error regressions: 158 distinct passing browser cases across the full run and targeted recheck. Light/dark desktop/phone axe scans report no violations in the verified states. Screenshot review included populated bulletin/polls and officer/dashboard/roles screens.
- Browser review found and fixed dialog focus restoration, dashboard link distinguishability, and malformed storage-response recovery. Notification tests now wait for completed server saves instead of treating a temporarily disabled button as a finished save.
- Local backup `orgpoints-20261115-183725.dump` restored successfully and matched live counts before migration. Additive V15/V16 migrations applied; post-migration counts remained 2 members, 2 events, 2 attendance rows, 1 adjustment.
- Packaged local application started on port 8080. More/officer page shells returned 200; private role/community/notification API reads returned 401 while signed out.
- Final review was performed locally by the coordinator after parallel workers reached their usage limit; no independent final reviewer completed. This is not a claim of independent security certification.

## Remaining human verification and policy decisions
- Exercise new flows while signed in with real Google member/officer accounts. Automated browser tests use mocked APIs; service tests use temporary real PostgreSQL databases.
- Check the installed experience on a physical iPhone and test a calendar subscription after hosting is available.
- Officers still choose eligibility, late-credit, retention, visibility, reviewer and session settings. Defaults were preserved.
- Confirm organizational quorum/ratification rules before using amendment tallies for an official decision. The implementation computes a stated percentage of votes cast and does not invent a quorum policy.
- Web Push, email/SMS and production hosting remain outside this implementation. Nothing was pushed or deployed publicly.

## Verification — November 16–17, 2026 (overhaul follow-up)

Run on branch `feature/member-officer-completion` after the Officer Portal regrouping, the point-request move, the Group tab rebuild (V17) and the overview and poll polish.

- Backend: 119 tests passed, 0 failures (embedded PostgreSQL), including 12 in PolicyDatabaseTest and 7 in GoalServiceTest.
- Frontend: typecheck and production build clean; 4 API-client tests; 168 browser tests passed, 4 skipped by design, on desktop and an iPhone-sized screen, including axe WCAG 2.1 AA scans in light and dark. Browser tests use a mocked API.
- `npm audit`: 0 vulnerabilities.
- Screenshot tour: 32 screens, desktop and phone, light and dark, reviewed.
- Local database backed up before V17 (`orgpoints-20261115-195530.dump`) and the restore check passed. V17 has not been applied to the local database yet: it applies when the server is next started from a new jar.

Not done:
- The server jar was not rebuilt: an older local server (started Nov 15, 6:40 PM, PID 17524) still holds `backend/target/org-points-0.1.0-SNAPSHOT.jar`. Stop it, then run `mvn -o -Dmaven.repo.local=<tools>/m2 -DskipTests package` in `backend` and `scripts\run.ps1 -Jar`.
- No signed-in check with real Google accounts of the new Group tab, settings, Gladiator Dash or Late flows.

## Verification — November 17, 2026 (requirements on restricted events)

- Backend: EventRequirementsTest 7 passed; PolicyDatabaseTest 11 passed (the eligibility test was removed with the setting). Full suite result is in the commit message.
- Frontend: build clean, 4 API-client tests, 176 browser cases (4 new requirement tests on desktop and phone). In the full parallel run four accessibility checks timed out while the backend suite ran on the same machine; rerun on their own, all 18 cases in those two files passed.
- Screenshots reviewed: Progress with Requirements, a restricted event page, the officer qualifying list.
- Local database backed up before V18 (`orgpoints-20261117-112006.dump`) and the restore check passed. V18 is not applied locally yet: the old server still holds the jar (see the November 16–17 entry).
