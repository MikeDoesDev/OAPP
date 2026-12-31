# Testing

What each test suite proves, how to run it, and what none of them prove.

## The suites

| Suite | Command | What it proves |
|---|---|---|
| Backend | `cd backend && mvn -B test` | Server rules, permissions and database behavior, against a real PostgreSQL 17 |
| Frontend unit | `cd frontend && npm test` | Pure logic in the screens (Vitest) |
| Type check and build | `cd frontend && npm run build` | TypeScript compiles (`tsc --noEmit`) and Vite builds `frontend/dist` |
| Browser | `cd frontend && npx playwright test --workers=4 --trace off` | Every screen, on desktop and phone, against a mocked API |

Run `npm ci` in `frontend` first. CI runs all four on every pull request (below); run them yourself before pushing
(the Definition of Done in `docs/delivery-plan.md` section 2.6).

## CI on GitHub

GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request into `main`, every push to `main`, and by hand
(**Run workflow**). A newer push to a pull request cancels its older run; runs on `main` always finish. A whole run
takes about 3 minutes. The `main` ruleset requires these five checks plus "branch up to date" before a merge:

| Job | What it runs |
|---|---|
| `backend` | `mvn -B test` on Java 21 |
| `frontend` | `npm ci`, `npm test`, `npm run build` on Node 24 |
| `e2e` | The gate for the browser tests: passes only if all 4 `e2e-shard` jobs passed (below) |
| `docker` | `docker build .`: the same image Render builds. Nothing is pushed |
| `migrations` | No two migrations share a version, and on a pull request, no migration already on `main` was changed or deleted |

**Browser tests in 4 shards.** The Playwright suite is split over four `e2e-shard (1)`–`(4)` jobs that run side by
side, each running about a quarter of the tests (`--shard=N/4 --workers=2 --retries=1`, desktop and phone). Shard 1
also runs `e2e/offline-shell.config.ts`. `notifications.spec.ts` is part of the main suite, so its own config isn't run
in CI. The required check is the small `e2e` job after them. It always runs, even when a shard failed or the run was
cancelled, so it is never "skipped" (which GitHub would count as passing), and it fails unless every shard passed.
Each shard fetches only Playwright's Chromium, cached by the lockfile; the runner image already has the system
libraries, so CI skips `--with-deps` (its apt step hung on slow Ubuntu mirrors). Don't add the shard jobs to the ruleset: `e2e` covers them, and their names change if the shard count does. To run one
shard yourself: `cd frontend && npx playwright test --shard=2/4`.

- **Where to see results**: the checks at the bottom of the pull request (**Details** opens the log), or the
  repository's **Actions** tab. The README badge shows the state of `main`.
- **Failed runs attach reports**, under **Artifacts** on the run page, kept 7 days: `surefire-reports` from
  `backend`; from the browser tests, **`playwright-report`**, one HTML report that `e2e` merges from all four shards,
  plus `playwright-results-N` (screenshots and error context) from each failed shard.
- **Retries**: a browser test that fails once and passes on retry is listed as "flaky" in the log, and the job stays
  green. There are no known flaky tests (the three from T1 were fixed in
  [MikeDoesDev/OAPP#8](https://github.com/MikeDoesDev/OAPP/pull/8)), so treat a flaky or failed browser test as real
  and look at it.
- **Deploys wait for CI**: Render deploys `main` only after these checks pass on it (`autoDeployTrigger: checksPass`
  in `render.yaml`). A red build never reaches production.
- **Releases**: a second workflow, `.github/workflows/release.yml`, runs when a push to `main` changes `CHANGELOG.md`
  (or by hand). For each `## vX.Y.Z (date)` heading without a tag it tags that version, on the commit named by a
  `<!-- commit: <sha> -->` line under the heading or else on the pushed commit, and publishes a GitHub release with
  the lines under the heading; the highest version is marked latest. Tagged versions are skipped and tags are never
  moved, so a re-run is harmless. The parsing is `scripts/release-from-changelog.sh` (`--dry-run` prints what it
  would create); the `release-script` CI job tests it, and isn't one of the required checks.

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
  (`expectNoSidewaysScroll`) checks nothing scrolls sideways, with the page root's safety net turned off so the cause
  still shows; `e2e/support/nav.ts` helps with navigation. `locked-screens.spec.ts` visits every member, officer and
  alumni screen at 320 and 375 px with long names, emails and links, and checks form fields are 16 px or larger. Some cases
  run only on desktop or only on phone and are skipped on the other, by design.
- **Accessibility**: `a11y.spec.ts`, `completion-a11y.spec.ts`, `member-experience-a11y.spec.ts` and
  `officer-tools.spec.ts` scan screens with axe (WCAG 2.1 AA) in light and dark, desktop and phone, and must report
  zero violations. `tap-targets.spec.ts` checks 44 px targets; `text-200.spec.ts` checks 200% text.
- On 7 December 2026: 465 passed, 21 skipped by design.
- Two checks have their own config: `npx playwright test -c e2e/offline-shell.config.ts` builds the app and checks
  the service worker keeps it drawing offline, and that a check-in link opens with no network; `e2e/notifications.config.ts` runs the notifications spec alone.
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
