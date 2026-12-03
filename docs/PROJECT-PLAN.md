# One Army Points (dashbOArd): project plan, status and roadmap

*Written from the view of the engineering manager responsible for the project. Updated 18 November 2026.*

> **December plan status (3 December 2026):** all three phases of `docs/superpowers/specs/2026-12-02-progress-events-gd-design.md`
> are built and tested. Phase 1 (one Progress page, new navigation), Phase 2 (event types, V38; `docs/phase-7-release.md`)
> and Phase 3 (requests by area and Gladiator Dash requests, V39; `docs/phase-8-release.md`) are stacked on
> `feature/phase-8-requests-gd`. Backend 227/0, browser 425/0.

---

## 1. The project in brief

**What it is:** the attendance, points and leadership app for One Army (Texas Aggie Men United), about 106 members.

- **Members:** scan a QR code at events to earn Service, Brotherhood and Leadership points (6, 3 and 4 a semester), track their pace, and request excused absences or missed points.
- **Officers:** run events, attendance, corrections, requests, the roster and semesters.
- **The Leadership program:** runs accountability groups and weekly challenges.

**Who's involved:**

| Role | Who | Responsibility |
|---|---|---|
| Owner, product decisions, Admin | Andrew Coggins (`MikeDoesDev`) | Decides policy and priorities, signs in to Google, owns accounts, approves pushes and deploys |
| Lead engineer and designer | AI pair (Claude) working in Andrew's repository | Builds, tests and documents; commits locally only after verification |
| Users | ~106 members, the officer team (9 positions), Leadership Officers | Members check in and track points; officers run the semester |

**Constraints that shape every decision:**
- **No paid services or new infrastructure.** One Spring Boot server and one Postgres database.
- **Privacy is enforced on the server.**
- **QR check-in stays the main way to earn credit.**
- **The organization's own policies are settings, not code.**
- **Nothing is pushed or deployed without Andrew's explicit go-ahead.**

---

## 2. How it started (11–12 November)

| Date | Milestone |
|---|---|
| 11 Nov | **Baseline built in one day:** attendance core with QR check-in, Officer Portal, roster, and Leadership Portal v1 with groups, goals, challenges and group-private photos. Then the One Army brand, phone-photo handling, installable app with a phone tab bar, pace and at-risk warnings, the Events page with mandatory events, excused absences and streaks, point requests with proof, profiles and directory. |
| 12 Nov | **Launch-readiness review** (`docs/launch-readiness.md`):<br>• fixed a critical check-in connection starvation: 110 simultaneous scans went from failing after 30 s to 53–76 ms;<br>• added a strict security policy, rate limits, consistent errors, an error boundary and database indexes;<br>• full backups with a restore check, and roster import;<br>• 0 accessibility violations.<br>**Verdict: ready for a hosted pilot.** Pushed to GitHub (`main`), with a hosting plan on the GitHub Student credit. |

**Starting point for the overhaul:** a correct and secure app, but visually plain, with dense code files, no web addresses for screens, and several features still on the wish list.

## 3. How it's going (15–17 November)

### 3.1 Phase 2: the overhaul (15 November), from `docs/fable-brief.md`
- **Design:** a design system (navy scoreboard look, design tokens, light and dark themes) and a shared UI kit; phone-first layouts with no sideways scrolling.
- **Structure:** real web addresses for every screen; the code split into feature folders.
- **Officer Portal:** reorganized into five sections, with in-app dialogs and toasts replacing browser pop-ups.
- **New features:** settings registry, Gladiator Dash, late check-ins, closed semesters, community (posts, polls, documents), notifications, private calendar links, audit history, officer overview, leadership history.

### 3.2 Phase 3: Andrew's requests (15–17 November), tracked in `docs/next-plan.md`

| # | Request | Status |
|---|---|---|
| 0 | Finish and tidy the overhaul | Done |
| 1 | Group tab: easy goals, easy logging, livelier activity | Done |
| 2 | Move missing points to My attendance | Done |
| 3 | Point bars for restricted events (Semi: 6 Service, 3 Brotherhood, 4 Leadership by a deadline) | Done |
| — | All Google Calendar events in the app; edit any event; assign points and a QR code | Done (came up during the work) |
| 4 | Leadership positions, Admin, what each position can do; Leadership Officer as a position; positions make officers | Done |
| 5 | Link Google Calendar with the app (automatic sync, Add to Google Calendar) | Done |
| 6 | Slack channel showing events that are happening (check-in stays QR-only) | **Not started**; needs a Slack webhook from Andrew |

