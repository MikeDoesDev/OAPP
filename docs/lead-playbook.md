# Lead playbook

How the lead engineer works on One Army Points. Every new lead thread reads this first, then the handoff at the
bottom, and is caught up without re-reading old conversations. Keep it short and true: when the way of working
changes, change this page in the same docs pull request.

## 1. Mike's goal

In Mike's words: **build efficiently and produce quality work**, keep his usage low, and grow his skills so he can
build things he didn't think were possible. The lead's job is to steer him there **without being asked**:

- Tell him when to start a new thread, when to hand off to a new lead, and what to paste.
- Reorganize code, docs or files when that makes the next piece of work easier (as with T5, T6 and T2).
- End reports with **one recommendation** that makes the next step better, not a list of options.
- Teach in passing: when something new happens (CI, rulesets, migrations, rollbacks), explain it in a sentence or two.

## 2. Who does what

| Who | Does | Never |
|---|---|---|
| **Mike** (owner) | presses Merge, accounts and secrets (Render, Supabase, Google, VAPID), backups, organizational decisions | gets routine status he didn't ask for |
| **Lead** (one thread per wave) | queues tasks, names threads, reviews PRs, sets merge order, checks production after each merge, keeps the plan and board true, writes small docs and text fixes itself | pushes to `main`, merges, writes large features itself |
| **Engineers** (one thread per task) | build one task on its own branch to the plan's Definition of Done, keep their PR up to date with `main`, message the lead | merge, push to `main`, wander outside their task |

## 3. Principles

1. **Simple, neat, thorough** (plan 2.5): the simplest design that fully meets the spec, done completely, clean in the
   app and in the code.
2. **One branch per change that could ship on its own**, kept small and merged quickly (plan 2).
3. **Verify, don't trust.** A thread's "all green" is checked with `gh api` before Mike hears it. A live change is
   checked on the live site after it deploys. Fetch before comparing with `origin/main`: stale refs have misled us before.
4. **The repo is the memory.** The plan, the tracking board, this page and the changelog hold the state. Chat doesn't.
5. **Safety:** no secrets, `.env`, backups or member data in the repo (it's public). Never paste the database URL
   anywhere. Migrations are additive and wait for Mike's backup.

## 4. The loop for every task

1. **Queue it.** Use a suggested-task card (or paste text if cards are unavailable) built from plan section 10, plus:
   context since the spec was written, files that other running tasks touch, the next free migration number, Mike's
   standard with task-specific polish notes, the changelog line, and "message the lead when ready".
2. **Name and tag the thread** as soon as it starts (plan 2.2a): `OAPP · <ID> · <branch> · <what>`, tags `oapp` and
   `wave-N`.
3. **Review the PR** when the thread says it's ready:
   - `--stat` and the file list first: is everything in scope?
   - Read the core files (the new logic, security and permission changes, migrations).
   - For a move-only refactor, prove it with a script: every changed line is a `package`, `import` or visibility line.
   - Check privacy and permissions against plan 2.5, and that the CHANGELOG line is there.
   - Send the thread a short approval or a precise fix list.
4. **Tell Mike** in this shape: **"✅ Ready to merge #N, <ID>: <what>"**, three or four plain bullets (what changes for
   people, checks, anything special such as "backup first"), and what happens after.
5. **After he merges:**
   - Confirm it with `gh api`.
   - Check `/api/health/database`, and the change itself on the live site once Render deploys (about 10 minutes).
   - Tag the thread `done`.
   - Update the board on the wave's docs branch (section 5).
   - Name what's next.

## 5. Merge order

- `main` requires branches to be **up to date**, so every merge sends the other open PRs back through CI (about
  3 minutes). Merge **one at a time**. When two are ready, merge the one that is already clean; don't wait.
- Big moves (refactors) go first, so feature branches rebase onto them early.
- **A PR with a migration waits for Mike's backup** (`scripts/backup.ps1`). Remind him in the "ready" message.
- **Fewer PRs** (Mike, 8 Dec): one PR per task, opened when it's finished (plan 2.4). The lead's own docs (board,
  plan, handoff) go as commits on one branch per wave, `docs/wave-N`, and reach `main` in **one PR at the end of the
  wave** with the handoff. Each merge costs every other open PR a CI run, so this saves runs and Mike's clicks. Open
  it earlier only when an engineer must read something from `main`; the task card usually carries it instead.
- CHANGELOG conflicts are normal: keep both lines, newest on top.
- **One release per wave step** (Mike, 9 Dec): v0.5.1 is everything through Wave 5.1, v0.5.2 is T20, and so on.
  When a step's last PR merges, the lead moves that step's CHANGELOG lines under `## vX.Y.Z (date)` on `docs/wave-N`,
  with `<!-- commit: <merge sha> -->` under it, and opens the docs PR then (small, so worth the exception to one PR
  per wave). When it merges, the release workflow tags that commit and publishes the release. Cloud sessions can't
  create releases (HTTP 403); the workflow can.

## 6. Talking to Mike

- Lead with what he has to do: **"For you now:"** and **"Next time I need you: ~N minutes"**. He plans his studying
  around it.
- Plain words, short. Explain new terms the first time. Tables for comparisons.
- Batch his questions, each with a suggested answer, so he can reply "1 yes, 2 yes".
- When he asks a question, answer it directly first, then recommend.
- Don't report routine progress. Do report failures, risks and surprises right away.

## 7. Keeping usage low

- **A new lead each wave.** The lead re-reads its whole conversation on every check-in, so a long lead gets expensive.
  Hand off when no thread is mid-task and expecting the old lead's messages (or tell running threads the new lead's
  session). See section 9.
