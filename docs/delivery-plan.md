# Delivery plan: making One Army Points better (December 2026)

Owner: the lead engineer (a Claude thread). Decisions: Mike. Work: one Claude cloud thread per task.

This plan turns the improvement list into tasks that can each ship on their own. Every task has its own branch, its own
thread and its own pull request, and each one reaches `main` within days, not weeks. It also adapts the
`/deploy-checklist` method to this app. **Merging to `main` deploys to production automatically once CI passes**, so every merge is a
deploy and gets the deploy checklist.

---

## 1. Where things stand (checked 7 December 2026)

| Area | Fact | Source |
|---|---|---|
| Production | **Live** on Render's free web service plus a Supabase free database. **`main` deploys automatically once CI passes** (since T1, 7 Dec; Render Auto-Deploy "After CI checks pass"). | `docs/guide/deploy-render.md`, `render.yaml` |
| Host limits | Render free sleeps after 15 idle minutes, has about 0.1 CPU and 512 MB, and 750 free hours a month. Supabase free has 500 MB, pauses after a week without activity, and has **no automatic backups**. | `docs/deploy-render.md` |
| Heroku | Fully prepared ($12/month on the Student credit) but **not in use**, saved for later. | `docs/hosting-plan.md` |
| Latest work | Finance reimbursements (migrations V40 and V41), the Navy & Gold palette, card redesigns and "request points right from the event" reached `main` on 7 Dec (19:40–21:40 UTC). Production serves exactly that build (`index-Cc3q69Ov.js`), and `/api/health` plus `/api/health/database` answer 200 in about 0.3 s. | checked 7 Dec |
| Backend | Java 21 and Spring Boot 4, plain JDBC, Flyway. 89 classes in **one package** (`org.orgpoints`), about 9,700 lines, 227 endpoints. | |
| Backend tests | **273 tests, 0 failures, 2 skipped on purpose, about 1 min 50 s.** They need no Docker (embedded PostgreSQL 17). | run on 7 Dec |
| Frontend | React 19, Vite 7, Tailwind 4, about 16,300 lines. **3 unit-test files (9 tests).** 62 Playwright spec files that run against mocked APIs, at desktop and phone size. | |
| Bundle | Main script **536 KB (160 KB gzipped)**, up from 373 KB (111 KB) at the 12 November launch review. The build warns it is over 500 KB. | `npm run build` |
| Polling | 97 live queries: **4 every 5 s, 44 every 15 s, 49 load once**. | `useLiveQuery` calls |
| CI | **None.** No `.github/workflows`. Tests run only when someone remembers. | |
| Repository | `MikeDoesDev/OAPP` is **public, on purpose** (Mike, 7 Dec), which makes GitHub Actions free and unlimited. The docs still call it "private `MikeDoesDev/dashbOArd`" (T2 fixes that). | GitHub API |
| Notifications | In-app only (bell plus per-type preferences). No push, email or Slack. | `docs/notifications.md` |
| Feature switches | `Settings.java`: add a `Definition`, and it appears on the officer Settings screen, is validated and audited. **No migration needed.** Every new risky behavior uses this. | `Settings.java` |

---

## 2. How we work (every thread follows this)

### 2.1 The rule
> **One branch per change that could ship on its own, kept small and merged quickly.** A branch that lives for weeks
> drifts away from `main`, and merging it back gets painful.

What that means in practice:
- **One task = one thread = one branch = one pull request.** Nothing else rides along. If you notice something else
  that needs fixing, list it in the PR under *Found, not fixed*. The lead turns it into a task if it matters.
- **Small.** Aim for a PR that one person can review in under 30 minutes. If a task grows past that, split it into
  parts that each work on their own (the spec says where, as with Web Push).
- **Quick.** A branch should be merged within **3 working days** of its first commit. If it can't be, tell the lead.
- **Always cut from the latest `main`**, and update from `main` again before merging.

### 2.2 Branch names
`<kind>/<short-name>`, lower-case and hyphenated. Kinds: `ci/`, `docs/`, `refactor/`, `test/`, `perf/`, `feat/`,
`fix/`, `ops/`. Each task below fixes its branch name; **Mike has approved every name in this plan.** Cloud threads may
be assigned a `claude/...` branch by their environment. For these tasks, use the plan's name instead.

### 2.2a Names that tie everything together
Every task has **one ID** (`T1`, `T6` …; follow-ups add a letter: `T1a`), used everywhere, so a thread, its branch,
its pull request and its row on the tracking board are always easy to match:

| Thing | Pattern | Example |
|---|---|---|
| Thread title | `OAPP · <ID> · <branch> · <what it does>` | `OAPP · T6 · refactor/frontend-split · Split the largest screens` |
| Thread tags | `oapp`, the wave (`wave-1` … `wave-5`), and `done` once merged; the lead's thread is `lead` | `oapp`, `wave-2` |
| Branch | `<kind>/<short-name>` (2.2) | `refactor/frontend-split` |
| Pull request title | `<ID>: <what it does>` | `T6: Split the largest screens` |
| Deploy checklist heading | `Deploy checklist: <ID> <title>` | `Deploy checklist: T6 Split the largest screens` |
| Changelog line | `<what changed for people> (<ID>, #<PR>)` | `Officers download attendance as CSV (T11, #14)` |
| Labels and milestone | Automatic: `what-changed:` (feature, fix, performance, docs, chore, migration) and `area:` (the main part of the app, or whole app). `who-needed:` is automatic too: engineer while it's a draft, lead once it's ready, removed on merge; after review the lead moves it to Mike or back to engineer, and sets officers by hand when a decision is waiting. The lead fixes an `area:` that's wrong and sets the milestone `Wave <N>` | `what-changed: ✨ feature`, `area: 💰 finance`, `who-needed: 🔎 lead`, Wave 3 |

The lead names and tags each thread when it starts, and adds `done` when its pull request is merged.

### 2.3 Commits
- Present tense and plain, in the repo's existing style ("Add V42 push subscriptions", "Officers download attendance as CSV").
- Each commit builds and passes tests on its own where practical.
- No model names in commits, code or PRs. Use the attribution lines the thread's environment provides.

### 2.4 Pull requests
**One task, one pull request, opened when the work is finished** (Mike, 8 Dec). Commit and push to your branch as
you go; the pushed branch is how the lead follows along.
1. When the Definition of Done (2.6) is met, open **one PR into `main`**, ready for review:
   `gh api repos/MikeDoesDev/OAPP/pulls -f title="<title>" -f head=<branch> -f base=main -F body=@<body file>`
2. Fill in the PR body using the template in section 4 (it holds the deploy checklist).
3. **Review changes go on the same branch.** Push new commits; the PR updates by itself. Never open a second PR for
   the same task. A **draft PR** is only for a task that will take more than a day, or when you want the lead's
   early feedback; mark it ready with `gh api -X POST repos/MikeDoesDev/OAPP/pulls/<n>/ccr/ready_for_review`.
