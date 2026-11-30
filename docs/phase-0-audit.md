# Phase 0: audit closure (26 November 2026)

This is PR 0 of `docs/product-plan.md` §8. It resolves the inventory items the plan left as "verify", and adds two
guards that the later phases depend on. The branch is `feature/phase-0-audit`, based on `feature/hosting-prep` at
`1b71d74`.

## Findings

| Item | What I checked | Result | Action |
|---|---|---|---|
| F2: calendar state | `EventCalendar.tsx`, `EventsPage.tsx` | **Confirmed gap.** The List/Calendar view is in the address. The month and selected day are only kept on screen, so Back, refresh or a shared link always opens today. | Fix in PR 6 (calendar), as planned. |
| F11: amendment outcome | `CommunicationService.java:237`, `CommunityPage.tsx:289` | **Confirmed gap.** A closed amendment vote showed a green **Passed** badge, which reads as adopted. | **Fixed here:** the badge now says "Reached 67%" or "Below 67%", plus "Tally complete: the amendment takes effect only once it is ratified." The vote counting is unchanged (D4). |
| F12: closed semesters | `AbsenceService.submit` and `decide`, `MemberEvents.list` | **Confirmed gap.** Members could request, and officers could approve, an excused absence in a closed semester, turning a final "Missed" into "Excused". Point requests and corrections were already blocked. | **Fixed here:** both return SEMESTER_CLOSED, and the member's "Request excused absence" option is hidden in closed semesters. |
| Group goal privacy | `LeadershipController` (group, goal, photos), `GoalService` | **Holds.** Every goal, update and photo read goes through the reader's own group membership. Being an officer, a Leadership Officer or Admin grants nothing extra. The existing test `leadershipCannotReadOtherGroupGoalsAndMembersCannotEditTeammateGoals` covers it. | None. |
| Check-in tokens in member responses | Every member-facing read in the backend tests | **Holds.** None contains the shared check-in link, the original token, or a token column name. | **New test** `memberFacingReadsNeverContainTheCheckInToken` covers member events, attendance, changes, progress, requirements, absences, point requests, the check-in preview and the private calendar feed. Future member endpoints should be added to it. |

## Tests

| Kind | What ran | Result |
|---|---|---|
| Backend (embedded Postgres) | `AttendanceDatabaseTest`, including the 2 new tests | 29 of 29 passed |
| Backend, full suite (photo suites skipped as usual) | 25 test classes | 175 tests, 0 failures, 2 skipped (the real-data checks, by design). An earlier count of 199 wrongly included 24 old photo-suite results. |
| Browser (mocked API, desktop and phone) | `amendment-tally.spec.ts` (new), `community.spec.ts`, `completion-a11y.spec.ts` (axe, light and dark) | 12 of 12 passed |
| Frontend build | `npm run build` | Passed |

**Not run:** a packaged local app, the hosted site, real phones. Nothing here needs a migration.

## What this unblocks

- PR 1 (QR route by event id, log redaction) and PR 3 (invitations) can rely on the token test as a guard.
- PR 6 (calendar) carries the F2 fix.
- PR 7 (points ledger) can trust that closed semesters can't be changed by any path the audit found.