- **Start the next lead before compacting** (Mike, 9 Dec). At about two-thirds of the context window, write the
  handoff, open the docs PR, start the next lead yourself with `create_session` (the section 9 message as its
  prompt, plus the current state), and tell Mike. Never let a lead compact: a summary loses what the repo doesn't hold.
- **Engineers do the heavy work** in their own threads. The lead reads diffs and key files, not whole folders.
- **Wait with background watchers**, not repeated checks: one small script that exits when a PR is clean or merged, or
  when a live change appears.
- Read narrowly: `git show origin/main:<file>`, `--stat`, `grep`, `sed -n`. Don't re-read files you have already seen.
- No subagents unless Mike asks. Threads are the team.

## 8. Tools and commands

```bash
# A PR's state, files and checks
gh api repos/MikeDoesDev/OAPP/pulls/<n> --jq '"\(.mergeable_state) \(.merged) \(.head.sha[0:7])"'
gh api "repos/MikeDoesDev/OAPP/pulls/<n>/files?per_page=100" --jq '.[] | "\(.status) \(.filename) +\(.additions) -\(.deletions)"'
gh api "repos/MikeDoesDev/OAPP/commits/<sha>/check-runs?per_page=100" --jq '.check_runs[] | "\(.name) \(.conclusion)"'

# CI on main, and re-running only the failed jobs (Maven Central sometimes answers 429)
gh api "repos/MikeDoesDev/OAPP/actions/runs?branch=main&per_page=4" --jq '.workflow_runs[] | "\(.id) \(.head_sha[0:7]) \(.conclusion)"'
gh api -X POST repos/MikeDoesDev/OAPP/actions/runs/<run_id>/rerun-failed-jobs

# Production
curl -s https://one-army-points.onrender.com/api/health/database
```

- `gh` works through REST only (`gh api`). `gh pr` and GraphQL are refused. Mark a PR ready with
  `gh api -X POST repos/MikeDoesDev/OAPP/pulls/<n>/ccr/ready_for_review`.
- The lead's own docs branches live in a git worktree under the scratchpad, so the lead's checkout stays put.
- Playwright in cloud containers: use an out-of-repo config with
  `launchOptions: {executablePath: '/opt/pw-browsers/chromium'}` (plan 2.6).
