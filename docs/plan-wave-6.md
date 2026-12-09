# Wave 6 plan: group and goals

Written 8 December 2026 by the Wave 6 planning lead, from Mike's note "Update Leadership portal", his answers and
the Wave 5 lead's suggestions. Engineers read section 2 of [delivery-plan.md](delivery-plan.md) (how we work),
sections 3 and 4 there (deploy checklist and PR template), section 4 of [plan-wave-5.md](plan-wave-5.md) (phone-first
rules, which still apply), section 4 here (this wave's shared rules), and their own task below.

**The goal, in Mike's words:** one challenge everyone pushes together, goals that look good and fit how people
actually set them, quieter reactions, your teammates at the top of Group, and a tracker that builds up over the
semester where your friends can see it.

**Builds on Wave 5:** the spacing and component system (T20), bottom sheets and app feel (T24) and the profile accent
presets (T26). Wave 6 starts when those are merged.

## 1. What Mike asked for, and where it lands

| # | Mike asked for | Task | Branch |
|---|---|---|---|
| 1 | One challenge for everyone: each session logged, the group total adds up (40k + 40k + 40k = 120k lb), groups compete | T28 | `feat/challenge-totals` |
| 2 | Goals in times, minutes, miles or pages per week; deadline goals; set on any day; "3 times a week" as 3 checkboxes; nicer to look at | T29 | `feat/goal-units` |
| 3 | Cheers and comments smaller and more minimalist | T30 | `design/quiet-reactions` |
| 4 | Teammates at the top of Group; tap one to see their goals this week | T31 | `feat/teammate-strip` |
| 5 | A tracker that builds up over the semester, visible to friends (habit cards with a dot grid and Check-in) | T32 | `feat/goal-tracker` |
| 5 | (same idea) The bullet-journal grid: every goal, the whole semester, one screen | T33 | `feat/semester-glance` |

Also part of this wave: a per-goal **"Only me"** switch (T29), so the tracker only becomes visible to the group with
a way to keep personal goals personal.

## 2. Where the lead would do it differently

Mike asked to be challenged. The plan already uses these versions; the reasons are here, so he can overrule any of
them. Items marked **(Q n)** are open questions in section 6.

1. **Challenges: rank groups, never members (D14).** The leaderboard shows one bar per group with its total, and "per
   member" beside it. Your own contribution is highlighted on your group's bar ("You: 12,000 lb"), but there is no
   list of members inside a group: that would be a member ranking. The Leadership Officer's review table (who logged
   what) stays as it is, officer-only.
2. **Totals only where adding up makes sense.** Count, rounds, distance and daily formats can rank by total or per
   member. A completion challenge ("everyone finishes the reading") keeps today's capped average, because a total
   of "done" is just a head count that favors big groups. Old challenges keep the scoring they were published with.
3. **"Per member" divides by the group's frozen participants,** not by who logged. Otherwise a group gets a better
   average by having its quiet members stay quiet. This is what makes "per member" a fair choice for the Leadership
   Officer.
4. **A short unit label on the challenge, separate from goal units (Q3).** Pounds, reps and push-ups aren't goal
   units, and a challenge is published rarely by one officer, so a typed label ("lb", 12 characters at most) is
   simpler than growing a list. Goals keep a fixed list of four, because each unit needs its own stepper and
   formatting.
5. **Miles in tenths.** A run is 3.1 miles, so miles accept one decimal. Amounts stay whole numbers in the database
   (tenths of a mile, like cents for money), so the change is additive and the other units are untouched.
6. **A goal set mid-week doesn't start with a miss.** Mike: "set on any day". The week a goal is created shows its
   marks but never counts as a missed week, and doesn't break a streak.
7. **Streaks count weeks, not days (Q5).** "✓ 3 weeks in a row". A daily streak breaks on one missed day, which
   punishes the 3-times-a-week goals that most people set. Weekly matches how goals already work (habits reset each
   Monday) and the attendance streak's spirit: the current week never breaks it, the same as My month today.
8. **Teammate strip: news, not scores (Q6).** It's tempting to put a progress ring around each face. That compares
   people at a glance, which D14 rules out. Instead: teammates in alphabetical order, with a small dot when they have
   something new since you last looked (like stories). Tap for their week.
