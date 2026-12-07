# Testing

What each test suite proves, how to run it, and what none of them prove.

## The suites

| Suite | Command | What it proves |
|---|---|---|
| Backend | `cd backend && mvn -B test` | Server rules, permissions and database behavior, against a real PostgreSQL 17 |
| Frontend unit | `cd frontend && npm test` | Pure logic in the screens (Vitest) |
| Type check and build | `cd frontend && npm run build` | TypeScript compiles (`tsc --noEmit`) and Vite builds `frontend/dist` |
| Browser | `cd frontend && npx playwright test --workers=4 --trace off` | Every screen, on desktop and phone, against a mocked API |

Run `npm ci` in `frontend` first. Every change runs all four before it merges (the Definition of Done in
`docs/delivery-plan.md` section 2.6).

## Backend

- JUnit tests in `backend/src/test/java/org/orgpoints`, one class per area (`AttendanceDatabaseTest`,
  `PositionPermissionsTest`, `ReimbursementsTest` and so on).
- `TestDatabase` starts an **embedded PostgreSQL 17** (zonky) under `backend/target`, runs the real Flyway
  migrations, and gives each test class real services. **Docker isn't needed.** `TestDatabase.MovableClock` lets a
  test move time.
- On 7 December 2026: 273 tests, 0 failures, 2 skipped, about 2 minutes. The two skips are by design: real-data
  calendar checks in `CalendarFeedTest` and `CalendarSyncTest` that run only when local calendar files are present.
- Expect at least one "someone without permission gets 403" test for each new endpoint, and a test for each rule.
- Guard tests worth knowing: `memberFacingReadsNeverContainTheCheckInToken` (no member response leaks a check-in
  token; add new member endpoints to it) and `SignInDestinationTest.shellMappingsMatchTheRouteList` (the server's
  screen routes match `AppRoutes`).

## Frontend unit

Vitest, files next to the code as `*.test.ts`: `lib/api.test.ts` (the request layer), `lib/format.test.ts` (dates)
and `features/finance/api.test.ts` (money parsing). Pure logic such as points, pace and dates should get unit tests
here (delivery plan task T7).

## Browser

- Playwright specs in `frontend/e2e/*.spec.ts`. `playwright.config.ts` starts Vite on `127.0.0.1:5173` and runs two
  projects: **desktop** (Desktop Chrome) and **mobile** (iPhone 13 size, Chromium).
- The API is **mocked**. `e2e/support/demo.ts` (`mockApi`) serves synthetic demo data; `e2e/support/layout.ts`
  (`expectNoSidewaysScroll`) checks nothing scrolls sideways; `e2e/support/nav.ts` helps with navigation. Some cases
  run only on desktop or only on phone and are skipped on the other, by design.
- **Accessibility**: `a11y.spec.ts`, `completion-a11y.spec.ts`, `member-experience-a11y.spec.ts` and
  `officer-tools.spec.ts` scan screens with axe (WCAG 2.1 AA) in light and dark, desktop and phone, and must report
  zero violations. `tap-targets.spec.ts` checks 44 px targets; `text-200.spec.ts` checks 200% text.
- On 7 December 2026: 465 passed, 21 skipped by design.
- Two checks have their own config: `npx playwright test -c e2e/offline-shell.config.ts` builds the app and checks
  the service worker keeps it drawing offline; `e2e/notifications.config.ts` runs the notifications spec alone.
- **Screenshot tour**: `TOUR=1 TOUR_OUT=<folder> [TOUR_THEME=dark] npx playwright test e2e/tour.spec.ts` saves a
  picture of every main screen. Skipped in normal runs.

**In a Claude cloud container**, the pinned Playwright may not match the pre-installed browser. If launch fails with
"Executable doesn't exist", use a config **outside the repo** that sets
`launchOptions: {executablePath: '/opt/pw-browsers/chromium'}`. Don't commit it, and don't run `playwright install`.

**On your own computer**, install the browser once with `npx playwright install chromium --only-shell`.

## What the tests don't prove

- Browser tests use a mocked server, and server tests don't load the screens. Neither proves a full signed-in flow
  with a real Google account.
- Nothing runs on real phones. The phone pilot checklist (scan, sign in, airplane mode, cold start) is in
  [phase-1-release.md](../archive/phase-1-release.md#real-phone-check-in-pilot-decision-d16-about-10-officers-at-one-event).
- After a merge, the production smoke test in the deploy checklist (`docs/delivery-plan.md` section 3) is the check
  on the real server.

Automatic runs on GitHub (CI) arrive with delivery plan task T1.