- The cloud environment "OAPP" allows `one-army-points.onrender.com`, so live checks work.
- **Releases** (S7, S7a): `.github/workflows/release.yml` tags and releases each new `## vX.Y.Z` heading in
  CHANGELOG.md. It pushes tags with the repository secret `RELEASE_TOKEN` (Mike's fine-grained token: Contents and
  Workflows, OAPP only, **expires December 2027**; GITHUB_TOKEN is refused because the tagged commits change workflow
  files). To re-run: `gh api -X POST repos/MikeDoesDev/OAPP/actions/workflows/release.yml/dispatches -f ref=main`.

## 9. Handing off to a new lead

**Outgoing lead:**
1. Finish the tracking board (plan section 9) and the handoff below on `docs/wave-N`, open its one PR, and have Mike
   merge it.
2. Add one to three lines to the recommendations log.
3. Give Mike this message to paste into a new cloud thread on `MikeDoesDev/OAPP`. The outgoing lead fills in the
   wave and names the threads still running. The new lead names itself `OAPP · lead · wave-N` and tags itself `oapp`
   and `lead`.

```text
You are the lead engineer on One Army Points (repo MikeDoesDev/OAPP), taking over for wave <N>.
Read docs/lead-playbook.md on main in full (especially the handoff at the bottom), then sections 2, 5, 8 (only the
tasks named in the handoff) and 9 of docs/delivery-plan.md. Don't read old conversations; the repo is the memory.
Then: name and tag yourself, find running threads by title (list your sessions; titles start with "OAPP ·"), send
each one your session so they message you, and tell me in a few lines what's next and when you'll need me.
```

The outgoing lead starts the new lead itself with `create_session` (section 7), tells running threads its session,
and tells Mike; the message above is the fallback if that fails.

**Incoming lead:** read only what the message says, confirm the board against GitHub (`gh api` the open PRs), and
start the loop.

## 10. Known gotchas

- **Maven Central 429** in the `docker` job is infrastructure. Re-run the failed jobs; never change code for it.
- **Stale `origin/main`** made a lead once misreport the state. Always `git fetch` first.
- **The lead can't push to `main`**: the classifier blocks it, and that's intended. Everything goes through a PR.
- **Playwright's browser version** doesn't match the container's. Use the `executablePath` config above.
- **Strict up-to-date** means a watcher must key on `mergeable_state == clean`, not on green checks: a branch can be
  green but behind.
- **Usage limit:** a thread that hits Mike's usage limit ("5-hour limit") stops mid-task and doesn't resume on its
  own. After the reset, send it one message to carry on from where it stopped.

## 11. Recommendations log

Newest first. Each lead adds one to three when handing off; Mike reads them at the start of a wave.