9. **"Smaller" reactions keep 44 px tap targets.** The chips look smaller; the tappable area around them stays 44 px
   (plan 2.5). Only reactions someone used are shown, plus one "add" button that opens the five. Comments fold to
   "2 comments" until tapped.
10. **The tracker replaces My month (Q4).** Two history screens for the same goals would compete. The tracker has a
    **Day | Month | Semester** switch, as in Mike's reference; its Month view shows what My month shows today ("2 of 4"),
    with the same rules (target in force that week, a week in progress is never a miss, no combined score).
11. **An optional emoji instead of an icon set (Q7).** Mike's reference has an icon per habit. An emoji gives the same
    look with the phone's own keyboard: no icon library to ship, nothing to maintain.
12. **Semester at a glance lives where friends look:** the teammate sheet (T31) and the profile (T26), shown only to
    people in the same group that semester, never to alumni, and never with "Only me" goals. It's a goals-by-weeks
    table, not 31 days, so it fits a 320 px phone.

## 3. Order of work

Wave 5 finishes first: T20 and T24 must be merged before any Wave 6 thread starts, and T26 before T32 and T33.

| Step | Tasks (run together) | Why this order |
|---|---|---|
| 6.1 | **T28** challenge totals · **T29** goal units and Only me · **T30** quiet reactions | Separate files: challenges and the publish form; goals and the goal sheets; the Activity feed. Three threads, under the limit of four. |
| 6.2 | **T31** teammate strip · **T32** goal tracker | Both need T29 (units, the weekly breakdown and Only me). Both touch `Goals.tsx` (T31 the header, T32 your own goal cards): small merges, the second to finish updates from `main` first. |
| 6.3 | **T33** semester at a glance | Needs T32's tracker endpoint, T31's teammate sheet and T26's profile. Small. |

T16 (live updates) and T17 (Slack direct messages), still conditional, move to Wave 7.

## 4. Shared rules for this wave (on top of plan 2.5 and Wave 5's section 4)