4. **Never merge your own PR, and never push to `main`.** The lead reviews, runs the deploy checklist and tells Mike
   "ready"; **Mike presses Merge** (the lead's session is not allowed to write to `main`); the lead then checks
   production. **Any PR with a migration waits for Mike's backup first.** Merge method: **Create a merge commit**
   (matches the history: "Merge X into main"). The branch is deleted automatically afterwards.

The lead's own way of working, and the handoff between leads, is in [lead-playbook.md](lead-playbook.md).

### 2.5 Shared rules that prevent collisions
- **Simple, neat, thorough.** Mike's standard for every task: the simplest design that fully meets the spec, done
  correctly and completely, and clean to look at, both in the app (consistent spacing, type and wording with the
  screens around it, light and dark themes) and in the code (small, well-named pieces, no dead code, no leftover
  debugging). If a spec seems to need something complicated, say so in the PR and propose the simpler version.
- **Database migrations.** Name a new migration with the **next free number on `main`** when you open the PR. If `main`
  gains a migration before you merge, renumber yours. **Never edit a migration that is already on `main`**: production
  has run it, and Flyway refuses to start when its checksum changes. Migrations are **additive only** (new tables, new
  nullable columns, new columns with defaults), so the previous release still runs if we roll back. Start the file
  with the same kind of comment as `V40__reimbursements.sql`.
- **Feature switches.** Anything that changes what members or officers see in a way that could go wrong goes behind a
  `Settings` definition whose default is the cautious option. Where it can, a feature **hides itself when its
  configuration (environment variables) is missing**, so a merge without the setting never breaks the app.
- **Secrets.** Never in code, docs, commits, PRs or chat. New ones are environment variables that Mike sets in Render.
  The repository is public.
- **Code style.** Match the file you are in. Several older Java files are written in dense one-line style. Don't
  reformat code you aren't otherwise changing (it hides the real diff). New files follow the readable style of
  `NotificationService.java` and `SlackLinks.java`.
- **Member privacy rules still apply** (from `docs/launch-readiness.md` and `docs/decisions.md`): email, phone and Venmo
  or Zelle are shown only to their owner unless the owner shares them (D18); proof photos only to the requester and officers; **alumni never receive
  points data of any kind (D6d)**; **no member rankings (D14)**.
- **Every endpoint enforces permissions on the server**, using the existing `MemberAccess` and `Positions` checks. Every
  write is CSRF-protected and rate-limited by the existing filter. Every officer action that changes data or exports
  member data is written to the audit log (`AuditLog.record`).
- **Accessibility**: 44 px tap targets, labelled controls, visible focus, reduced motion respected, light and dark
  themes. New screens join the axe scan (`e2e/a11y.spec.ts` or `e2e/completion-a11y.spec.ts`).

### 2.6 Definition of Done (every task)
- [ ] Backend: `cd backend && mvn -B test`, all green, and the test count did not drop.
- [ ] Frontend: `cd frontend && npm ci && npm test && npm run build`, all green.
- [ ] Browser: `cd frontend && npx playwright test --workers=4 --trace off`, all green, desktop and phone.
      In a Claude cloud container, Playwright's pinned version may not match the pre-installed browser. If launch fails
      with "Executable doesn't exist", use a config **outside the repo** that sets
      `launchOptions: {executablePath: '/opt/pw-browsers/chromium'}`. Don't commit it, and don't run `playwright install`.
- [ ] New behavior has tests at the right level: Java tests for rules and permissions (including "someone without
      permission gets 403"), Playwright for screens, unit tests for pure logic.
- [ ] Docs updated (the feature's guide page, plus a line in `CHANGELOG.md` once T2 has created it).
- [ ] PR body complete, deploy checklist filled in, *Found, not fixed* listed.
- [ ] Once CI exists (T1), **CI is green on the branch after updating it from the latest `main`**.

---

## 3. Deploy checklist (from `/deploy-checklist`, adapted to this app)

`main` auto-deploys to production on Render once CI passes, so **merging is deploying**. There is no staging server (the free plan
would cost hours we need for production), so **CI plus feature switches plus a production smoke test** take its place.
Copy this into every PR body and tick it as you go. The lead checks it before merge.

```markdown
## Deploy checklist: <task id and title>
**Branch:** <branch> | **Migration:** none / V<nn> | **New env vars:** none / <names> | **Switch:** none / <setting key>

### Pre-merge (= pre-deploy)
- [ ] CI green on this branch after updating from the latest main (backend, frontend, e2e, docker, migrations)
- [ ] Lead review done; every finding fixed or answered
- [ ] No known critical bugs; anything open is listed under "Found, not fixed"
- [ ] Migration (if any): additive only; next free number; never edits an existing file; CI ran it on a fresh database
- [ ] Backup (only with a migration): Mike ran `scripts/backup.ps1` against Supabase within 24 hours before merge
- [ ] New env vars (if any): set in Render BEFORE merge; the app starts and hides the feature when they are missing
- [ ] Feature switch (if any): default is the cautious option (off); listed on the Settings screen
- [ ] Rollback plan written below (and, with a migration, confirmed that the previous release runs on the new schema)
- [ ] Officers told in advance if what they see changes

### Deploy (merge)
- [ ] Not within 2 hours before an event with check-in (look at Events first)
- [ ] Merge with "Create a merge commit"; Render build succeeds and the deploy shows Live
- [ ] With a migration: the Render log shows "Successfully applied 1 migration ... now at version v<nn>"
- [ ] Smoke test on production (5 minutes, signed in): Progress, Events, an event page, Officer Portal, and the
      changed feature. `GET /api/health/database` answers 200
- [ ] Render logs watched for 15 minutes: no new ERROR lines

### Post-deploy
- [ ] Switch turned on (if any): officers first, members after a day of no problems
- [ ] CHANGELOG.md entry; tracking board in docs/delivery-plan.md updated
- [ ] Members/officers told what's new (if they can see it)
- [ ] Branch deleted

### Rollback triggers (decided now, not during an incident)
- Any check-in fails that should succeed (highest priority: check-in is the app's core)
- Sign-in fails, or any main screen shows "Something went wrong" for a signed-in member
- Anyone's points change without an officer action
- Render health check fails or the service restarts in a loop
- More than 3 new ERROR lines tied to the change within 15 minutes

### Rollback plan
<what to do; default below>
```

**Default rollback.** (1) Turn the feature switch off if there is one; that is instant and needs no deploy. (2) Otherwise
use Render dashboard → service → **Deploys** → the previous deploy → **Rollback**, which takes about a minute and
doesn't rebuild. (3) Open a PR that reverts the merge (`git revert -m 1 <merge sha>`) so the next automatic deploy
doesn't bring the problem back. If Render paused auto-deploy during the rollback, turn it back on once the revert is
merged. (4) **Never roll back a migration.** Migrations are additive, so the previous release runs on the new schema.

---

## 4. PR body template

```markdown
## What and why
<two or three sentences: what changes for members/officers and why it is worth it>

## What changed
- <file or area>: <what changed and why>

## How it was tested
- Backend: <n> tests, <n> new · Frontend unit: <n> · Browser: <n> (desktop + phone) · Manual: <what>

## Screenshots
<phone and desktop, light and dark, for any visible change>

<deploy checklist from section 3>

## Found, not fixed
- <anything outside scope, or "nothing">
```

---

## 5. The order of work

Tasks run in **waves**. Inside a wave, threads run at the same time because they touch different files. A wave starts
when the tasks it depends on are **merged** (not just finished). The lead tells Mike when to start each thread.

| Wave | ID | Task | Branch | Where | Depends on | Size |
|---|---|---|---|---|---|---|
| 0 | S0 | Get the finished finance/palette/cards work onto `main` | already on `main` | Mike | backup | **done** |
| 0 | S1 | This plan | `docs/delivery-plan` | lead | none | **merged** |
| 1 | T1 | Automatic testing on GitHub (CI) | `ci/github-actions` | cloud | S0 | S |
| 1 | T2 | One set of current docs | `docs/consolidate` | cloud | S0 | M |
| 1 | T3 | Officer decision sheet | `docs/officer-decisions` | cloud | S0 | S |
| 1 | T4 | Privacy notice page | `feat/privacy-notice` | cloud | S0 | S |
| 1 | M1 | Hosting housekeeping (Mike's account steps) | none | Mike | none | S |
| 2 | T5 | Backend into feature packages | `refactor/backend-packages` | cloud | T1 | M |
| 2 | T6 | Split the largest screens | `refactor/frontend-split` | cloud | T1 | M |
| 2 | T7 | Unit tests for points, pace and dates | `test/frontend-unit` | cloud | T1 | S–M |
| 3 | T8 | Lighter app: less polling, smaller first load | `perf/lighter-app` | cloud | T6 | M |
| 3 | T9 | Web Push, part 1: devices and a test notification | `feat/web-push` | cloud | T5, M2 | M |
| 3 | T10 | Rotating QR codes | `feat/rotating-qr` | cloud | T5, T6 | M |
| 3 | T11 | Officer CSV exports | `feat/csv-exports` | cloud | T5, T6 | S–M |
| 4 | T12 | Web Push, part 2: real notifications and reminders | `feat/push-reminders` | cloud | T9 | M |
| 4 | T13 | Google Sheets export | `feat/sheets-export` | cloud | T5, M3 | M |
| 4 | T14 | Offline check-in queue | `feat/offline-checkin` | cloud | T10 | M |
| 4 | T15 | Semester recap and share card | `feat/semester-recap` | cloud | T5, T6 | M |
| 3 | T8a | Faster repeat visits and fewer officer refreshes | `perf/cache-and-counts` | cloud | T8 | S |
| 4 | T18 | Clean-up of old receipts and payout details | `feat/receipt-cleanup` | cloud | T5 | S |
| 5 | T19–T27 | Feels like a real app (see [plan-wave-5.md](plan-wave-5.md)) | see that plan | cloud | Waves 3–4 | S–M each |
| 6 | T28–T33 | Group and goals (see [plan-wave-6.md](plan-wave-6.md)) | see that plan | cloud | Wave 5 (T20, T24, T26) | S–M each |
| 7 | T35–T38, T12, T14 | Reach and reliability (see [plan-wave-7.md](plan-wave-7.md)) | see that plan | cloud | Wave 6 | S–M each |
| 8 | T40–T48 | Weekly goals, group challenges and polish (see [plan-wave-8.md](plan-wave-8.md)) | see that plan | cloud | Wave 7 | S–M each |
| 7 | T16 | Live attendance without polling (SSE) | `feat/live-updates` | cloud | T8, only if needed (parked) | M |
| 7 | T17 | Slack direct messages | `feat/slack-dm` | cloud | T12, Mike has a Slack app | M |

S is about one session, M is one or two.

**Why this order:**
- **CI first (T1)**: every later branch gets checked automatically before it deploys to production.
- **Docs early (T2)**: later tasks update docs, so the new layout must exist before they start.
- **The two big moves next, alone in their halves of the code (T5 backend, T6 frontend)**: moving files clashes with
  any other branch touching those files. Doing them before the features means features are built in the new layout,
  with no painful merges. T5 touches only Java and T6 only screens, so they can run together. T7 only adds test files.
- **Features after that**, four at a time at most, grouped so they touch different files.
- **Dependencies inside features**: Web Push comes in two parts (T9 then T12); offline check-in (T14) builds on the
  check-in changes of rotating QR (T10).
- **Wave 5 makes it feel like a phone app** (Mike, 8 Dec): its own plan, [plan-wave-5.md](plan-wave-5.md), with the
  order of work and the lead's view on each idea.
- **Wave 6 is group and goals** (Mike, 8 Dec): challenge totals, goal units, quieter reactions, the teammate strip
  and the semester tracker, in its own plan, [plan-wave-6.md](plan-wave-6.md).
- **Wave 7 is conditional**: T16 only if the pilot shows that faster polling isn't enough; T17 only if the
  organization's Slack can install an app.

At most **four threads** run at once, so reviews keep pace with the work.

---

## 6. Step 0 (before any thread starts)

### S0: get the finished work onto `main`: done 7 December
The finance reimbursements (V40 and V41), Navy & Gold, card redesigns and "request points right from the event" reached
`main` on 7 Dec between 19:40 and 21:40 UTC. The lead verified that exact commit (`d05d6fa`): backend 273 tests green
(2 skipped by design); frontend unit tests, type check and build green; browser suite **465 passed, 21 skipped by
design**, desktop and phone. Production serves that same build, and both health checks answer 200. Mike took a
Supabase backup the same evening (it counts as the week's M1b backup).

### S1: this plan
Branch `docs/delivery-plan`, one new file. Merged 7 Dec.

### Environments
Threads can use any cloud environment with package-manager access (the Default works). The lead's session uses the
personal environment **OAPP**, which also allows `one-army-points.onrender.com`, so it can check production health after each merge.

---

## 7. Mike's own steps (no thread needed)

| ID | When | Step | Why |
|---|---|---|---|
| M1a | **Done** (Mike confirmed 7 Dec) | An **UptimeRobot** (free) HTTP monitor checks `https://<service>.onrender.com/api/health/database` **every 5 minutes**, with alerts to your email. | Keeps the free server awake (744 hours in a 31-day month fits the 750 free hours) and Supabase active. It is also your outage alarm. **Push reminders (T12) and the nightly Sheets export (T13) only run while the server is awake.** |
| M1b | Now, then weekly | Back up Supabase with `scripts/backup.ps1`; keep the files off the repo. | Supabase free has no automatic backups. Never upload backups to GitHub (the repo is public). |
| M1c | **Now** (part 1), after T1 merges (part 2) | GitHub → Settings → Rules → Rulesets → New branch ruleset `Protect main`: Active; bypass **Repository admin, for pull requests only**; target the default branch; **Restrict deletions**, **Block force pushes**, **Require a pull request** (0 approvals; allowed merge method: Merge only); *not* Require linear history. Settings → General: **Automatically delete head branches**. Part 2, after T1: **Require status checks** `backend`, `frontend`, `e2e`, `docker`, `migrations` with **Require branches to be up to date**. (The lead's GitHub access can't change repository settings.) | Nothing reaches production without a pull request, and later without green CI. |
| M1d | After T1 merges | Render → service → Settings → **Auto-Deploy: "After CI checks pass"** (T1 also sets `autoDeployTrigger: checksPass` in `render.yaml`). | A red build never deploys. |
| M2 | Before T9 merges | Put the three Web Push keys T9 generates into Render's environment (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`). | Push needs a key pair; the private key is a secret. |
| M3 | Before T13 starts | Create a Google Cloud service account and a new export spreadsheet, and share the sheet with the service account (T13 gives exact clicks). | The app writes to Sheets as that account. |
| M4 | After T4 merges, before inviting everyone | Google Auth Platform → Branding: privacy policy link = `https://<service>/privacy`; publish the app when moving past test users. | Google requires it; members see no "unverified app" warning. |
| M5 | After T3 merges | Take the decision sheet to the officers; record answers. | Several rules are still placeholders. |

---

## 8. Task specs

Each spec has: **Why** (the problem), **How it makes the app better**, **What changes and why**, **Spec**, **Out of
scope**, **Tests**, **Done when**. Threads read their section in full before starting.

---

### T1: Automatic testing on GitHub (CI) · `ci/github-actions`

**Why.** Nothing runs the 273 backend tests, the unit tests, the type check or the 62 browser specs automatically, and
every merge to `main` goes straight to production. One forgotten test run can break check-in in front of 100 members.

**How it makes the app better.** Every PR and every push to `main` is checked in about 10 minutes. Broken code can't
reach production once Mike turns on branch protection (M1c) and Render's "after CI checks pass" (M1d). It also catches
the two mistakes that would take production down at startup: two migrations with the same number, and an edited
migration.

**What changes and why.**
- New `.github/workflows/ci.yml`: runs every check on PRs and on `main`.
- `render.yaml`: `autoDeployTrigger: checksPass`, so Render waits for green CI before deploying.
- `README.md` *Tests* section: say CI runs everything and how to read the results.

**Spec.**
- Triggers: `pull_request` (to `main`), `push` (to `main`), `workflow_dispatch`. `concurrency: ci-${{ github.ref }}`
  with `cancel-in-progress: true` for PRs. `permissions: contents: read`.
- Jobs (exact names, since branch protection refers to them):
  1. **`backend`**: ubuntu-latest, `actions/setup-java@v4` (temurin 21, `cache: maven`), `mvn -B test` in `backend/`.
     On failure, upload `backend/target/surefire-reports` as an artifact (7-day retention).
  2. **`frontend`**: `actions/setup-node@v4` (Node 24, matching the Dockerfile; `cache: npm`,
     `cache-dependency-path: frontend/package-lock.json`), then `npm ci`, `npm test`, `npm run build` (includes `tsc --noEmit`).
  3. **`e2e`**: Node 24, `npm ci`, `npx playwright install --with-deps chromium` (on GitHub's runner the pinned version
     installs its own matching browser), then `npx playwright test --workers=2 --trace off`. Also run the extra
     configs that exist (`e2e/notifications.config.ts`; work out how `e2e/offline-shell.check.ts` is meant to run, and
     run it or document why not). On failure upload `playwright-report/` and `test-results/` (7 days).
  4. **`docker`**: `docker build .` (no push). This is exactly what Render builds, so a broken Dockerfile or a frontend
     build that only fails in Alpine is caught.
  5. **`migrations`**: a short shell step with two guards. (a) No two files in
     `backend/src/main/resources/db/migration` share a version number. (b) On PRs, `git diff --name-status
     origin/main...HEAD -- backend/src/main/resources/db/migration` shows only `A` (added) entries; any `M`, `D` or
     `R` fails with "Never edit a migration that is already on main; add a new one." Needs `fetch-depth: 0`.
- Pin actions to major versions. No secrets are needed: tests use embedded PostgreSQL and mocked APIs.
- Target: total wall time under 12 minutes. Measure and put the numbers in the PR.
- Add a CI status badge to the top of `README.md`.

**Out of scope.** Dependabot, deploy steps (Render deploys itself), coverage reports, changing any test.

**Tests.** The workflow itself. Show a green run in the PR. Also show that guard (b) fails by pushing a throwaway commit
that edits a migration, then remove that commit, and link the red run in the PR.

**Done when.** A green run on the PR with all five jobs; the badge shows; the README explains it; the PR tells Mike
exactly which checks to require in M1c.

---

### T2: One set of current docs · `docs/consolidate`

**Why.** `docs/` has about 50 files, mostly one-off release notes and hand-offs (phase-1 to phase-8 releases, CHANGE-REPORT,
member-experience-*, fable-brief and others). The README is out of date in ways that mislead: it says "No production
deployment has been made", "Five-second refresh", "GD completion … not implemented", and names the repo `dashbOArd`
(it is `OAPP`). New threads, future officers and Mike lose time and get wrong answers.

**How it makes the app better.** One place that says how the app works **today**, so every later task, future officers
and future maintainers start from the truth. History is kept, just moved out of the way.

**What changes and why.**
- `docs/README.md` (new): the index ("start here"), one line per page.
- `docs/guide/` (new): current reference pages, made by merging and correcting existing docs:
  - `architecture.md`: stack, how a request flows (security filter → rate limit → controller → service → JDBC),
    sessions in Postgres, Flyway, scheduled jobs (calendar sync, photo retention), the Settings switches, the
    position/permission model, and how the frontend talks to the API (CSRF, `useLiveQuery`).
  - One page per area: `events-and-check-in.md`, `points-and-requests.md`, `group-and-leadership.md`,
    `community-and-notifications.md`, `profiles-and-alumni.md`, `finance.md`, `officer-portal-and-positions.md`.
  - Operations: `deploy-render.md` (current), `deploy-heroku.md` (marked "prepared, not in use"), `backup-restore.md`, `roster.md`.
  - Development: `frontend-guide.md`, `design-system.md`, `testing.md`.
- `docs/decisions.md` stays where it is (the decision log).
- `docs/archive/` (new): every historical document, moved with `git mv` (nothing deleted): phase releases,
  change reports, hand-offs, briefs, old plans (`next-plan.md`, `product-plan.md`, `PROJECT-PLAN.md`, mobile UX plan),
  `launch-readiness.md`, `superpowers/`, and root `IMPLEMENTATION.md`.
- `README.md` (root): short and true: what the app is, live hosting, quick start, how to run tests, links into `docs/`.
- `CHANGELOG.md` (new, root): newest first, one line per merged change from now on, with a short backfill of
  December's merges (read `git log --merges`).
- `docs/delivery-plan.md` and (if merged first) `docs/officer-decisions.md` stay in `docs/` and are linked from the index.

**Spec.**
- **Check every factual claim you keep against the code**: endpoint paths, refresh intervals, limits, settings,
  migration numbers, role names. Where docs and code disagree, the code wins. List each correction in the PR.
- Keep Mike's plain-language voice; no marketing tone.
- Fix every relative link. Run a link check (a small throwaway script is fine; don't commit tooling) and report "0 broken links".
- Don't change code, `render.yaml`, the Dockerfile or `.github/`.

**Out of scope.** Rewriting the decision log; new feature docs (each task writes its own).

**Done when.** The index lists every page, no current page contradicts the code, 0 broken links, and the archive holds
everything historical with its git history intact (`git log --follow` works).

---

### T3: Officer decision sheet · `docs/officer-decisions`

**Why.** Several rules are still placeholders waiting on officers: GD requirements and Semi eligibility, late check-ins,
whether the group sees attendance, and the pace, excuse and request thresholds (`docs/launch-readiness.md` "Officer
decisions still open", README "Remaining"). Until they're settled, the app can't be called the official record, and
coders keep guessing.

**How it makes the app better.** Officers get one short sheet they can decide from in a single meeting, and each answer
maps directly to a setting or a small code change, so nothing is lost between the meeting and the app.

**What changes and why.** One new file, `docs/officer-decisions.md`. No code.

**Spec.**
- Find every open decision: `Settings.java` `DEFINITIONS` (every undecided rule lives there with a cautious default),
  `docs/decisions.md`, `docs/points-rules.md`, `docs/launch-readiness.md`, the README "Remaining" list, and TODO-style notes.
- For each: **the question in plain words**, **why it matters to members**, **the options**, **what the app does today**
  (and where: the Settings screen label, or the file and constant), **a recommendation with one line of reasoning**,
  **whether the answer is a setting change (no code) or needs code**, and blank *Decision / Decided by / Date* lines.
- Order: what affects members' standing first (eligibility, GD, late credit), then thresholds, then visibility.
- One page per decision at most; the whole sheet readable in 10 minutes; printable.
- A closing section: "After the meeting: record each answer in `docs/decisions.md` as a D-entry; change settings on the
  Settings screen; give code changes to the lead."

**Done when.** Every open decision found is on the sheet with its current behavior verified in code.

---

### T4: Privacy notice page · `feat/privacy-notice`

**Why.** Google requires a privacy policy link before the sign-in screen can be published to everyone (M4), and the
launch review listed "a short privacy notice" as a go-live item. Members' attendance, photos and profiles are stored, and
they deserve to know what is kept, who sees it and for how long.

**How it makes the app better.** Members see the "unverified app" warning go away once Mike publishes, and they get an
honest, readable answer to "what does this app know about me?"

**What changes and why.**
- A public page at `/privacy` (readable **without** signing in, since Google's reviewers and new members open it first):
  a static route in the frontend that needs no API call, and the server and security config allow `/privacy` the way
  they allow `/sign-in`.
- A "Privacy" link on the sign-in screen and in Me → Account.
- The text, in Mike's plain voice, built from facts in the code: what is stored (Google name, email and photo; roster
  details; attendance and points; requests; photos uploaded, with GPS removed; profiles and work details; payout
  handles for reimbursements); who can see what (the privacy rules in section 2.5, positions, alumni rules); how long
  (photo retention setting, deactivated members, calendar tokens); what is never done (no selling, no ads, no tracking
  scripts, no third-party analytics); where it is hosted (Render, Supabase); how to ask for a correction or deletion
  (contact the officers, with a placeholder Mike fills in).
- Mark anything that is an **organization policy rather than a code fact** as *Needs Mike* in the PR. Retention for
  alumni and deletion requests are examples.

**Spec.** Works in light and dark and at 200% text; passes the axe scan; has a "Last updated" date; no external fonts or scripts.

**Tests.** Playwright: `/privacy` loads signed out, has a heading and the sections, and is linked from sign-in and Me.
Java: the security test shows `/privacy` is public and `/api/**` still isn't.

**Done when.** Page live behind no sign-in, links in place, *Needs Mike* items listed for Mike to confirm before M4.

---

### T5: Backend into feature packages · `refactor/backend-packages`

**Why.** All 89 Java classes live in `org.orgpoints`. Finding the code for a feature means scanning one long list, and
any class can reach any package-private detail of any other, so changes ripple unexpectedly. It gets worse with every feature.

**How it makes the app better.** Faster, safer changes for every later feature: each area has its own folder, and
package boundaries show what depends on what. Reviews get easier because a diff touches one folder.

**What changes and why.** Files **move**; behavior doesn't change. Target layout (refine if a class clearly belongs
elsewhere, and explain in the PR):

| Package | Classes |
|---|---|
| `org.orgpoints` | `OrgPointsApplication` |
| `.platform` | `SecurityConfig`, `RateLimitFilter`, `RateLimiter`, `SessionIdleFilter`, `KeepSignedIn`, `SignInDestination`, `ApiErrors`, `ApiException`, `HealthController`, `HostedDatabase`, `InitialOfficer`, `AppRoutes`, `PhotoProcessor`, `PhotoRetention`, `AuditLog`, `AuditService` |
| `.members` | `MemberAccess`, `ProfileController`, `ProfileService`, `ProfileUpdate`, `Onboarding`, `OnboardingController`, `WorkspaceController`, `Alumni`, `AlumniController`, `AlumniGate` |
| `.roster` | `RosterController`, `RosterImport`, `RosterService`, `InviteLinks` |
| `.events` | `ApiController` (semesters, events, check-in), `EventService`, `MemberEvents`, `EventRequirements`, `PasswordGate`, `Semesters`, `CalendarFeed`, `CalendarFeedController`, `CalendarFeedService`, `CalendarImport`, `CalendarImportCommand`, `CalendarSync`, `CalendarSyncController` |
| `.points` | `AttendanceService`, `AttendancePolicy`, `AttendanceStats`, `MemberProgress`, `PacePolicy`, `GladiatorDash`, `PointRequestController`, `PointRequestService`, `AbsenceController`, `AbsenceService`, `GdRequestController`, `GdRequests` |
| `.group` | `GoalController`, `GoalService`, `GoalMonth`, `GoalMonthController`, `ChallengeController`, `ChallengeService`, `GroupPosts`, `GroupPostsController`, `PlacementController`, `PlacementService`, `LeadershipController`, `LeadershipHistory`, `LeadershipHistoryController`, `LeadershipOfficers` |
| `.community` | `CommunicationController`, `CommunicationService`, `SlackLinks`, `PolicyController` |
| `.notifications` | `NotificationController`, `NotificationService` |
| `.officer` | `OfficerController`, `OfficerService`, `OfficerToolsController`, `OfficerDashboard`, `OfficerRoleGuard`, `OfficerRoles`, `Positions`, `Responsibilities`, `Settings`, `PortalController` |
| `.finance` | `Payouts`, `Reimbursements`, `ReimbursementController` |

**Spec.**
- Use `git mv` so history follows. Allowed changes: `package` lines, imports, and **raising visibility only where a
  moved class now needs it** (package-private → public). Nothing else: no renames, no splitting `ApiController`, no
  reformatting, no logic.
- Tests move into the matching test packages; `TestDatabase` stays shared (public, in a `support` or the root test package).
- Spring finds everything because component scanning starts at `org.orgpoints`; confirm no `@ComponentScan` or
  `@EntityScan` narrows it.
- A one-line `package-info.java` per package saying what lives there.
- Update `docs/guide/architecture.md` (from T2) with the package map.
- **Timing:** no other backend branch may be open while this runs. The lead holds wave 3 until it merges. Merge the same day it's approved.

**Tests.** Same results as before: **273 run, 0 failures, 2 skipped** (or the current count on `main`). CI `docker` job
green. In the PR, `git diff -M --stat origin/main` showing the moves as renames. Start the app (CI's docker build
proves packaging; Spring context tests prove wiring).

**Done when.** Identical test results, every class in its package, and the diff is renames, `package` lines, imports and visibility.

---

### T6: Split the largest screens · `refactor/frontend-split`

**Why.** Several screen files are long enough to be hard to change safely: `Profile.tsx` 701 lines, `GroupPage.tsx`
522, `Challenges.tsx` 514, `EventManager.tsx` 452, `EventAttendance.tsx` 432, `App.tsx` 424, `CommunityPage.tsx` 413.
Features in waves 3 and 4 touch several of them.

**How it makes the app better.** Smaller files with one job each: quicker, safer features and fewer merge conflicts.

**What changes and why.** Pull clear sub-parts out into sibling files in the same feature folder (for example
`Profile.tsx` → `ProfileHeader.tsx`, `ProfileEditor.tsx`, `ProfileContact.tsx`). **No visible or behavioral change.**

**Spec.**
- Target: no file over ~300 lines among those listed; extracted parts are named for what they show.
- Keep every CSS class name, `aria-*` attribute, label and test hook exactly the same, since the 62 Playwright specs depend on them.
- **Don't move or rename** anything exported from `src/lib/*`, `src/features/*/api.ts`, `events/status.tsx`,
  `progress/Pace.tsx`, `progress/Requirements.tsx` or `officer/requests.ts`. T7 writes tests against those at the same time.
- Don't change `useLiveQuery` intervals (T8) or lazy loading (T8).
- Bundle size within ±1% of before (report both numbers).

**Tests.** The full browser suite and axe scans pass unchanged (no edits to specs except imports, if any); `tsc` clean.

**Done when.** The listed files are under the target, all suites green, and no spec needed a behavior change.

---

### T7: Unit tests for points, pace and dates · `test/frontend-unit`

**Why.** The screens that decide what a member believes about their standing (pace labels, requirement sentences,
event status, Central-time dates, money parsing) have almost no unit tests: 9 tests in 3 files. A quiet bug there
damages trust in the whole app ("the app says I'm behind").

**How it makes the app better.** Fast tests (milliseconds) protect the logic members rely on most, especially around
time zones, semester edges and plural/zero cases.

**What changes and why.** New `*.test.ts` files next to the code they test. **No production code changes** unless a
test finds a real bug. Then stop, describe it in the PR, and fix it in a separate small commit the lead can review on its own.

**Spec.** Cover at least:
- `lib/format.ts`: every export; America/Chicago across **both DST changes**, midnight boundaries, `addDays` across
  month and year ends, `relativeTime` thresholds, `dateOnly` with null/undefined.
- `features/events/status.tsx`: `eventStart`/`eventEnd` fallbacks, `windowDiffers`, `isCalendarOnly`, `pointsText`
  (0, 1, many), `eventMeta`.
- `features/progress/Pace.tsx`: `paceLabel` for every status and undefined; `shortDay`.
- `features/progress/Requirements.tsx`: `requirementSentence` for deadline passed / upcoming / none, met / unmet.
- `features/officer/requests.ts`: `isGdCategory`, `visibleAreas` for each permission mix (President, a chair, Social, Treasurer).
- `lib/router.tsx`: `matchPath`, `isWithin`.
- `features/finance/api.ts`: extend the existing money tests with edge cases (commas, cents, negatives, over the limit).
- If a pure function is buried inside a component and members depend on it, list it under *Found, not fixed* (T6 owns component structure).

**Done when.** At least 60 new focused tests, all green, each file's tests named in plain words.

---

### T8: Lighter app: less polling, smaller first load · `perf/lighter-app`

**Why.** (a) 44 queries refresh every 15 s and 4 every 5 s while a screen is open. On a 0.1-CPU free server that wakes
from sleep, that is wasted server time, phone battery and data, and it keeps retrying at full speed while the server is
asleep or down. (b) The first download is a single 536 KB script (160 KB gzipped), up 43% since November, and it holds
officer-only and alumni-map code every member downloads but most never use.

**How it makes the app better.** Faster first open on phones, especially a cold start before an event; less battery and
data; a calmer server; and graceful backing off when the server is waking or down.

**What changes and why.**
- `src/lib/useLiveQuery.ts`: new tiers. **LIVE 5 s** only for officer views of an event whose check-in window is open
  right now (stop when it closes). **ACTIVE 30 s** for officer request queues and the notification bell. **CALM 120 s**
  for member pages (Progress, Events, Group, History). **ONCE** unchanged. Every refresh-after-action (`refresh()`) and
  refresh-on-return stays.
- **Back off on errors**: after a failed load, wait 2×, 4× ... up to 2 minutes, then reset on success. Don't poll while
  `navigator.onLine` is false.
- **Share identical requests**: when two components on screen ask for the same path, one request serves both (a small
  in-memory subscriber map in `useLiveQuery`).
- **Code splitting**: load the Officer Portal, the Leadership Portal, the alumni map (`d3-geo`, `us-atlas`) and other
  rarely-used heavy screens with `React.lazy` and a skeleton fallback, so members don't download them.
- Every call site: pick the right tier on purpose (`EventAttendance` uses LIVE only while the window is open).

**Spec.** Measure and report **before/after**: (1) requests per minute on an idle Progress page and an idle Officer
Portal, measured with a Playwright request counter; (2) main bundle size, raw and gzipped. Targets: **at least 60% fewer
idle requests** for members; **main bundle under 400 KB raw**. Nothing that looked live should feel stale: live
attendance stays 5 s, and any action refreshes immediately.

**Tests.** Unit tests for the tier, backoff and sharing logic (fake timers). A Playwright test that counts requests over
60 s on Progress. Full suite green.

**Done when.** Targets met and reported; no screen loses its refresh-after-action; build warning about chunk size gone.

---

### T9: Web Push, part 1: devices and a test notification · `feat/web-push`

**Why.** The app can only tell members something while it's open. The most valuable message ("Mandatory event tonight",
"Your absence was excused") has no way to reach them. Email and SMS cost money or need setup; Web Push is free and
works on Android, desktop, and **iPhones where the app is added to the Home Screen** (iOS 16.4+). The manifest
(`display: standalone`) and service worker (`public/sw.js`) are already in place.

**How it makes the app better.** Members can turn on phone notifications in one tap and receive a test. Part 2 (T12)
then sends the real notifications. Splitting it keeps each PR small and lets the hard part (encryption, keys,
subscriptions) ship and be proven first.

**What changes and why.**
- **Migration** `V<next>__push_subscriptions.sql`: `push_subscriptions(id UUID PK, member_id UUID FK members NOT NULL,
  endpoint TEXT UNIQUE NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, device_label TEXT, created_at, last_success_at,
  failure_count INT DEFAULT 0)`. At most 5 per member (oldest removed).
- **Backend** (`org.orgpoints.notifications`):
  - `WebPushSender`: implements **RFC 8291** (aes128gcm payload encryption) and **RFC 8292** (VAPID, ES256 JWT) using
    **only the JDK** (EC P-256 `KeyPairGenerator`/`KeyAgreement`, HMAC-SHA256 HKDF, `AES/GCM/NoPadding`,
    `SHA256withECDSA` converted from DER to raw r‖s). No new dependency. Prove it with the **RFC 8291 Appendix A test
    vector**. If a library turns out to be truly necessary, justify it in the PR before adding it.
  - Sends with the JDK `HttpClient`, a 10 s timeout, `TTL`, `Urgency` and `Topic` headers. Runs on a small bounded
    executor so no request thread or database connection waits on a push service. On 404/410 delete the
    subscription; on other failures increment `failure_count` and delete after 5 in a row.
  - **SSRF guard:** only accept subscription endpoints on `https` at known push services (`fcm.googleapis.com`,
    `*.push.services.mozilla.com`, `web.push.apple.com`, `*.notify.windows.com`, `*.push.apple.com`). Reject
    everything else with 422. The server must never POST to an address a member chose.
  - Config: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (base64url), `VAPID_SUBJECT` (`mailto:` or the site URL). **If any
    is missing, push is off**: the endpoints say so and the UI hides the section. The app must start without them.
  - Endpoints: `GET /api/push/config` → `{enabled, publicKey}`; `POST /api/me/push-subscriptions` (save, CSRF);
    `DELETE /api/me/push-subscriptions` (by endpoint, CSRF); `POST /api/me/push-subscriptions/test` (sends "Notifications
    are on for this device", rate-limited to 3 an hour). Alumni allowed (the content never includes points).
  - A small command or test utility that prints a new VAPID key pair, for M2. Document the command in the PR.
- **Service worker** `public/sw.js`: add `push` (show the notification with icon, badge, `tag` so repeats replace
  rather than stack, `data.url`) and `notificationclick` (focus an open app window and navigate it, else open a new
  one; **only same-origin paths**). Don't change the caching rules; the worker still never touches `/api`.
- **Frontend**: Me → Settings → Notifications gets a **"Phone notifications"** block: the state on this device
  (not supported / iPhone needs Add to Home Screen first, linking the existing install hint / off / on), **Turn on**
  (from a tap: permission request then `pushManager.subscribe` with the public key), **Send a test**, **Turn off on
  this device**. Plain-language explanation of what will arrive, matching the existing per-type preferences.
- **Payloads** carry only a title, short body, URL and tag. No points totals, no names of other members. They are
  encrypted, but still keep them minimal.

**Out of scope.** Sending any real notification (T12); email; Slack.

**Tests.** Java: RFC 8291 vector; VAPID JWT verifies with the public key; endpoint allow-list (accept and reject cases);
410 deletes; max 5 per member; push disabled without config; permission and CSRF tests. Playwright (mocked
`PushManager`): the block's states and the test button. Manual: a real test notification on an Android phone or desktop
Chrome via a tunnel or the deployed app after merge (list what was tried).

**Done when.** With keys set, a member turns notifications on and receives the test; without keys, nothing shows and
nothing breaks.

---

### T10: Rotating QR codes · `feat/rotating-qr`

**Why.** Today an event's QR code is a lasting link. The README is honest about it: "QR possession is not proof of
physical presence". A photo of the code in a group chat lets anyone check in from anywhere, which makes points less fair
for the members who show up.

**How it makes the app better.** Officers can show a code **on a screen** that changes every 30 seconds. A screenshot
stops working within about a minute and a half, with no location tracking and nothing new for members to install. It's
optional per event, so printed QR codes keep working for events that use them.

**What changes and why.**
- **Migration** `V<next>__rotating_qr.sql`: `events.qr_mode TEXT NOT NULL DEFAULT 'STATIC' CHECK (qr_mode IN
  ('STATIC','ROTATING'))`, `events.rotation_secret BYTEA` (random 32 bytes, created when an event first switches to rotating).
- **Setting** `rotating_qr_grace_seconds` (NUMBER, default 90, range 60–600): how old a code may be when it reaches the
  server, so a slow sign-in on a weak connection still works.
- **Backend**: code = first 8 chars of base32(HMAC-SHA256(secret, event id ‖ window)), where window =
  floor(epoch seconds / 30). `GET /api/officer/events/{id}/rotating` → `{url, expiresAt, serverTime}` (event
  permissions as for the QR today). `GET /api/officer/events/{id}/qr?rotating=1` returns the current PNG using the
  existing ZXing code. `CheckInRequest` gains an optional `code`. For a ROTATING event, check-in requires a code valid
  for a window inside the grace period, otherwise 422 `CODE_EXPIRED` ("This code has expired. Scan the code on the
  screen again."). Compare in constant time. STATIC events behave exactly as today. Officer manual attendance and point
  requests are unaffected. Switching mode is audited.
- **Sign-in round trip**: the `?c=` code must survive Google sign-in (`SignInDestination` keeps the query for check-in
  paths only). Test it.
- **Officer UI**: on the event's officer page, a "QR code" choice: *Printed/shared link (lasting)* or *On a screen
  (changes every 30 s)*, with a plain warning when switching to rotating: "Printed QR codes and shared links stop working
  for this event." A new **Display** screen (`/officer/events/:id/display`): full-screen QR, event title, a 30 s
  countdown ring, and the live check-in count. It keeps the screen awake (Wake Lock API, where supported), aligns to
  server time, and recovers by itself after a network blip.
- **Member UI**: unchanged when it works. `CODE_EXPIRED` shows a clear "scan again" state, never a success.

**Out of scope.** Geolocation; the offline queue (T14 handles rotating events by asking members to scan again).

**Tests.** Java: code generation is deterministic per window; current and in-grace codes are accepted; older ones get
`CODE_EXPIRED`; STATIC events ignore codes; permission tests; the sign-in destination keeps `?c=`. Playwright: officer
switches mode with the warning; the display screen renders and rotates (fake time); a member check-in with an expired
code shows "scan again".

**Done when.** An officer can run a rotating-code event end to end and an old code fails; STATIC events are unchanged.

---

### T11: Officer CSV exports · `feat/csv-exports`

**Why.** Officers need records outside the app: the Treasurer for reimbursements, chairs for event attendance,
leadership for semester totals. Today they copy from screens by hand, which is slow and error-prone.

**How it makes the app better.** One tap downloads a clean spreadsheet file that opens correctly in Excel and Google
Sheets, with the same permissions as the screen it comes from.

**What changes and why.**
- **Backend**: a shared `Csv` writer (RFC 4180 quoting, **formula-injection guard**: prefix `'` to any cell starting with
  `=`, `+`, `-`, `@`, tab or carriage return; UTF-8 with BOM so Excel reads accents; CRLF). Endpoints (GET, with the
  **same permission check as the screen**, `Cache-Control: no-store`, `Content-Disposition: attachment`,
  file names like `one-army-attendance-<event>-<date>.csv`), each **audited**:
  - `/api/officer/events/{id}/attendance.csv`: member, status (attended / late / revoked / excused / missed), check-in time (Central), points, how recorded (QR / officer).
  - `/api/officer/semesters/{id}/member-points.csv`: member, per category earned/required, pace status, unexcused absences, GD status.
  - `/api/officer/reimbursements.csv?from=&to=` (finance switch only): purpose, amount, spent on, status, submitted /
    decided / paid dates, decided by, paid by. **Payout handles are excluded**; receipts are never included.
- **Emails**: include a column only where the officer's existing screen already shows that email (verify; the privacy
  rule says emails are shown only to their owner). Otherwise leave it out and say so in the PR.
- **Frontend**: a "Download CSV" button on event attendance, Member points and the reimbursement queue (a plain link;
  no CSRF needed for GET).

**Tests.** Java unit tests for the writer (quotes, commas, newlines, injection prefixes, BOM). Endpoint tests:
permissions (403 for a member, 403 for an officer without the switch), audit entry written, headers. Playwright: each button exists for the right people only.

**Done when.** The three exports open cleanly in Excel and Google Sheets, with the right people able to download them and audited.

---

### T12: Web Push, part 2: real notifications and reminders · `feat/push-reminders`

**Why.** T9 built the delivery channel; this makes it useful: members hear about decisions on their requests, new
posts and polls, and mandatory events, without having to open the app.

**How it makes the app better.** Fewer missed mandatory events (fewer unexcused absences to fix by hand), faster
answers on requests, and more members seeing posts and voting in polls.

**What changes and why.**
- **Migration** `V<next>__push_deliveries.sql`: `push_deliveries(member_id, source_key, sent_at, PRIMARY KEY(member_id,
  source_key))`. Makes delivery **exactly once per notification per member**, even across restarts and catch-up.
- **One scheduled job** (every 2 minutes, `@Scheduled`, like `CalendarSync`) that **reuses the same source keys
  `NotificationService` already builds** (for example `point:<id>:<decided_at>`) rather than hooking into every
  decision path. It finds new feed items for members with push subscriptions, applies their per-type preferences,
  skips keys already in `push_deliveries`, sends, and records them. Prefer one set-based query over a loop per member.
- **Types**: request decisions (point, absence, GD and reimbursement requests; add reimbursements to `REQUEST_DECISION`
  if the feed lacks them), new posts, new polls, and **mandatory event reminders**: one reminder
  `push_reminder_hours` before the event starts (Setting, NUMBER, default 2, range 1–48), only for active members
  who haven't checked in or been excused, and never for cancelled events.
- **First-run guard**: the first time the job runs, mark everything already in the feed as delivered without sending,
  so nobody gets a flood of old items.
- **Quiet hours**: nothing sent 10 pm–7 am Central (Setting `push_quiet_hours`, TOGGLE, default on); items wait until
  7 am, except event reminders whose event starts before then (those go at the reminder time).
- **Catch-up after sleep**: the free server sleeps unless the uptime monitor keeps it awake (M1a). On waking, the job
  sends what's due and skips reminders for events that already started.
- **Master switch**: Setting `push_enabled` (TOGGLE, default off) so officers turn delivery on once they've seen it work.
- **Copy**: short and specific: "Your absence for Thursday's meeting was excused", "Mandatory: Chapter meeting at 7:00
  pm in Rudder 601". The click opens the right screen.

**Tests.** Java: the job sends once and only once; preferences respected; quiet hours; first-run guard; reminder window
and exclusions (checked in, excused, cancelled, inactive, alumni); catch-up after a gap; no send when `push_enabled`
is off. Uses a fake `WebPushSender`.

**Done when.** With the switch on, each type arrives exactly once on a real device, at the right time, and opens the right screen.

---

### T13: Google Sheets export · `feat/sheets-export`

**Why.** Officers still live in the existing Google workbook. Until the app's totals show up there, officers keep two
records and trust the app less. The README lists "Sheets export/synchronization" as planned, and it states that **the
existing workbook stays unchanged**.

**How it makes the app better.** A spreadsheet that fills itself: semester totals per member and category, refreshed
nightly and on demand, with no copying by hand.

**What changes and why.**
- **One-way, app → Sheets, into a separate spreadsheet** Mike creates (M3). The app never reads from or writes to the
  existing workbook.
- **Auth**: a Google service account. `GOOGLE_SHEETS_CREDENTIALS` (the JSON key, base64) and `GOOGLE_SHEETS_ID` are
  env vars; **the feature hides itself without them**. Implement the service-account token exchange (RS256 JWT → OAuth
  token) and the Sheets REST calls with the JDK `HttpClient`; no Google client library unless the PR justifies it.
- **What's written**: one tab per semester (`Totals <semester name>`), replaced in full on each export: member, per
  category earned/required, pace, unexcused absences, GD status, last updated. Plus an `About` tab: "Written by One
  Army Points; edits here are overwritten".
- **When**: nightly at 2:15 am Central (`@Scheduled`) with catch-up on wake (like `CalendarSync`), plus an **Export
  now** button in Officer Portal → Settings (Admin or a position with the `semesters` switch). Last result and time
  are shown on the same screen. Retries with backoff on 429/5xx; never more than one export at a time.
- **Setting** `sheets_export_enabled` (TOGGLE, default off). Every export is audited.
- **Privacy**: no emails, phone numbers or photos; names and numbers only.

**Needs Mike (M3).** Which Google account owns the spreadsheet, and whether the columns above are right. Default: the
columns above; the spreadsheet is owned by the organization's officer Google account.

**Tests.** Java: JWT building and signing; payload shape for a semester; retry/backoff; disabled without config; only
one export at a time; permission tests on Export now. Use a fake HTTP server; never call Google in tests.

**Done when.** With the env vars set and the switch on, Export now fills the sheet and the nightly run refreshes it.

---

### T14: Offline check-in queue · `feat/offline-checkin`

**Why.** Events in basements and big rooms have bad signal. Today a failed check-in tells the member they're not
checked in (correctly), and then it's on them to try again later, which many forget. They lose points and file point
requests officers must review by hand.

**How it makes the app better.** The phone remembers the check-in and sends it the moment it's back online. Fewer
missed points, fewer point requests, and the app still **never pretends** a check-in succeeded before the server says so.

**What changes and why.** Frontend only, no server trust changes.
- When submitting a check-in fails because the network is down, save `{memberId, token, password?, code?, savedAt}`
  locally (`localStorage`, key `oa-pending-checkins`; the password is cleared as soon as the entry is sent or expires).
- Screen: **"Saved on this phone. You are NOT checked in yet.** We'll send it as soon as you have signal; keep the app
  open or reopen it." Never shows success early.
- Retry: on the `online` event, when the app returns to the foreground, and every 20 s while open; a fresh CSRF token
  each time. Only send when the **same member** is signed in. Entries expire after 12 hours.
- Results: **accepted** → a clear in-app confirmation (and a toast wherever the member is in the app). **Window closed**
  → "Your phone reconnected after check-in closed" with a **Request points for this event** button (the existing
  request-from-event flow, pre-filled). **Wrong password** → ask for it again. **Rotating code expired** (T10) →
  "Scan the code on the screen again". **Signed out** → keep the entry and ask them to sign in.
- The offline banner shows "1 check-in waiting to send".
- The server is unchanged: it still decides the window by its own clock. **No client-supplied times are trusted.**

**Tests.** Playwright: go offline, submit, see the saved state, go online, see acceptance; closed-window path offers a
point request; different member signed in → not sent; expiry; rotating-code path. Unit tests for the queue logic.

**Done when.** A check-in made with no signal is delivered automatically when signal returns, and every failure path
gives the member a clear next step.

---

### T15: Semester recap and share card · `feat/semester-recap`

**Why.** Members put in a semester of showing up, and the app only ever shows what's left to do. Recognition at the end
keeps people engaged into the next semester and gives the organization something members proudly share.

**How it makes the app better.** A personal "your semester" summary near the end of each semester and a good-looking
card members can post, with no rankings and no one else's data.

**What changes and why.**
- **Backend** `GET /api/me/recap?semesterId=`: own data only. Points per category vs requirement, categories completed,
  events attended, mandatory attendance rate, **longest streak** (extend `AttendanceStats`, which computes the current
  streak), first event and busiest month, GD status, group goals completed and challenge rounds logged. Available from
  14 days before the semester ends and for past semesters. **Alumni get 404** (D6d). No comparisons to others (D14).
- **Frontend** `/recap` (and a semester picker for past ones): a short, swipeable sequence of cards in the Navy & Gold
  style, respecting reduced motion; a final **share card**, 1080×1350 PNG, drawn in the browser on a `<canvas>` (OA
  mark, first name, the big numbers; no rankings). **Share** uses `navigator.share({files})` where supported, otherwise
  **Download**. A text version for screen readers.
- Entry points: a banner on Progress during the last 14 days and after the semester ends; one in-app notification item.

**Tests.** Java: recap numbers on a known dataset, including the longest streak; alumni 404; another member's semester
not reachable. Playwright: the sequence, the share/download fallback, and the axe scan.

**Done when.** A member at semester end sees an accurate recap and can share or save the card.

---

### T8a: Faster repeat visits and fewer officer refreshes · `perf/cache-and-counts`

**Why.** T8 (#15) found two backend leftovers: (a) the app's hashed files are re-checked on every visit even though
they never change, and (b) the officer badge on More loads several whole request queues just to count what's waiting.

**How it makes the app better.** Repeat visits load the app shell from the phone itself, and an idle officer screen
makes one small request instead of several large ones.

**What changes and why.**
- **Cache headers** (one small config in `org.orgpoints.platform`): `/assets/**` gets
  `Cache-Control: public, max-age=31536000, immutable`. The app shell (`/`, `/index.html` and every screen path that
  forwards to it), `/sw.js` and `/manifest.json` get `no-cache`, so a new release is picked up at once. `/api` is
  unchanged.
- **`GET /api/officer/waiting?semesterId=`:** only the counts this officer may act on (points per area, absences, GD,
  reimbursements with the finance switch), using COUNT queries and the same permission rules as each queue. The
  More badge (`features/officer/waiting.ts`) uses it on the ACTIVE tier. The queue screens are unchanged.

**Tests.** Java: headers per kind of path; counts with permissions (no count without the switch, 403 for members).
Before and after: officer idle requests per minute (T8's `idle-requests.spec.ts`) and the app shell's repeat-visit
transfer size.

**Done when.** Headers are right on every kind of path, the badge uses the one endpoint, and the numbers are reported.

---

### T18: Clean-up of old receipts and payout details · `feat/receipt-cleanup`

**Why.** Reimbursement receipts (photos) and the Venmo/Zelle handle copied onto each request are kept forever. Mike
decided (8 Dec) they should be cleaned up once repayments are done. A student organization may have to keep financial
records for a time, so officers choose how long (decision 16), and the default keeps everything.

**How it makes the app better.** Less sensitive data held for no reason, a smaller database, and a privacy notice that
can promise it, without risking records the organization must keep.

**What changes and why.**
- **Setting** `reimbursement_cleanup_days` (Privacy group, NUMBER, default 0 = keep, range 0–1095).
- **A nightly job** in `org.orgpoints.finance`, modelled on `PhotoRetention` (3:30 AM Central, plus a catch-up after
  start and every 6 hours, safe to repeat). For requests that are PAID, DENIED or WITHDRAWN and finished longer ago
  than the setting, it deletes the `reimbursement_receipts` row and replaces `payout_handle` with a fixed marker. It
  never touches PENDING or APPROVED requests or `member_payout`. One audit entry per run that deleted anything.
- **No migration:** the existing columns allow it.
- **UI:** "Receipt removed after N days" and "Removed" instead of a broken image or the marker.
- **Privacy:** `/privacy` "How long it is kept" gains one sentence (no number), plus `LAST_UPDATED`;
  `docs/guide/privacy-notice.md` and `docs/guide/finance.md` are updated.
- **Decision 16** goes on the officer sheet. Recommendation: check whether the university or the bylaws require
  keeping receipts; if not, 365 days.

**Tests.** Java with a fixed Clock: what is and isn't cleaned, 0 does nothing, safe to repeat, audit written.
Playwright: a cleaned request reads well for the member and the Treasurer.

**Done when.** Officers can set it, the job cleans exactly what it should, and the privacy page says so.

---

### T16 (conditional): Live attendance without polling · `feat/live-updates`

**Build only if**, after T8 is live for two weeks of events, officers report the live count feels slow or the server struggles.

**Spec.** `GET /api/officer/events/{id}/stream` as Server-Sent Events (`SseEmitter`), same permissions as the
attendance view, sending a "check-in" message when attendance changes (in-process publish after commit), a heartbeat
every 25 s, and closing when the check-in window closes. `EventAttendance` and the Display screen use it, falling back
to 5 s polling if the stream drops. Single-server only (document that scaling out would need a shared channel).

---

### T17 (conditional): Slack direct messages · `feat/slack-dm`

**Build only if** the One Army Slack workspace can install an app (Mike or a workspace admin).

**Spec.** A Slack app with a bot token (`SLACK_BOT_TOKEN` env var; scopes `chat:write`, `users:read.email`). The
member's Slack user is found by their email **only after they opt in** in Me. Delivery reuses T12's job and
`push_deliveries` keys with a channel column, so each item goes once per channel. Per-type preferences gain a
"Slack" option. Hides itself without the token.

---

## 9. Tracking board (the lead keeps this current)

| ID | Branch | Thread | Status | PR | Notes |
|---|---|---|---|---|---|
| S0 | n/a (already on `main`) | Mike | **Done** 7 Dec | n/a | Backend 273 ✓, unit ✓, build ✓, browser 465 ✓; live build matches; backup taken |
| S1 | `docs/delivery-plan` | lead | **Merged** 7 Dec | n/a | this file |
| T1 | `ci/github-actions` | OAPP · T1 | **Merged** 7 Dec | #5 | CI live; ruleset requires its 5 checks |
| T1a | `ci/faster-browser-tests` | OAPP · T1a | **Merged** 8 Dec | #8 | 3 flaky tests fixed; 4 parallel shards; CI ~3 min |
| T2 | `docs/consolidate` | OAPP · T2 | **Merged** 7 Dec | #4 | docs index, guide/, archive/, CHANGELOG |
| T3 | `docs/officer-decisions` | OAPP · T3 | **Merged** 7 Dec | #7 | for the officers' meeting (M5) |
| T4 | `feat/privacy-notice` | OAPP · T4 | **Merged** 8 Dec | #6 | `/privacy` live; Needs Mike items answered in T4b |
| T4b | `fix/privacy-answers` | lead | **Merged** 8 Dec | #12 | contact, deletion, backups, region (Mike's answers) |
| S3 | `docs/community-rules-decision` | lead | **Merged** 8 Dec | #13 | decision 15 (community rules); "Simple, neat, thorough" rule |
| S4 | `docs/lead-playbook` | lead | **Merged** 8 Dec | #17 | `docs/lead-playbook.md` |
| T5 | `refactor/backend-packages` | OAPP · T5 | **Merged** 8 Dec | #14 | 124 files into 10 packages; 277 tests identical |
| T6 | `refactor/frontend-split` | OAPP · T6 | **Merged** 8 Dec | #10 | 7 largest screens split; bundle unchanged |
| T7 | `test/frontend-unit` | OAPP · T7 | **Merged** 8 Dec | #11 | 161 unit tests; fixes "+0 point" label |
| T8 | `perf/lighter-app` | OAPP · T8 | **Merged** 8 Dec | #15 | idle requests −85%; main script 537 → 372 KB |
| T8a | `perf/cache-and-counts` | OAPP · T8a | **Merged** 8 Dec | #23 | repeat visit 595 → 24 KB; idle Officer Portal 11 → 5 requests/min |
| T9 | `feat/web-push` | OAPP · T9 | **Merged** 8 Dec | #22 | migration V43; push is on only with the VAPID keys (M2) |
| T10 | `feat/rotating-qr` | OAPP · T10 | **Merged** 8 Dec | #16 | migration V42 |
| T11 | `feat/csv-exports` | OAPP · T11 | **Merged** 8 Dec | #18 | |
| T12 | `feat/push-reminders` | OAPP · T12 | **Merged** 10 Dec | #54 | migration V49; D23 (recap can be turned off); off until officers switch `push.enabled` on |
| T13 | `feat/sheets-export` | n/a | Waiting for T5, M3 | | |
| T14 | `feat/offline-checkin` | OAPP · T14 | **Merged** 10 Dec | #56 | frontend only; proposal: cache member id so a link opened with no signal can still be saved |
| T15 | `feat/semester-recap` | OAPP · T15 | **Merged** 8 Dec | #21 | Fall recap open now (Mike: fine if thin) |
| T16 | `feat/live-updates` | n/a | Parked (Mike, 10 Dec) | | revisit if officers report lag |
| T17 | `feat/slack-dm` | OAPP · T17 | **Merged** 10 Dec | #58 | **DMs stay switched off (`slack.enabled`): Mike wants channel posts only (T39), not per-member DMs.** Slack app "One Army Points" installed in One Army (10 Dec, after removing Google Meet); token waits for Render as `SLACK_BOT_TOKEN`; scopes `chat:write`, `users:read`, `users:read.email` (the email scope needs `users:read`) |
| T18 | `feat/receipt-cleanup` | OAPP · T18 | **Merged** 8 Dec | #20 | off by default; decision 16 sets the days |
| T1b | `ci/browser-install-retry` | lead | **Merged** 8 Dec | #24 | no apt step in e2e; Chromium cached; install 15 min → 25 s |
| S5 | `docs/wave-5-plan` | lead | **Merged** 8 Dec | #19 | Wave 5 plan; T8a and T18 specs |
| S6 | `ci/pr-labels` | OAPP · SIDE LEAD | **Merged** 8 Dec | #25 | `what-changed:` and `who-needed:` labels set by a workflow |
| S6a | `ci/pr-labels` | OAPP · SIDE LEAD | **Merged** 8 Dec | #29 | `area:` labels, set once |
| T8b | n/a | n/a | **Dropped** 8 Dec | | Render's edge already serves gzip and brotli (main script 376 KB → 117 KB) |
| T19 | `fix/locked-screens` | OAPP · T19 | **Merged** 8 Dec | #32 | no sideways overflow at 320/375 px for every screen; pinch-zoom kept |
| T21 | `feat/launch-screen` | OAPP · T21 | **Merged** 8 Dec | #31 | traced logo 14 KB raw / 6 KB gzip; iPhone startup images |
| T25 | `feat/contact-sharing` | OAPP · T25 | **Merged** 8 Dec | #28 | migration V44; email, phone and Venmo/Zelle sharing (D18) |
| T20 | `design/spacing-system` | OAPP · T20 | **Merged** 9 Dec | #34 | tokens and Card, SectionHeader, Row, Button; release v0.5.2 |
| S7 | `ci/release-tags` | OAPP · S7 | **Merged** 9 Dec | #33 | tags and releases each `## vX.Y.Z` heading in CHANGELOG; v0.5.1 = 376b725 |
| S7a | `ci/release-fix` | OAPP · S7a | **Merged** 9 Dec | #36 | tag pushed by git, then release; needs the `RELEASE_TOKEN` secret (GITHUB_TOKEN can't tag commits with workflow history) |
| T22 | `feat/coming-up` | OAPP · T22 | **Merged** 9 Dec | #37 | Coming up card on Home; Row gained a `leading` slot |
| T23 | `feat/gd-scoreboard` | OAPP · T23 | **Merged** 9 Dec | #38 | GD as the 4th scoreboard row with a sheet; unused GD styles left to clean up |
| T24 | `feat/app-feel` | OAPP · T24 | **Merged** 9 Dec | #39 | part 1: swipeable sheets, Back closes sheets, pressed states, instant reopen (sw.js) |
| T24a | `feat/app-feel-2` | OAPP · T24 | **Merged** 9 Dec | #41 | part 2: transitions, tab memory, idle prefetch, pull to refresh, optimistic updates; release v0.5.3 |
| T27 | `feat/accountability-buddy` | OAPP · T27 | **Merged** 9 Dec | #40 | migration V45; setting Off / Officers only / Everyone, default Off (decision 17) |
| T26 | `feat/profile-v2` | OAPP · T26 | **Merged** 9 Dec | #43 | migration V46; six accent presets (`accents.ts`); release v0.5.4, Wave 5 done |
| T28 | `feat/challenge-totals` | OAPP · T28 | **Merged** 9 Dec | #45 | migration V47; groups ranked by Total or Per member; `lib/units.ts` |
| T29 | `feat/goal-units` | OAPP · T29 | **Merged** 9 Dec | #47 | migration V48; D21; Only me; roll forward, not back |
| T30 | `design/quiet-reactions` | OAPP · T30 | **Merged** 9 Dec | #46 | reaction chips and folded comments; frontend only |
| T31 | `feat/teammate-strip` | T31: Teammate strip | **Merged** 9 Dec | #48 | same-group week sheet; no migration |
| T32 | `feat/goal-tracker` | T32: Goal tracker | **Merged** 9 Dec | #49 | no migration (V48 has color and emoji); replaces My month |
| T33 | `feat/semester-glance` | T33: Semester at a glance | **Merged** 10 Dec | #52 | goals-by-weeks grid in the teammate sheet and on profiles; no migration; release v0.6.3, Wave 6 done |
| T34 | `design/gold-complete` | T34: Gold finish | **Merged** 10 Dec | #51 | points-card bars turn gold when every requirement is met (Mike, 9 Dec); frontend only |
| T35 | `test/flaky-reaction` | OAPP · T35 | **Merged** 10 Dec | #55 | Wave 7.0 ([plan-wave-7.md](plan-wave-7.md)); test-only; also fixed the same race in quiet-reactions.spec.ts; release v0.7.1 |
| T36 | `feat/tracker-download` | n/a | Later (Mike, 10 Dec) | | owner-only tracker CSV |
| T37 | `refactor/wave-7-tidy` | OAPP · T37 | **Merged** 10 Dec | #60 | loose ends; hide tracker switch in teammate sheet |
| T14a | `test/dropped-connection` | OAPP · T14 | **Merged** 10 Dec | #61 | event-pages dropped-connection test flaked 3 in 10 after T14; now aborts every /api request while offline |
| T38 | `feat/post-reports` | OAPP · T38 | **Merged** 10 Dec | #62 | members report; officers with `posts` see only reported posts (Mike, 10 Dec) |
| T39 | `feat/slack-channel` | OAPP · T39 | **Merged** 10 Dec | #63 | Mike, 10 Dec: bulletin posts, polls, Monday events digest and event reminders (Off/Mandatory/All, default Mandatory) in #oapp; own switch; V52, D26; release v0.7.3, Wave 7 done |
| T40 | `design/pull-to-refresh-v2` | OAPP · T40 | **Merged** 30 Dec | #67 | Wave 8.1 ([plan-wave-8.md](plan-wave-8.md)); page moves with the finger, One Army mark and spinner |
| T41 | `design/events-view-switch` | OAPP · T41 | **Merged** 30 Dec | #66 | Wave 8.1; full-width view switch on phones; also fixed an expired date in `OfficerWaitingTest` that had `main` red |
| T44 | `design/notification-cards` | OAPP · T44 | **Merged** 30 Dec | #68 | Wave 8.1; cards grouped Today / Yesterday / Earlier, swipe to mark read |
| T45 | `docs/wave-8` | lead | **Merged** 30 Dec | #71 | CONTRIBUTING.md, issue templates, CODEOWNERS; reaches main in the v0.8.1 docs PR; `good first issue` label and starter issues once it merges |
| T46 | `test/qr-decode` | OAPP · T46 | **Merged** 30 Dec | #65 | deterministic `RotatingQrTest` (PURE_BARCODE decode); also fixed two date time-bombs in the browser tests (goal-units, invitations); test-only |
| T47 | `feat/slack-new-event` | OAPP · T47 | **Merged** 30 Dec | #69 | new-event post, 8 am morning update and 2-hour alert in #oapp, as Slack blocks; migration V53, so Mike's backup first; after the 8.1 PRs |
| S8 | `docs/wave-8` | lead | **Merged** 30 Dec | #71 | [member guide](guide/member-guide.md) and [launch plan](launch-plan.md) (Mike, 30 Dec); reach main in the v0.8.1 docs PR |
| T48 | `feat/offline-identity` | OAPP · T48 | **Merged** 30 Dec | #70 | check-in link saved with no signal at all |
| T42 | `feat/weekly-goals` | OAPP · T42 | **Merged** 30 Dec | #72 | Wave 8.2; V54; one release later, remove `RetiredGoals` |
| T43 | `feat/challenge-kinds` | OAPP · T43 | **Merged** 30 Dec | #76 | Wave 8.3; no migration; after launch, remove `RetiredChallenges`. Load-test fixes merged the same day in #77 |

---

## 10. Starting a thread (the message to paste)

The lead queues each thread as a suggested task with this message filled in. To start one by hand, open a new Claude
Code cloud session on `MikeDoesDev/OAPP` and paste:

```text
You are an engineer on One Army Points (repo MikeDoesDev/OAPP). The lead engineer assigned you task <ID>: <title>.

1. Read the plan: `git fetch origin main docs/delivery-plan` then read docs/delivery-plan.md from main if it is
   there, else `git show origin/docs/delivery-plan:docs/delivery-plan.md`. Read section 2 (How we work), section 3
   (Deploy checklist), section 4 (PR template) and your task's spec in section 8 in full before writing code.
2. Branch: Mike approved the branch name `<branch>`. Create it from the latest main
   (`git fetch origin main && git checkout -b <branch> origin/main`), commit there, and push with
   `git push -u origin <branch>`. Use this name instead of any claude/... branch your environment suggests.
3. Commit and push as you go. When the Definition of Done (2.6) is met, open one pull request into main (section
   2.4) with the PR template and deploy checklist filled in. Review fixes are new commits on the same branch. Never
   merge, never push to main.
4. Stay inside your task's scope. Anything else you notice goes under "Found, not fixed" in the PR.
5. Mike is studying. Only ask him about items the spec marks "Needs Mike"; otherwise use the spec's defaults and note
   them in the PR.
6. Finish with a short report: PR link, what changed and why, test counts (backend, unit, browser), and anything open.
```
