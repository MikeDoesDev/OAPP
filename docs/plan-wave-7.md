# Wave 7 plan: reach and reliability

Written 10 December 2026 by the Wave 7 lead, from the Wave 6 handoff (lead-playbook section 12) and the candidates
it lists. **Draft: waiting for Mike's answers (section 6).** No thread starts until they're in.

Engineers read section 2 of [delivery-plan.md](delivery-plan.md) (how we work), sections 3 and 4 there (deploy
checklist and PR template), section 4 of [plan-wave-5.md](plan-wave-5.md) (phone-first rules) and section 4 of
[plan-wave-6.md](plan-wave-6.md) (group and goals rules), which all still apply, then section 4 here and their own task.

**The goal:** the app reaches people when it matters (push reminders), works where signal doesn't (offline
check-in), lets members keep their own record, and sheds the loose ends Waves 5 and 6 left behind.

**Builds on:** T9 (push devices), T10 (rotating QR), T32 and T33 (the goal tracker). All merged.

## 1. Candidates, and where they land

| # | Candidate | Task | Branch | Lead's view |
|---|---|---|---|---|
| 1 | Flaky reaction test (`group-feed.spec.ts:51`, about 1 in 8 runs on `main`) | T35 | `test/flaky-reaction` | **Do first.** Every red re-run costs a CI run and a look. Test-only. |
| 2 | Web Push, part 2: real notifications and reminders | T12 | `feat/push-reminders` | **Do.** Spec in delivery-plan section 8, plus an off switch for the RECAP item. Needs M2 (VAPID keys) to test on a real phone. Migration V49. |
| 3 | Offline check-in queue | T14 | `feat/offline-checkin` | **Do.** Spec in delivery-plan section 8. Frontend only. |
| 4 | "Download my tracker" (CSV, owner only) | T36 | `feat/tracker-download` | **Do.** Small; members keep their record after they graduate (plan-wave-6 answer 8). |
| 5 | Loose ends from Waves 5–6 | T37 | `refactor/wave-7-tidy` | **Do.** One small clean-up PR (section 5). |
| 6 | Slack direct messages | T17 | `feat/slack-dm` | **Only if** the One Army Slack can install an app. Must follow T12 (reuses its job). |
| 7 | Live attendance without polling (SSE) | T16 | `feat/live-updates` | **Park.** No sign the live count feels slow since T8; measure at real events first. |
| 8 | Officers remove group posts, with an audit entry | T38 | `feat/officer-post-removal` | **Do, small**, if Mike agrees: today a bad post stays up until its author deletes it. |

## 2. Where the lead would do it differently

1. **Ship push before Slack.** T17 reuses T12's job and delivery keys. Building both at once means one rewrites the
   other's tables.
2. **T16 stays parked.** SSE on a single free server that sleeps adds a moving part for a problem nobody has
   reported. If officers say the Display screen lags, it comes back.
3. **Clean-up as one task, not seven.** Each loose end is minutes of work; seven PRs would cost seven CI runs per merge.

## 3. Order of work

| Step | Tasks (run together) | Release | Why this order |
|---|---|---|---|
| 7.0 | **T35** flaky test | (rides with 7.1) | Green CI for everything after it. One small thread, can start today. |
| 7.1 | **T12** push reminders · **T14** offline check-in · **T36** tracker download | v0.7.1 | Separate files: a new backend job and migration; the check-in screen and service worker; a goals endpoint and button. Three threads. |
| 7.2 | **T37** tidy-up · **T38** officer post removal | v0.7.2 | T37 touches shared styles; it goes after 7.1 so it doesn't collide with T14's screen work. |
| 7.3 | **T17** Slack DMs (only if answer 7 is yes) | v0.7.3 | Needs T12 merged. |

## 4. Shared rules for this wave

- Everything in plan 2.5 and the Wave 5 and 6 shared rules: no member rankings (D14), alumni get no points data
  (D6d), "Only me" goals never leave their owner.