- **Same-group only.** Goals, logs, trackers and the teammate strip are visible only to members of the same group for
  that semester, checked on the server for every read. Officers and Leadership Officers get no access through their
  role (today's rule). Alumni never see any of it (D6d).
- **"Only me" goals (from T29 on)** never leave their owner: not in the group list, the feed, the teammate sheet, the
  tracker or the glance, and not in counts ("3 goals") either. Every new group query filters them on the server.
- **No member rankings (D14).** Nothing in this wave sorts, scores or compares members. Groups may be ranked in a
  challenge; members may not. Teammates are listed alphabetically.
- **Units format in one place.** One shared helper turns an amount and unit into text ("15 min", "2.5 mi", "1 time",
  "40 pages", and the challenge's label) on the frontend, with a matching one in Java for anything the server writes.
  No unit strings in components.
- **Colors from the presets only.** Goal colors reuse T26's accent presets, checked in light and dark against the T20
  tokens (3:1 against the card for dots, 4.5:1 for any text). No free color picker.
- **Charts are plain CSS grid or SVG**, no chart library. Every grid has a text label for screen readers ("Read my
  Bible: 9 of 12 weeks complete") and a table alternative where it holds more than one goal.
- **Migrations:** `main` has V44 today, so the next free number is **V45**. Wave 5 may take more (T26, T27), so each
  thread takes the next free number on `main` when it opens its PR (plan 2.5).
- **Privacy:** T29 changes who sees what. It updates `/privacy` (and `LAST_UPDATED`), `docs/guide/privacy-notice.md`
  and `docs/decisions.md` (next free D-number; D18 is the last on `main` today) in the same PR. Any later task that
  shows goals somewhere new (T31, T33) adds a line to the same pages.
- **Docs:** each task updates `docs/guide/group-and-leadership.md` and adds a `CHANGELOG.md` line.

## 5. Task specs

### T28: Challenge totals and leaderboard · `feat/challenge-totals`

**Why.** Mike wants one challenge everyone pushes together: each member logs each session, and the group total adds
up (40k + 40k + 40k = 120k lb). Today a challenge scores each member's progress capped at 100% and averages it per
group, so there's no running total and nothing feels like a race.

**How it makes the app better.** Every logged session visibly moves your group's bar. Groups compete on something
people understand at a glance, and the Leadership Officer chooses a fair ranking for groups of different sizes.

**What changes and why.**
- **Scoring modes.** New challenges (count, rounds, distance, daily) rank by **Total** (the default) or **Per
  member** (total ÷ the group's participants frozen at publication), chosen when publishing. Both numbers always
  show; the chosen one ranks. Completion challenges and every existing challenge keep the capped average.
- **Unit label.** Publishing takes an optional short label (12 characters at most: "lb", "push-ups", "miles"). Daily
  challenges show "days". Without a label the number stands alone.
- **Leaderboard card** at the top of the challenge: one bar per group, scaled to the leader, with the total and
  "per member" in small type. Your group's bar is highlighted with your own contribution ("You: 12,000 lb"). No
  member list (section 2.1). Ended challenges show the same card in the results history.
- **Log in one tap.** A **Log** button on the challenge card opens a T24 sheet: amount (with the unit), today's date
  by default, optional note and photo (today's rules). The bar updates at once and rolls back if the server says no.
- **Fresh numbers:** the card refreshes on the T8 tiers, and right after you log.
- **Migration:** `V<next>__challenge_totals.sql` adds to `leadership_challenges`: `scoring` (TEXT NOT NULL DEFAULT
  'CAPPED_AVERAGE', CHECK in 'CAPPED_AVERAGE', 'TOTAL', 'PER_MEMBER') and `unit_label` (TEXT, nullable, at most 12
  characters). Existing rows keep the capped average. Additive.
- **Server:** the standings calculation (`ChallengeService`) gains the two modes; the publish endpoint validates
  scoring against the format. Publishing is audited, as today.

**Tests.** Java: totals and per-member math (decimals for distance, distinct days for daily, removed entries
excluded), per member divides by frozen participants, completion and old challenges unchanged, invalid
scoring/format pairs rejected, unit label length, a member of another group can't log (403). Unit tests for the
leaderboard scaling. Playwright: publish with each mode, log from the sheet, the bar moves, your contribution shows,
results history. Axe scan.

**Done when.** A Leadership Officer can publish a total or per-member challenge with a unit, members log in one tap,
and the leaderboard shows groups (never members) with totals and per member.

---

### T29: Goal units, weekly breakdown and "Only me" · `feat/goal-units`

**Why.** Goals are set in times, minutes, miles or pages, but the app only counts. "3 times a week" is a number in a
small dropdown instead of three boxes to tick. A goal set on Thursday starts with a half week. Mike: "it's pretty
much that, but doesn't look nice". And before the group can see a tracker (T32), members need a way to keep a
personal goal to themselves.

**How it makes the app better.** Goals read the way people say them ("150 min a week", "3 times a week", "study by
Wednesday"), logging takes one tap with the right amount, and every member chooses which goals the group sees.

**What changes and why.**
- **Units:** Times, Minutes, Miles, Pages, chosen when creating a goal (Times by default). Fixed once the goal has a
  log, so history never changes meaning.
- **Quick log by unit:** "+1 time", "+15 min", "+1 mi", "+10 pages". **Log more** opens a sheet with a stepper (steps
  of 1, 5, 0.5 and 1) and today's note field; a negative amount still fixes a mistake.
- **Weekly breakdown:** a Times habit with a target of 7 or less shows one box per time (☐☐☐ → ☑☐☐), drawn from the
  target in force that week (not stored, so editing the target just works). Larger targets and other units show a
  slim bar with "90 of 150 min".
- **Set on any day:** the week a goal is created never counts as a miss (section 2.6). Its boxes still fill.
- **Deadlines:** a "Due Wed" chip on the card (a date further than a week away shows "Due 14 Dec"); it turns amber on
  the last day and quietly says "Past due" after. No reminders in this task.
- **"Only me":** a switch in the goal sheet ("Show to my group", on by default, as today). An Only me goal and all its
  logs, photos and comments disappear from every group view and count, on the server. Switching it back shows it
  again; nothing is deleted, and teammates' earlier comments return with it.
- **Migration:** `V<next>__goal_units.sql` adds to `personal_goals`: `unit` (TEXT NOT NULL DEFAULT 'TIMES', CHECK in
  'TIMES', 'MINUTES', 'MILES', 'PAGES') and `visibility` (TEXT NOT NULL DEFAULT 'GROUP', CHECK in 'GROUP', 'ONLY_ME').
  Miles are stored in tenths (section 2.5) in the existing whole-number columns. Existing goals are unchanged.
  Additive. (Rollback note: an older release would show a new 2.5-mile log as 25; only Miles goals made after the
  merge are affected.)
- **Privacy:** `/privacy` and `docs/guide/privacy-notice.md` ("your goals are visible to your group unless you set
  them to Only me"), and a D-entry in `docs/decisions.md`.

**Tests.** Java: each unit's validation (tenths for miles), unit fixed after the first log, Only me goals absent from
every group endpoint (list, feed, photos, comments, counts) and still visible to the owner, a teammate asking for an
Only me goal directly gets 404, the creation-week rule. Unit tests: unit formatting, the breakdown from a target,
the due-date chip. Playwright: create in each unit, quick log, the stepper sheet, the boxes filling, Only me hiding a
goal from a teammate's view. Axe scan.

**Done when.** Goals have units, log in one tap with the right amount, show their weekly boxes, and each member
controls which goals the group sees, with the privacy page saying so.

---

### T30: Quiet reactions and comments · `design/quiet-reactions`

**Why.** Five reaction buttons, a cheer, a "who reacted" line and open comments on every post make Activity busy.
Mike asked for something smaller and more minimalist.

**How it makes the app better.** The feed reads like a modern app: content first, reactions as small chips, and
comments one tap away.

**What changes and why.**
- **One reaction bar** for posts and goal updates: only the reactions someone used, as small chips (emoji and count,
  yours tinted), then one round "add reaction" button that opens the five in a small popover (a T24 sheet on narrow
  phones).
- **Goal-update cheers** look the same: a 👏 chip with its count. The data model doesn't change (one cheer each).
- **Who reacted** moves from a line of text to a sheet: long-press or tap the count to open it.
- **Comments** fold to "2 comments" with the newest one shown in one line; tap to open the thread and reply.
- **Size:** chips are visually small, but each keeps a 44 px tap area (section 2.9). Spacing and type from T20.
- No migration, no server change. Optimistic updates as T24 set up.

**Tests.** Playwright: add and remove a reaction, the popover, who-reacted sheet, cheer chip, comments fold and
expand, 320 px fit, reduced motion. Axe scan (button names: "React with fire, 3 people").

**Done when.** Posts and goal updates use the one quiet reaction bar, comments are folded, and nothing lost a feature
or a tap target.

---

### T31: Teammate strip and their week · `feat/teammate-strip`

**Why.** Mike wants the group's people at the top of Group, and a quick way to see what a teammate is working on this
week. Today teammates' goals are one long list.

**How it makes the app better.** Group opens with faces, like a group chat. One tap shows a friend's week, which is
the moment to cheer them on.

**What changes and why.**
- **Strip** at the top of Group → Goals: teammates' photos and first names, alphabetical (D14), scrolling sideways
  inside its own box (T19). A small dot marks a teammate with new goal activity since you last opened their week.
  "Last opened" is stored on the device (no server table): the dot is a nicety, not a record.
- **Their week** (a T24 sheet): their goals this week with units and the weekly boxes from T29, deadlines, and their
  latest update with the T30 reaction bar to cheer it. No points or attendance (unless the existing officer switch
  for category progress is on, which already shows its own card), and no Only me goals.
- **Server:** `GET /api/group/{semester}/members/{memberId}/week`, same-group check first, Only me filtered, 404 for
  anyone outside the group.
- **Privacy:** one line in `/privacy` and the guide ("teammates can open your week"), as it's a new place goals appear.

**Tests.** Java: same group sees the week, another group and alumni get 403/404, Only me goals absent, officers get
nothing through their role. Playwright: the strip at 320 px, alphabetical order, opening a week, the dot clearing
after viewing, cheering from the sheet. Axe scan.

**Done when.** Group opens with the teammate strip, a tap shows that teammate's week, and only same-group members can
see it.

---

### T32: Goal tracker · `feat/goal-tracker`

**Why.** Mike wants a tracker that builds up over the semester and that friends can see. His reference: one card per
habit, in its own color, with a dot grid like GitHub's, a Check-in button and a streak. His second message (8 Dec,
a phone screenshot of a habit app, not committed: third-party picture, public repo) is the look he wants for the
whole goals section. What it shows:
- a screen of stacked dark cards, one per habit, each with a colored icon and title
- on each card, a dot grid covering the whole period (month labels on top, Sep … Mar), weeks as columns and 7 days as
  rows: done days in the habit's color, the rest grey, so the card fills up over time
- top right of each card: a flame streak count, a day count, and a square check button in the habit's color (a
  number on it when a habit is checked more than once a day)
- a three-way switch at the top that changes how much time every card shows. The reference says Single, Weekly,
  Yearly; Mike wants **Day | Month | Semester** (8 Dec: "pay close attention to the top"), and a round "+" button to
  add a habit

**How it makes the app better.** Your own goals become a visible record of a semester's work. Checking in on the card
is logging, so the tracker is the place you already go, not a second screen. And no score compares anyone.

**What changes and why.**
- **Your goal cards** (Group → Goals → My goals) become tracker cards, laid out like Mike's screenshot:
  - header row: the goal's emoji and title on the left; on the right the streak ("🔥 3 wk", section 2.7) and the
    **Check-in** square in the goal's color
  - **Check-in** = today's quick log from T29. Once today is logged it shows a tick; a Times habit checked more than
    once today shows the count ("2"); long-press opens the Log more sheet
  - the card's body depends on the Day | Month | Semester switch (below). Past days without a log and future days are
    grey, so the card visibly fills up
  - in Month and Semester, the unit and this week's boxes from T29 ("☑☑☐ this week") in small type under the grid
- **Day | Month | Semester switch** at the top of My goals (a segmented control, T20 style). It changes the time span
  on every card at once; the header row and Check-in stay the same in all three. It remembers your last choice and
  starts on **Semester**, the reference's look.
  - **Day:** compact cards for logging: today's Check-in, this week's T29 boxes or bar ("☑☑☐", "90 of 150 min"), and
    the deadline chip. The fastest way through "did I do it today?".
  - **Month:** one month as a calendar grid (Monday to Sunday columns, 4–6 week rows, larger dots with the date
    inside), each week's result at the row's end ("2 of 4", the target in force that week). Arrows or a swipe on the
    grid step through the semester's months (days outside the semester are blank). This is My month's content, now
    inside the tracker (Q4).
  - **Semester:** the reference's view: **weeks as columns × 7 days as rows**, month initials on top, covering the
    whole semester from its dates (about 16 × 7 dots, 230 px wide, so it fits 320 px with no sideways scrolling;
    the dots aren't tap targets, the card is). Goals belong to a semester's group, so this is a goal's whole life.
  - Tapping a card in any view opens that goal's detail sheet (history, photos, edit).
- **Add** stays the existing "New goal" button, as a round "+" in the bottom corner on My goals (above the tab bar,
  out of the way of the last card).
- **Both themes:** the cards are dark in dark mode as in the reference, and the same layout on light cards in light
  mode, with dots checked against both (section 4).
- **Shading by kind**, from the existing dated logs (`goal_updates.logged_for`) and target history (`goal_targets`):
  - Weekly habit: a day is filled when logged
  - Reach a number in minutes, miles or pages: three steps by the share of the week's target that day contributed
    (none, some, a lot), not a gradient
  - Do it once: a single dot on its done date
  - Times habits also mark each week's column top with the week's boxes (☑☑☐)
- **My month is retired** (Q4): its rules (target in force that week, a week in progress is never a miss, no combined
  score) move into the Month view; its screen and endpoint go, and the guide says so.
- **Color and emoji** in the goal sheet: the presets from T26 (section 4) and one optional emoji. Goals without a color
  take the next preset in order.
- **Teammates see your tracker cards** read-only in their week sheet (T31), with the same Day | Month | Semester
  switch, limited to the goals of the group you share and never Only me goals.
- **Server:** one endpoint for a member's per-day amounts per goal in a semester:
  `GET /api/group/{semester}/tracker?member=<id>` (yourself, or a same-group teammate; Only me filtered for others).
  One response serves all three views, so switching views needs no new request.
  Streaks and shading are computed in one place (Java), with the week rules from `GoalMonth`.
- **Migration:** `V<next>__goal_tracker.sql` adds to `personal_goals`: `color` (TEXT, one of the preset keys,
  nullable) and `emoji` (TEXT, nullable, one emoji, at most 16 bytes). Additive. No history table: the logs already
  are the history.
- **Motion:** a newly filled dot pops in 200 ms; with reduced motion it just appears.

**Tests.** Java: per-day amounts and shading steps per kind, streaks (current week never breaks it, the creation week
neither, a target change mid-semester), same-group access only, Only me filtered, alumni 403. Unit tests for the grid
layout (weeks of a semester that starts mid-week). Playwright: check in from a card and see the dot, the count on a second check-in, the Day | Month | Semester switch (each view at 320 px, and the choice remembered), stepping back a month, streak chip,
tapping a week, a teammate's read-only cards, 320 px, reduced motion. Axe scan, including the grid's text label.

**Done when.** Your goals show as color cards with a semester dot grid, Check-in logs, streaks count weeks, teammates
can see the cards, and My month is gone with nothing lost.

---

### T33: Semester at a glance · `feat/semester-glance`

**Why.** Mike's second reference is the bullet-journal grid: every habit, the whole month, one page. That's the view a
friend wants: the whole picture in one screen.

**How it makes the app better.** One look tells you how someone's semester is going across all their goals, without a
score.

**What changes and why.**
- **The grid:** rows are goals (color and emoji), columns are the semester's **weeks** (not days, so it fits 320 px).
  Each cell is shaded in three steps by the share of that week's target reached; a done one-time goal shows a single
  mark in its week. The current week is outlined; future weeks are empty.
- **Where:** in the teammate sheet (T31, a "Semester" tab beside "This week") and on the profile (T26) as a section,
  shown only when the viewer is in the same group that semester. Never to alumni, never Only me goals, and never on
  your profile to anyone else.
- **Accessible:** a real table underneath (goal, then "9 of 12 weeks") for screen readers.
- **Server:** reuses T32's tracker endpoint, summed per week on the client or with a `?by=week` option. No migration.
- **Privacy:** a line in `/privacy` and the guide (the profile shows your semester grid to your group only).

**Tests.** Java (if `?by=week` is added): sums and access rules as T32. Unit tests for the weekly shading. Playwright:
the sheet tab, the profile section shown to a teammate and hidden from another group's member and from an alumnus,
320 px. Axe scan.

**Done when.** Teammates see a goals-by-weeks grid in the sheet and on the profile, and no one outside the group does.

## 6. Mike's answers (8 December)

All eight answered **yes**, as suggested. He also asked for the **Day | Month | Semester** switch from his reference to be
followed closely; T32 is built around it.

1. **"Only me" per goal**, before the group can see trackers? **Yes** (T29; goals show to the group by default, as
   today).
2. **Cards as the main tracker** (with a Day | Month | Semester switch), and the goals-by-weeks grid in the teammate
   sheet and on profiles (same group only)? **Yes.**
3. **Challenge unit**: its own short typed label ("lb"), separate from the four goal units? **Yes.**
4. **The tracker replaces My month** (one history screen, not two)? **Yes.**
5. **Streaks in weeks** ("3 weeks in a row"), not days? **Yes.**
6. **Teammate strip** alphabetical with a "something new" dot, no progress rings? **Yes.**
7. **An optional emoji** as each goal's icon, instead of an icon set? **Yes.**
8. **Build the habit tracker inside One Army Points, not as a second app.** **Yes** (T32). Mike asked
   (8 Dec) whether to build a separate, simple habit app that links to this one. Inside wins on every count that
   matters here:
   - **One login and one set of data.** A second app needs its own sign-in, hosting and database, and a sync with this
     one to show trackers to the group. That's the hard part, and it's where privacy bugs happen.
   - **The group is the point.** Teammates seeing your tracker, cheering it and the teammate strip (T31) only work
     where the group lives.
   - **It's already most of the way there.** Goals, dated logs and target history exist; T29 and T32 are two
     medium-sized tasks.
   - **The simple-file idea still fits** as a later, small task: "Download my tracker" (CSV, owner only), so a member
     keeps their own record after they graduate.