### 3.3 Health check

| Measure | 12 Nov (on GitHub) | 17 Nov (local) |
|---|---|---|
| Backend tests | 73 | 129 (+2 real-data checks, +2 long photo suites run on demand) |
| Browser tests (desktop and phone, accessibility in light and dark) | 82 | 218 |
| Database migrations | V1–V12 | V1–V24 (all additive, backed up before each) |
| Server code | — | 64 Java files, ~6,600 lines |
| Screens | — | 81 TypeScript files, ~10,800 lines |
| Unpushed work | 0 | 25 commits on `feature/member-officer-completion` |

### 3.4 What went well
- **Requirements came from real use.** Each time Andrew tried something, the app moved toward how the organization actually works:
  - "I can't find the point requirement" became a section in the Create event form;
  - "events look set in stone" became a full Edit event form;
  - "the grant buttons are pointless" made positions the only way to make officers.
- **Real data, early.** The Google Calendar import was checked against the real One Army calendar (195 of 197 events identical; the other 2 are private events), which caught a split-series naming rule the tests alone wouldn't have.
- **Safety held up.** Every database change was additive, backed up and restore-checked first. Nothing was lost, and nothing was pushed or deployed without permission.
- **Policy stays with the organization.** Things the organization hadn't decided became settings or switches with safe defaults, so no work was blocked waiting on decisions.

### 3.5 What didn't go well, and what we learned

| Issue | Effect | Lesson or fix |
|---|---|---|
| The running app is a packaged build, so changes only show after a restart | Andrew twice couldn't see a finished feature | `scripts/restart.ps1`; every change summary now ends with the restart step |
| One long-lived branch with 25 local commits | Large single review; everything depends on one laptop | Push branches often and merge through small pull requests (§5.1) |
| Slow test suite: each backend test group starts its own database (~1 minute); photo suites ~20 minutes | Verification loops of 10–25 minutes; the photo suites are now skipped by default | Share one test database; run the photo suites nightly in CI (§5.2) |
| Accessibility sweeps time out when both suites share one machine | Recurring false failures that need a manual rerun | Run them on their own or with a longer timeout (§5.2) |
| No continuous integration and no second reviewer | Quality depends on discipline, not process | GitHub Actions on every pull request (free minutes) |
| Browser tests use mocked server data | A server and screen mismatch could slip past them | A small real-server smoke suite (§5.2) |
| Testers can't reach the app | No outside feedback yet | Hosting is the critical path (§4) |
| Docs grew to 26 files | Hard to know where to start | A docs index, and a release report per push (§5.3) |

## 4. Where it's going