- **Migrations:** Wave 6 ended at V48, so the next free number is **V49** (T12 expects to take it). Each thread takes
  the next free number on `main` when it opens its PR.
- **Decisions:** next free D-number is **D23**.
- **Push and Slack never send what the feed wouldn't show.** Same permission checks, same privacy filters.
- **Docs:** each task updates its guide page and adds a `CHANGELOG.md` line.

## 5. Task specs (new tasks; T12, T14, T16, T17 are in delivery-plan section 8)

### T35: Fix the flaky reaction test · `test/flaky-reaction`

**Why.** `frontend/e2e/group-feed.spec.ts` (the reaction test near line 51) fails about 1 in 8 runs on `main`.
**What.** Find the race (likely the optimistic update and the mocked write landing in either order, or the sheet
animation on phones) and fix the test, or the component if the race is real for people. Don't add retries or
longer timeouts to hide it. **Done when** the spec passes 40 runs in a row on desktop and phone
(`--repeat-each=20`), with the cause named in the PR.

### T36: Download my tracker · `feat/tracker-download`

**Why.** A member's tracker is theirs; they should be able to keep it after they graduate.
**What.** `GET /api/goals/tracker.csv?semester=<id>`, **owner only**: one row per goal per day logged (date, goal,
amount, unit, note), "Only me" goals included since it's the owner's own data. Reuses `Csv.java`. A "Download my
tracker" row at the bottom of the tracker. Alumni can download their own history (it's their record, not points).
Rate-limited by the existing filter. **Tests:** another member gets 403; Only-me goals included for the owner;
the file opens cleanly in Sheets/Excel (UTF-8 BOM, quoted fields).

### T37: Wave 5–6 tidy-up · `refactor/wave-7-tidy`

One PR, no behavior change except the last two bullets:
- Remove unused Gladiator Dash styles: `.gd-panel`, `.gd-text`, `.gd-list` in `styles.css`; `.gd-row .check-text`,
  `.gd-row-action`, `.gd-request-list`, `.gd-summary` in `screens.css` (grep first; delete only what's unused).
- Remove LeadershipController's goal endpoints unused since V17 (prove no caller in the frontend).
- Serve icons with a long cache instead of `no-store` (`StaticFileCaching`).
- One canonical navy: `#070552` in the app; note in `docs/brand/` that the PNGs use `#030048`.
- If Mike answers yes to question 6: hide the tracker's own Day | Month | Semester switch inside the teammate sheet.
- If Mike answers yes to question 9: hide the semester recap for members with no attended events.

### T38: Officers remove group posts · `feat/officer-post-removal`

**Why.** A post that breaks the community rules (decision 15) can only be removed by its author today.
**What.** Officers with the existing `posts` switch (Positions) can remove any group post; no new switch; the author sees "Removed
by an officer". Every removal is written to `AuditLog`. Soft delete if it needs a column (next free migration).
**Tests:** a member without the permission gets 403; the audit entry is written; the post disappears from the feed.

## 6. Questions for Mike (suggested answers in bold)

1. Start **T35** (the flaky test fix) today, before the rest is decided? **Yes.**
2. **T12** push reminders: is M2 done? Check by opening Me → Settings → Notifications on your phone: do you see
   "Phone notifications"? **(Needs your check, ~2 minutes.)**
3. **T14** offline check-in in 7.1? **Yes.**
4. **T36** "Download my tracker" (owner only, CSV) in 7.1? **Yes.**
5. **T37** one tidy-up PR for the Wave 5–6 loose ends? **Yes.**
6. The teammate sheet has two "Semester" controls (its tabs and the tracker's switch). Hide the tracker's switch
   there? **Yes.**
7. **T17** Slack DMs: can the One Army Slack install an app (you or a workspace admin)? **Park until you know.**
8. **T16** live attendance: park until officers report the live count feels slow? **Yes, park.**
9. Hide the semester recap for members who attended no events? **Yes.**
10. **T38** officers can remove group posts (audited)? **Yes.**