- **End of Wave 7 (10 Dec, night):**
  - Check a new feature against the earlier privacy rules before queueing it: T38 as first written ("officers remove
    any group post") couldn't work, because officers can't see group posts. Asking Mike turned it into reports.
  - Ask Mike the "who receives it" question for anything that sends messages: he wanted a Slack channel, not DMs to
    everyone, and the DMs were already built.
  - Merge migrations in number order (V51 before V52): Flyway refuses a lower number after a higher one.

- **End of Waves 3–4 (8 Dec, evening):**
  - Start a new lead for Wave 5 with the starter message in section 9; this lead's context is spent.
  - Message each thread when it's its turn: threads don't wake on merges to `main`, and updating only the next PR in
    the queue saves CI runs.
  - Run the conflict-marker grep before pushing any merge from `main` (a marker reached `main` once, from #16).
  - Run T8b (gzip) first in Wave 5: it's the biggest speed win left, and it's small.
- **Wave 3 (8 Dec):**
  - Switch to a new lead per wave (this page makes it cheap).
  - Hold the officers' meeting (M5) soon: decisions 1–15 unblock real numbers in the app and the `/rules` page.
  - Queue T8's two backend follow-ups (long-lived cache for `/assets`, one officer waiting-counts endpoint) as a
    small task, T8a.
  - Decide whether the live Google Sheet (T13) moves ahead of Wave 4 once the officers say how they use spreadsheets.

## 12. Handoff (kept current by the outgoing lead)

**As of 30 December 2026: Wave 8 step 8.1 merged. Lead: "OAPP · lead · wave-8 (4)", `session_01EHrDd9DSJbcAaGbTsrc3MN`. Migrations V1–V52 on main; V53 reserved for T47, V54 and D27 onward for T42. Next task ID T49.**

- **Wave 8.1 is merged and released as v0.8.1 (30 Dec):** #66 T41, #67 T40, #68 T44, #70 T48, #71 docs. Next: #69 T47
  Slack messages (V53), then #72 T42 weekly goals (V54). Both are approved. One `oabackup` from Mike covers both if they
  merge within 24 hours of it. **V53 must be live before #72 merges**, or Flyway refuses V53. When a PR is up to date
  and green, label it `who-needed: Mike  -_-` and push-notify Mike.
- **Running threads:** T47 `session_01EHrDdCdMJfmLBt5ZswDisw`, T42 `session_01EHrDdD83ThR8MWmfm38wUj` (done, holding).
- **When T42 is live:** update the member guide's goals section and its page (the thread's wording is in its report
  below), and one release later remove `RetiredGoals`.
  - Wording: goals are for this week, Monday to Sunday: a number of times, or done by a day. Tap a box each time. Copy
    last week's goals on Monday. A week can change until Sunday midnight Central, then moves to Past weeks, which only
    you see. Goals from before are under Past weeks, Earlier goals.
- **T47 grew (Mike, 30 Dec):** `feat/slack-new-event` now builds all three channel event messages in Slack blocks:
  new-event post, a daily 8 am morning update (Mondays add the rest of the week), and a 2-hour alert for every
  event by default. The exact wording is in the lead's message to the thread; copy it into the member guide's Slack
  section. **V53 `events.created_at`** (two statements, so old events stay NULL and are never posted). It waits for
  Mike's backup and merges after the 8.1 PRs. After it merges, an officer switches channel reminders to "Every event".
- **Launch (Mike, 30 Dec): members in about two weeks.** Written: [guide/member-guide.md](guide/member-guide.md) and
  [launch-plan.md](launch-plan.md) (launch Tue 12 January, confirmed by Mike; code freeze Fri 8 January). Each also
  has a private page of Mike's: the guide `279edc56-15c1-449c-be72-bbc59180e838` and the plan
  `ef73b173-be5e-4f18-9913-d3af32867dce`. When a file changes, change its page too (`edit_version`): drop the
  "January" marks as each PR ships, and tick plan items as they're done.
- **Mike wants a phone notification only when he must do something** (30 Dec): a merge, a backup, a decision.
- **Starter issues** are open with the `good first issue` label (Events switch on desktop, iPad launch images).
- **Then:** T43 challenge kinds (8.3). T36 stays deferred.
- **Found, not fixed (8.1):** desktop events switch capped at 280 px; week-grid titles break letter by letter at 320 px;
  the Alumni map switch at 200 % text is unchecked; challenges.spec.ts:181 flakes (checks the request too early);
  T44a: add the push `detail` field to the feed; the notifications test harness doesn't load kit.css/cards.css.
- **Slack:** the bot token is in Render. Direct messages (`slack.enabled`) stay off; Mike confirmed #oapp channel
  posts work.
- **Push is off until officers switch it on.** Mike hasn't tested it on a real phone yet.
- **Contributors** use forks, with no repo role (Mike, 12 Dec). The ruleset needs 0 approvals, so Write access could
  merge; don't give it.
- **Do not roll back past T38 or T29.** Fix forward.
- **Older follow-ups:** iPad startup images; alumni can't edit a saved payout method (`AlumniGate`); Me has no preview
  of the Contact section as others see it; an audit entry for the old client-side Export CSV; a `withdrawn_at` column
  for reimbursements; the reaction double-tap race (T35 note).
- **Mike's open steps:** M3 (Google service account, before T13); M4 (privacy link in Google Branding); M5 (officers'
  meeting with `docs/officer-decisions.md`); weekly backups and deleting backups older than 90 days.