### 4.1 Now: this week
1. **Push the branch to GitHub** (private repository) and open a pull request into `main` that carries `docs/CHANGE-REPORT.md`. *(Needs Andrew's go-ahead; that was asked as part of this report.)*
2. **Restart the app locally and set up the roles:** use **Make me Admin**, give officers their positions, and review Settings > What each position can do.
3. **Connect the Google Calendar sync** with the calendar's **secret** iCal address, so private events come through too.
4. **Assign points to this semester's events** that should earn them (Officer Portal > Events > Calendar only > Assign points).

### 4.2 Next: pilot (about 2 weeks)
The critical path is hosting. Until the app has a public HTTPS address, nobody else can use it.

1. **Code prep for hosting** (engineering, about one session, no accounts needed): Dockerfile and `heroku.yml`, the database address conversion, sessions stored in Postgres (Heroku restarts daily), JVM sized for 512 MB, and a first-officer bootstrap from an environment setting. All of this is already specified in `docs/hosting-plan.md`.
2. **Accounts** (Andrew): Heroku with the student credit ($12 of $13 a month, enforced by `scripts/heroku-cost-check.ps1`). Google sign-in redirect for the hosted address, test users, privacy notice.
3. **Pilot with about 10 people** (officers first): sign-in, real QR check-in at an event, add to home screen, phone photo upload, calendar subscription.
4. **Feedback loop:** a short form or a Slack thread. Triage weekly into fix now, next release or later.

### 4.3 Then: launch to all members (after the pilot)
- Roster import of all ~106 members; publish the Google sign-in (leave testing mode).
- **Slack (item 6):** post when check-in opens and optional reminders, never the link or QR code.
- **Monitoring:** a free uptime check and a named person who reads the error log weekly.
- **Monthly operations:** the cost check, a backup restore check, dependency updates.

### 4.4 Later: candidates, not commitments
- Alternative challenge scoring (group totals) and weekly challenge summaries.
- An end-of-semester report for officers (exports already exist).
- Reviewing the position switches each semester as officers change.
- **Not planned:** chat, payments, public profiles, push notifications before hosting, a two-way Google sync.

## 5. How the project can be improved

### 5.1 Process
- **Smaller, frequent releases.** One pull request per feature into `main`, a tag per release, and a short release note (this change report is the template).
- **Continuous integration** on GitHub Actions: typecheck, build, backend tests (without the photo suites) and browser tests on every pull request; the photo suites nightly. This fits in the free minutes for private repositories.
- **Definition of done**, written down:
  - tests added and passing;
  - docs updated;
  - privacy rule stated;
  - migration backed up and restore-checked;
  - the restart step given to the user;
  - screenshots for anything visible.
- **A decision log.** Organization decisions (late credit, approval thresholds, the switch table) recorded with date and owner. Today they're spread across `next-plan.md` and settings.

### 5.2 Engineering
- **Test speed:** share one embedded Postgres across backend test groups, which should bring the suite from ~15 minutes to ~3. Run the accessibility sweeps on their own or with a longer timeout.
- **Real-server smoke tests:** sign-in (with a test identity provider), check-in, an officer correction and the calendar sync against a fixture file. This catches server and screen mismatches the mocked browser tests can't.
- **Code consistency:** about 24 very long one-line methods remain in older Java files (`ApiController`, `OfficerController`, `RosterController`, `EventService`). Reformat them, with no behavior change, as was done for the screens.
- **Bundle size** (~500 KB): load the Officer Portal and Leadership Portal separately, so members on phones download less.
- **Observability once hosted:** structured server logs, and an error count on the officer overview.
- **Security:** monthly `npm audit` and Maven dependency checks; rotate the Google client secret if it's ever exposed. The calendar sync's address rules (Google only, no redirects) should stay covered by tests.

### 5.3 Product and documentation
- **Officer handbook:** one page per position, covering what you can do and how (create an event, assign points, decide requests, publish a weekly challenge).
- **Docs index:** `docs/README.md` sorted into "start here", feature docs, operations and history.
- **Onboarding for new Admins.** This is a student organization and officers change every year: Admin handover, the per-semester position review, and who holds which account.

### 5.4 Sustainability: the biggest long-term risk
The app depends on one person's laptop, accounts and knowledge. Before launch:
- **The code lives on GitHub,** in pushed branches and merged pull requests, not only locally.
- **Account ownership is written down:** Google Cloud project, Heroku, GitHub and Slack. Ideally the organization has a shared account it controls.
- **Hosting has an end date.** The credit lasts 24 months. A month-23 decision (pay, move or shut down) is already in the hosting plan; put it in the officers' calendar too.
- **A successor Admin is named each spring,** with the handbook above.

## 6. Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Laptop loss or failure before pushing | Low | High: 25 commits lost | Push now; push after each feature |
| Hosting delays push the pilot back | Medium | Medium | Code prep needs no accounts and can start now |
| Officers find the switches confusing | Medium | Low | Safe defaults, the handbook, Settings explains each switch |
| Calendar sync uses the public address | Medium | Low: private events marked cancelled | The screen warns; use the secret address; cancelled events are restored when the address is fixed |
| Photos grow the database toward 1 GB | Low | Medium | Storage meter on the overview; optional photo retention setting; ~200–300 KB per photo |
| Single maintainer leaves | High over 2 years | High | §5.4 sustainability actions |
| Test suite too slow, so it gets skipped | Medium | Medium | CI and the test-speed work in §5.2 |

## 7. Decisions needed from Andrew

1. **Push:** OK to push `feature/member-officer-completion` to the private GitHub repository and open a pull request into `main`?
2. **Hosting:** start the hosting code prep now (no accounts or cost involved)?
3. **Slack (item 6):** which channel, and "open now" posts only, or reminders too?
4. **Pilot group:** which roughly 10 people, and which event to pilot check-in at?
5. **Policy defaults still open:** late check-in credit, sign-out after 30 minutes, amendment vote threshold (67%), photo retention. Confirm or change them in Settings.
