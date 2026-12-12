# Wave 8 plan: weekly goals, group challenges and polish

Written 12 December 2026 by the Wave 7 lead, from Mike's walkthrough of the app (12 Dec). **Draft: waiting for
Mike's answers (section 6).** No thread starts until they're in.

Engineers read section 2 of [delivery-plan.md](delivery-plan.md) (how we work), sections 3 and 4 there (deploy
checklist and PR template), section 4 of [plan-wave-5.md](plan-wave-5.md) (phone-first rules), section 4 of
[plan-wave-6.md](plan-wave-6.md) (group privacy rules), section 4 here, and their own task.

**The goal, in Mike's words:** every Monday the group sets goals together for the week ("work out 4 times", "finish
studying by Tuesday", "call my mom 4 times") and checks them off as the week goes; every Tuesday at the general
meeting each group is given a challenge (a Murph, the most pounds lifted, a home-cooked meal: anything). Simple,
weekly, and it should look and feel like a real phone app.

## 1. What Mike asked for, and where it lands

| # | Mike's feedback | Task | Branch |
|---|---|---|---|
| 1 | Pull down on Home (and the other main screens): the page slides down and a loading space opens at the top, like Snapchat, and stays until the refresh is done | T40 | `design/pull-to-refresh-v2` |
| 2 | Events: the List / Day / 3 days / Week / Month switch spans the whole row on phones | T41 | `design/events-view-switch` |
| 3 | Goals: drop the Day / Month / Semester tracker; goals are weekly and you check them off | T42 | `feat/weekly-goals` |
| 4 | Challenges: a weekly group challenge of any kind (everyone does it, or the group adds up a total) | T43 | `feat/challenge-kinds` |
| 5 | Notifications look like real notifications (cards, like the phone's notification center) | T44 | `design/notification-cards` |
| 6 | Open the project to other people working on it | T45 | `docs/contributing` |
| 7 | General members shouldn't see the Leadership Portal button | none | already so (below) |
| 8 | Alumni: not started | Wave 9 | discovery first (section 7) |

**Already true (7):** the Leadership Portal button shows only to members whose position runs challenges
(`Positions.leadsChallenges`). Mike sees it because he holds such a position. No change needed.

**Kept as they are (Mike likes them):** the launch screen, Events (and search), the Group join and "no group" states,
Activity, the People page and profile customization, and the accountability buddy.

**Small items carried from Wave 7** (in section 3 if Mike agrees): T46 flaky QR test, T47 "New event" post in
`#oapp`, T48 check-in saved with no signal at all.

## 2. Where the lead would do it differently

1. **Goals get simpler, not removed.** Two kinds cover every example Mike gave: **"N times this week"** (work out 4
   times → four boxes to tick) and **"Done by <day>"** (finish studying by Tuesday → one box with a due day). Units
   such as miles or minutes go away for new goals; the challenge (T43) is where totals live.
2. **Monday is fast.** A "Copy last week's goals" button, so the Monday session is editing, not retyping.
3. **Old data stays.** No goal, log or tracker data is deleted. New goals use the weekly shape; the old views are
   removed from the screens. Migrations stay additive (plan 2.5), so a rollback still works.
4. **Challenges are one model with two kinds**, not one-off features: **Everyone does it** (each member marks it done;
   the group's score is how many finished) and **Group total** (members log amounts; T28's totals). Leadership
   Officers pick the kind when they publish the Tuesday challenge. Groups may be ranked; members never are (D14).
5. **Notifications first, then goals.** T40, T41 and T44 are visual and small, so members feel progress within days
   while the goals rework (larger) is reviewed carefully.
6. **Contributors before the big rework.** If others join during Wave 8, the contributing guide (T45) should exist
   before they open their first pull request.

## 3. Order of work

| Step | Tasks (run together) | Release | Why this order |
|---|---|---|---|
| 8.1 | **T40** pull to refresh · **T41** events switch · **T44** notification cards · **T45** contributing guide (lead) | v0.8.1 | Separate files: the screen shell; the events calendar; the notification center; docs. Quick, visible wins. |
| 8.2 | **T42** weekly goals | v0.8.2 | Needs Mike's answers 3–6. Touches Goals, the tracker and the teammate sheet, so it runs alone in that area. |
| 8.3 | **T43** challenge kinds | v0.8.3 | Shares the Group screens with T42; starts when T42 is merged. |
| any | T46, T47, T48 (if Mike agrees) | with the step they finish in | Small and in other files. |

At most four threads at once (plan 5).

## 4. Shared rules for this wave

- Everything in plan 2.5 and the Wave 5 and 6 shared rules: same-group only for goals and challenges, "Only me" goals
  never leave their owner, no member rankings (D14), alumni get no points data (D6d).
- **Weeks run Monday to Sunday, Central time** (as goals do today). The challenge week follows Mike's answer 5.
- **Migrations:** Wave 7 ended at V52; next free **V53**. Additive only. **Decisions:** next free **D27**.
- **Docs:** each task updates its guide page and adds a `CHANGELOG.md` line. T42 and T43 update
  `docs/guide/group-and-leadership.md` and, if visibility changes, `/privacy`.
- **Phone first:** 44 px targets, light and dark, reduced motion respected, new screens in the axe scan.

## 5. Task specs

### T40: Pull to refresh that moves the page · `design/pull-to-refresh-v2`

**Today:** a small spinner bubble floats over the page while it refreshes (T24a); the page doesn't move.
**Change:** pulling down from the top moves the whole screen down with the finger (resisting as it goes). The space
that opens at the top shows the One Army mark with a spinner. Past the threshold, letting go **keeps the space open**
while the screen reloads, then the page slides back up. Same on Home (Progress), Events and Group.
**Keep:** touch only; ignored inside sheets, sideways swipes and when not at the top; reduced motion shows the spinner
without moving the page; the spinner shows at least 400 ms.
**Done when:** it feels like a native app on iPhone and Android widths, with Playwright touch tests for open, hold
and return.

### T41: Events view switch across the whole row · `design/events-view-switch`

On phones, the List / Day / 3 days / Week / Month control becomes a full-width segmented control with equal segments,
on its own row; the date arrows and "Today" move to the row below. Desktop keeps today's layout. 320 px must fit
without sideways scrolling (T19 rule).

### T42: Weekly goals · `feat/weekly-goals`

- **Two kinds:** "N times this week" (1–14 boxes) and "Done by <day>" (one box, due Mon–Sun this week). Title, optional
  emoji and color (T26 presets), and "Only me" stay.
- **One screen:** this week's goals as cards with boxes to tick; the week's progress at the top ("7 of 10 done").
  Teammates see the same cards in the teammate sheet (same-group, Only-me hidden).
- **Monday:** goals start empty each week; **Copy last week's goals** copies titles and kinds with no boxes ticked.
- **Removed from the screens:** the tracker's Day / Month / Semester views and the semester grid (T32, T33), and units
  for new goals. Past weeks: per Mike's answer 4.
- **Data:** additive migration (V53 or next) for the weekly shape; existing goals and logs untouched.
- **Tests:** ticking and unticking, Done-by after its day, the week rollover in Central time, copy last week,
  Only-me privacy in every new query, teammate sheet, 403 outside the group.

### T43: Challenges of any kind · `feat/challenge-kinds`

- **Leadership Officers publish the weekly challenge** for all groups (as today), choosing:
  **Everyone does it** (e.g. a Murph, a home-cooked meal: each member marks "Done"; group score = members done ÷ group
  size) or **Group total** (e.g. pounds lifted: today's T28 totals, ranked by Total or Per member).
- **Members:** the challenge card on Group shows what to do, the deadline, their group's progress and the group
  standings; one tap to mark done (or log an amount).
- **Week:** per Mike's answer 5. Results stay visible until the next challenge is published.
- **Tests:** both kinds, ranking only groups, the deadline, permissions (only challenge leads publish), 403 outside
  the group.

### T44: Notifications that look like notifications · `design/notification-cards`

The notification center (and "Your updates") becomes a list of cards like a phone's notification center:
- Each card: a type icon in a colored circle (request, post, poll, event, recap, buddy), a bold title, one line of
  detail ("Your absence for Thursday's meeting was excused"), a relative time ("2 min", "1 h", "Yesterday", then the
  date), and an unread dot. The whole card is one tap target that opens the screen.
- Grouped under **Today**, **Yesterday** and **Earlier**; **Mark all as read** at the top; a friendly empty state.
- Swipe left to mark one as read on phones (with a button alternative for accessibility).
- Uses the T20 tokens and Card; light and dark; no change to what is shown or to who sees it.

### T45: Opening the project to contributors · `docs/contributing` (lead)

`CONTRIBUTING.md` at the repo root: what the app is, how to run it locally, how tasks, branches and pull requests work
(plan 2), the Definition of Done, code style and privacy rules, and how to pick up a task. Issue templates (bug,
feature), a `good first issue` label with a few starter issues, and a `CODEOWNERS` file so Mike reviews by default.
**Access stays with Mike:** contributors get GitHub access only (no Render, Supabase, Google or Slack), and only
Mike merges (section 6, answer 8).

### T46–T48: carried small items

- **T46** `test/qr-decode`: make `RotatingQrTest.theQrImageCarriesTheCurrentAddress` deterministic (fixed code).
- **T47** `feat/slack-new-event`: "New event: <name>, <day> at <time>" in `#oapp` when an event is created (not for
  calendar-only or cancelled events), behind the channel switch.
- **T48** `feat/offline-identity`: remember the signed-in member on the phone so a check-in link opened with no signal
  at all can still be saved (T14's open proposal).

## 6. Questions for Mike (suggested answers in bold)

1. **T40** should the loading space show the One Army mark with a spinner? **Yes.**
2. **T44** notifications grouped Today / Yesterday / Earlier, with swipe to mark read? **Yes.**
3. **T42** two goal kinds only, "N times this week" and "Done by <day>"? **Yes.**
4. **T42** past weeks: show a simple list ("Week of Dec 1: 8 of 10 done"), or nothing? **A simple list.**
5. **T43** the challenge week: Tuesday (meeting) to the next Monday night? **Yes.**
6. **T43** photo proof for "Everyone does it"? **Not now** (privacy and storage; can add later).
7. **T46–T48** include the three small items? **Yes.**
8. **T45** who will work on it, and with what access? **GitHub access only; Mike stays the only one who merges.**

## 7. Next: alumni (Wave 9, discovery first)

Alumni exist in the app today (D6d: no points data; profile and contact; payout method locked, a known gap). Before
any build, a short session with Mike to answer: what alumni should get (events open to alumni, a directory, a
newsletter, mentoring, donations?), what they must never see, how members become alumni (graduation date, officer
action), and whether alumni can come back. The lead turns the answers into `plan-wave-9.md`.
