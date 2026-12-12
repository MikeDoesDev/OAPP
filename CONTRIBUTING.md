# Contributing to One Army Points

Thanks for helping. This page is everything you need to make your first pull request: what the app is, how to run
it, how work is organized, what "done" means, and the rules that keep members' data safe.

## What the app is

One Army Points is the points and attendance app for One Army. Members check in to events with a QR code, see their
Service, Brotherhood and Leadership points, request points they missed, set weekly goals with their group, and find
each other in People. Officers run events, decide requests and manage the roster from the Officer Portal.

- **Server:** Java 21, Spring Boot 4, plain JDBC, Flyway migrations, PostgreSQL. Code in `backend/`, one package per
  feature (`org.orgpoints.events`, `org.orgpoints.points`, ...), shared code in `platform`.
- **Screens:** React 19 and TypeScript, built with Vite. Code in `frontend/src/`, one folder per feature
  (`features/events`, `features/group`, ...), shared pieces in `app/`, `components/` and `lib/`.
- **One Docker image** serves both. `main` deploys to production automatically once CI passes, so **every merge is a
  release to real members.**

How a request flows, sessions, settings and permissions: [docs/guide/architecture.md](docs/guide/architecture.md).
Every other page: [docs/README.md](docs/README.md).

## Who does what

| Who | Does |
|---|---|
| **Mike** (owner) | reviews and **merges every pull request**; holds every account and secret (Render, Supabase, Google, Slack) |
| **Contributors** | pick up an issue, build it on a branch in their fork, open a pull request |

Contributors get **GitHub access only**. You won't need, and won't be given, access to the hosting, the database,
Google or Slack: everything runs locally against your own database, and the browser tests use a mocked server.

## Run it locally

You need JDK 21, Maven, Node 22.12 or newer, and Docker (for PostgreSQL 17). The steps are in the
[README](README.md#run-it-locally). Two notes for contributors:

- **Google sign-in** needs an OAuth client of your own: create one in your own Google Cloud project and put its ID
  and secret in `.env`. Never use or ask for the production credentials.
- The `scripts/*.ps1` helpers are PowerShell. On macOS or Linux, follow "Without the scripts" in the README, or run
  `pwsh` if you have it.

Most screen work doesn't need the server at all: the browser tests run every screen against a mocked API.

## Tests

| Suite | Command | Needs |
|---|---|---|
| Backend | `cd backend && mvn -B test` | nothing else (embedded PostgreSQL) |
| Frontend | `cd frontend && npm ci && npm test && npm run build` | Node |
| Browser | `cd frontend && npx playwright install chromium && npx playwright test` | Node |

CI runs all of them on every pull request, plus the Docker build and a migration check. What each suite covers:
[docs/guide/testing.md](docs/guide/testing.md).

## How work is organized

The full rules are in section 2 of [docs/delivery-plan.md](docs/delivery-plan.md). The short version:

1. **Pick an issue.** Start with one labelled [`good first issue`](https://github.com/MikeDoesDev/OAPP/labels/good%20first%20issue).
   Comment on it to say you're taking it, so two people don't build the same thing. For anything not in an issue,
   open one first and wait for Mike's go-ahead: some features need officers to decide a rule first.
2. **One issue, one branch, one pull request.** Fork the repo, then branch from the latest `main`:
   `<kind>/<short-name>`, lower-case and hyphenated. Kinds: `feat/`, `fix/`, `design/`, `docs/`, `test/`,
   `refactor/`, `perf/`, `ci/`, `ops/`. Example: `fix/ipad-startup-images`.
3. **Keep it small.** A pull request someone can review in under 30 minutes. If it grows, split it into parts that
   each work on their own. Anything else you notice goes under *Found, not fixed* in the pull request, not into it.
4. **Commits** are present tense and plain, in the repo's style: "Add iPad startup images", "Fix the empty state on
   Group".
5. **Open the pull request** into `main` when it's finished, using the template (section 4 of the delivery plan,
   which includes the deploy checklist). Add one line to `CHANGELOG.md` under **Unreleased**, saying what changes
   for members or officers.
6. **Review fixes** are new commits on the same branch. Keep the branch up to date with `main` by merging `main`
   into it (not with GitHub's "Update branch" button).
7. **Mike merges.** He uses "Create a merge commit". A pull request with a database migration waits until he has
   taken a backup.

CI for a first-time contributor's pull request starts once Mike approves the run; that's GitHub's protection, not a
problem with your branch. Labels (`what-changed:`, `area:`) are set for you.

## Definition of Done

A pull request is ready when:

- [ ] The backend, frontend and browser suites pass locally, and the test count didn't drop.
- [ ] New behavior has tests at the right level: Java tests for rules and permissions (including "someone without
      permission gets 403"), Playwright for screens, unit tests for pure logic.
- [ ] Screens work on a 320 px phone and on desktop, in light and dark, with 44 px tap targets, labelled controls,
      visible focus and reduced motion respected. New screens join the accessibility scan (`e2e/a11y.spec.ts`).
- [ ] The feature's page in `docs/guide/` is updated, and `CHANGELOG.md` has its line.
- [ ] The pull request body is complete, with the deploy checklist filled in.
- [ ] CI is green after updating from the latest `main`.

## Code style

- **Simple, neat, thorough.** The simplest design that fully does the job, done completely, and clean both on
  screen (spacing, type and wording consistent with the screens around it) and in the code (small, well-named
  pieces, no dead code, no leftover debugging).
- **Match the file you're in.** Some older Java files use a dense one-line style; don't reformat code you aren't
  otherwise changing. New files follow `NotificationService.java` and `SlackLinks.java`.
- **Screens use the design system**: the spacing and color tokens and the `Card`, `SectionHeader`, `Row` and
  `Button` pieces ([docs/guide/design-system.md](docs/guide/design-system.md)). No one-off colors or sizes.
- **Migrations** are additive only (new tables, new nullable columns, new columns with defaults), named with the
  next free number on `main`, and never edited once on `main`: production has already run them.
- **Anything risky goes behind a setting** whose default is off, so a merge can't surprise members.

## Privacy and safety rules

The repository is **public**, and the app holds real members' data. These rules are not negotiable:

- **No secrets, `.env` files, backups, database URLs or member data** in code, commits, issues, pull requests or
  screenshots. Use made-up names in tests and screenshots.
- **Every endpoint checks permissions on the server** with the existing `MemberAccess` and `Positions` checks. Every
  write is CSRF-protected and rate-limited by the existing filter. Officer actions that change data or export member
  data are written to the audit log (`AuditLog.record`).
- **Members are never ranked against each other**; groups may be ([decision D14](docs/decisions.md)).
- **Alumni never receive points data** of any kind (D6d).
- **Email, phone and Venmo or Zelle** show only to their owner unless the owner shares them (D18). Proof photos show
  only to the requester and officers. Goals marked "Only me" never leave their owner.
- If a change affects what anyone can see, the public privacy notice at `/privacy` must stay true
  ([docs/guide/privacy-notice.md](docs/guide/privacy-notice.md)).

**Found a security problem?** Don't open a public issue or pull request about it. Tell Mike privately first.

## Questions

Ask on the issue you're working on. Organizational rules (how many points something is worth, who can see what) are
decided by One Army's officers, not in code review; [docs/decisions.md](docs/decisions.md) lists the ones made so
far.
