# Changelog

What changed in One Army Points, newest first, one line per merged change. Merging to `main` deploys to production
once CI passes, so the date is the day it went live.

How to add a line: a pull request adds one line under **Unreleased** saying what changes for members or officers.
When a wave step is done, the lead moves its lines under a version heading, `## vX.Y.Z (date)`. When that heading
reaches `main`, a workflow tags that version and publishes a GitHub release with those lines. A
`<!-- commit: <sha> -->` line right under the heading tags that commit instead of the merge (for a late heading).

## Unreleased

## v0.8.3 (30 December 2026)
<!-- commit: 0edb5cc0716d3d6f8e0fef89ba1b47a802593a45 -->

Wave 8.3: challenges of any kind, and room for a full meeting to sign in at once.

- The weekly challenge can be anything, in two kinds: Everyone does it (one tap to mark it done, undo until the deadline) or Group total (log amounts that add up). One card shows what to do, when it ends, your group's progress and the group standings, and the last results stay up until the next challenge starts (T43, [MikeDoesDev/OAPP#76](https://github.com/MikeDoesDev/OAPP/pull/76))
- A whole meeting can join and sign in at once: many people on one Wi-Fi network no longer hit the sign-in limit, and a new group invitation link lets as many people wait for approval as its member limit.

## v0.8.2 (30 December 2026)
<!-- commit: a793be76a7dc6a0119b716afd81c2c6e106551b2 -->

Wave 8.2: weekly goals, and event messages in Slack.

- Goals are for one week now: set them on Monday (or copy last week's), tick a box each time, and see the whole week on one screen; past weeks are a simple list, and goals from before are kept there for you to read (T42, [MikeDoesDev/OAPP#72](https://github.com/MikeDoesDev/OAPP/pull/72))
- The #oapp Slack channel shows each new event as it is created, a morning update at 8 am with the day's events (and the rest of the week on Mondays) in place of the Monday digest, and an alert before every event, 2 hours ahead by default (T47, [MikeDoesDev/OAPP#69](https://github.com/MikeDoesDev/OAPP/pull/69))

## v0.8.1 (30 December 2026)
<!-- commit: 9b4afde4c33895ae33538c011c96e14f563ea43d -->

Wave 8.1: phone polish, check-ins that work with no signal, and a guide to every feature.

- A check-in link opened with no signal at all can be saved on your phone too, and is sent when signal returns; any other screen says plainly that you're offline instead of asking you to sign in (T48, [MikeDoesDev/OAPP#70](https://github.com/MikeDoesDev/OAPP/pull/70))
- Notifications look like a phone's notification center: cards with an icon, a short time and an unread dot, grouped under Today, Yesterday and Earlier; swipe one left on a phone (or tap its check) to mark it read (T44, [MikeDoesDev/OAPP#68](https://github.com/MikeDoesDev/OAPP/pull/68))
- Pulling down on Progress, Events or Group moves the screen with your finger and shows the One Army mark while it reloads (T40, [MikeDoesDev/OAPP#67](https://github.com/MikeDoesDev/OAPP/pull/67))
- On phones, the Events view switch spans the whole row with five equal segments, and Today and the date arrows sit on the row below the date (T41, [MikeDoesDev/OAPP#66](https://github.com/MikeDoesDev/OAPP/pull/66))
- The QR image, goal-deadline and invitation tests give the same result on any run and any date: the QR code is read as a clean barcode, and the browser tests date their demo data from a pinned clock (T46, [MikeDoesDev/OAPP#65](https://github.com/MikeDoesDev/OAPP/pull/65))
- A member guide covers every feature, for members, officers and alumni, and what the app posts in Slack
- The project is open to contributors: a contributing guide, issue templates and starter issues (T45)

## v0.7.3 (10 December 2026)
<!-- commit: 74076911467828ee4f350257092344c55f0756f0 -->

- Officers can have bulletin posts, polls, a weekly events digest and event reminders posted in a Slack channel (T39, [MikeDoesDev/OAPP#63](https://github.com/MikeDoesDev/OAPP/pull/63))
- Members can report a group post; officers review only reported posts and can remove them (T38, [MikeDoesDev/OAPP#62](https://github.com/MikeDoesDev/OAPP/pull/62))
- The teammate sheet has one Semester control instead of two (T37, [MikeDoesDev/OAPP#60](https://github.com/MikeDoesDev/OAPP/pull/60))

## v0.7.2 (10 December 2026)
<!-- commit: 3c41f33045b964300c75e9ea7888cb78885009cb -->

- Members can connect Slack in Me and get the same notifications as their phone as direct messages from the One Army Points app, once each, choosing which kinds; off until officers switch it on (T17, [MikeDoesDev/OAPP#58](https://github.com/MikeDoesDev/OAPP/pull/58))

## v0.7.1 (10 December 2026)
<!-- commit: 3ce56f1f2e7e575e6da6a43305cb865c5ae5f428 -->

- Phones get request decisions, new posts and polls, the semester recap and a reminder before mandatory events, once each, once officers switch it on; the recap can now be turned off (T12, [MikeDoesDev/OAPP#54](https://github.com/MikeDoesDev/OAPP/pull/54))
- A check-in made with no signal is saved on your phone and sent as soon as signal returns; you're told plainly that you're not checked in until the server confirms, and what to do if it can't be recorded (T14, [MikeDoesDev/OAPP#56](https://github.com/MikeDoesDev/OAPP/pull/56))

## v0.6.3 (10 December 2026)
<!-- commit: 1005e89e27b0cbf90c0f2908d37579be073d8b1e -->

Wave 6.3: Wave 6 is complete. The semester at a glance, and gold bars when every requirement is met.

- Your teammates' whole semester at a glance, every goal week by week, in their sheet and on their profile, for your group only (T33, [MikeDoesDev/OAPP#52](https://github.com/MikeDoesDev/OAPP/pull/52))
- When you've met every requirement for the semester, the bars on your points card turn gold (T34, [MikeDoesDev/OAPP#51](https://github.com/MikeDoesDev/OAPP/pull/51))

## v0.6.2 (9 December 2026)
<!-- commit: c4abaadcdf4c3b1761ca4139774dc475ccd1e9e0 -->

Wave 6.2: the teammate strip and the goal tracker.

- Your teammates' faces sit at the top of Group, with a dot for news; tap one to see their week and cheer them on (T31, [MikeDoesDev/OAPP#48](https://github.com/MikeDoesDev/OAPP/pull/48))
- Your goals are color cards that fill up over the semester, with Check-in, weekly streaks and a Day, Month or Semester view; My month moves into it (T32, [MikeDoesDev/OAPP#49](https://github.com/MikeDoesDev/OAPP/pull/49))

## v0.6.1 (9 December 2026)
<!-- commit: 46055e3f91b1438c4c344a35bff2550b5869e3a1 -->

Wave 6.1: challenge totals, goal units and Only me, quieter reactions.

- Goals can count times, minutes, miles or pages, have a deadline, start any day, and be kept to yourself (T29, [MikeDoesDev/OAPP#47](https://github.com/MikeDoesDev/OAPP/pull/47))
- Cheers and comments are smaller and quieter; comments fold until you tap them (T30, [MikeDoesDev/OAPP#46](https://github.com/MikeDoesDev/OAPP/pull/46))
- Challenges add up every session into a group total, and groups compete on a leaderboard (T28, [MikeDoesDev/OAPP#45](https://github.com/MikeDoesDev/OAPP/pull/45))

## v0.5.4 (9 December 2026)
<!-- commit: 22b72a1b0dda43408dd589132e4aa9bcefbf61e8 -->

Wave 5.4: Wave 5 is complete.

- Profiles have a color band, pronouns, role badges and an About me, edited with a live preview (T26, [MikeDoesDev/OAPP#43](https://github.com/MikeDoesDev/OAPP/pull/43))

## v0.5.3 (9 December 2026)
<!-- commit: c0ee965774df7751dc49578620e0b9d3c982a81c -->

Wave 5.3, plus accountability buddies (T27, off until the officers switch it on).

- Sheets swipe closed, tabs remember where you were, and screens change with a short transition (T24a, [MikeDoesDev/OAPP#41](https://github.com/MikeDoesDev/OAPP/pull/41))
- Sheets swipe closed and the phone's Back closes them first; the app reopens instantly (T24, [MikeDoesDev/OAPP#39](https://github.com/MikeDoesDev/OAPP/pull/39))
- Home shows the next three events with their points, and which are mandatory (T22, [MikeDoesDev/OAPP#37](https://github.com/MikeDoesDev/OAPP/pull/37))
- Accountability buddies, ready for the officers to switch on: two members who both agree see each other's progress and can check in (T27, [MikeDoesDev/OAPP#40](https://github.com/MikeDoesDev/OAPP/pull/40))
- Gladiator Dash sits on the main points card; tap it to see the details and request (T23, [MikeDoesDev/OAPP#38](https://github.com/MikeDoesDev/OAPP/pull/38))

## v0.5.2 (9 December 2026)
<!-- commit: 97dfc4a8f8f782a560b5142825db027b3a70ee95 -->

Wave 5.2.

- Every screen uses the same spacing and parts, so the app feels calmer and more consistent (T20, [MikeDoesDev/OAPP#34](https://github.com/MikeDoesDev/OAPP/pull/34))
- Each finished wave step gets a tagged GitHub release with its changelog lines (S7, [MikeDoesDev/OAPP#33](https://github.com/MikeDoesDev/OAPP/pull/33))

## v0.5.1 (8 December 2026)
<!-- commit: 376b725a5b2b6764243529ff427bc1fa51a3b15c -->

Everything through Wave 5.1.

- Screens no longer slide sideways on phones, and People fits small screens (T19, [MikeDoesDev/OAPP#32](https://github.com/MikeDoesDev/OAPP/pull/32))
- Members can share their email, phone, Venmo or Zelle with other members (T25, [MikeDoesDev/OAPP#28](https://github.com/MikeDoesDev/OAPP/pull/28))
- The app opens with a One Army launch screen and explains slow server starts (T21, [MikeDoesDev/OAPP#31](https://github.com/MikeDoesDev/OAPP/pull/31))
- Pull requests are also labelled with the main part of the app they change (S6a, [MikeDoesDev/OAPP#29](https://github.com/MikeDoesDev/OAPP/pull/29))
- Pull requests are labelled with what changed and who's needed next, and each wave is a milestone (S6, [MikeDoesDev/OAPP#25](https://github.com/MikeDoesDev/OAPP/pull/25))
- Members can turn on phone notifications and send themselves a test (T9, [MikeDoesDev/OAPP#22](https://github.com/MikeDoesDev/OAPP/pull/22))
- Members see a recap of their semester and can share a card of it (T15, [MikeDoesDev/OAPP#21](https://github.com/MikeDoesDev/OAPP/pull/21))
- Officers can set the app to clear old receipts and payout details after reimbursements are finished (T18, [MikeDoesDev/OAPP#20](https://github.com/MikeDoesDev/OAPP/pull/20))
- Repeat visits load faster, and the officer badge uses one small request (T8a, [MikeDoesDev/OAPP#23](https://github.com/MikeDoesDev/OAPP/pull/23))
- Officers download event attendance, semester points and reimbursements as spreadsheets (T11, [MikeDoesDev/OAPP#18](https://github.com/MikeDoesDev/OAPP/pull/18))
- Officers can show a check-in QR code that changes every 30 seconds, so shared screenshots stop working
  (T10, [MikeDoesDev/OAPP#16](https://github.com/MikeDoesDev/OAPP/pull/16))
- The app loads faster and refreshes member pages less often; officer tools load only for officers. Live attendance
  still updates every 5 seconds while check-in is open (T8, [MikeDoesDev/OAPP#15](https://github.com/MikeDoesDev/OAPP/pull/15))
- Backend code organized into feature packages; no change for members (T5, [MikeDoesDev/OAPP#14](https://github.com/MikeDoesDev/OAPP/pull/14))
- Privacy notice names a contact (the President's address) and says what a deletion removes and keeps, how long
  backups are kept, and where the data is hosted (T4b, [MikeDoesDev/OAPP#12](https://github.com/MikeDoesDev/OAPP/pull/12))
- The seven largest screen files are split into smaller parts; nothing visible changes
  (T6, [MikeDoesDev/OAPP#10](https://github.com/MikeDoesDev/OAPP/pull/10))
- Public privacy notice at `/privacy`, linked from sign-in and Me (T4).
  ([MikeDoesDev/OAPP#6](https://github.com/MikeDoesDev/OAPP/pull/6))
- CI runs in about 3 minutes instead of 8, with the browser tests split over 4 machines; three timing-sensitive tests
  fixed (T1a, [MikeDoesDev/OAPP#8](https://github.com/MikeDoesDev/OAPP/pull/8))
- Docs: one set of current docs. `docs/README.md` is the index, current pages are in `docs/guide/`, history is in
  `docs/archive/`, the README is short and correct, and this changelog starts.
  ([MikeDoesDev/OAPP#4](https://github.com/MikeDoesDev/OAPP/pull/4))
- Docs: the deploy pages say what is true since CI: `main` deploys automatically after CI passes, and the testing page
  explains the five CI checks, their reports and re-running a known flaky test.
  ([MikeDoesDev/OAPP#4](https://github.com/MikeDoesDev/OAPP/pull/4))
- Event points read "+0 points", not "+0 point", when a late check-in earns nothing; 152 new unit tests for dates, pace,
  requirements and money (T7, [MikeDoesDev/OAPP#11](https://github.com/MikeDoesDev/OAPP/pull/11))

## 7 December 2026

- **CI on GitHub**: every pull request and push to `main` runs five checks (backend, frontend, e2e, docker,
  migrations), `main` needs all five green to merge, and Render deploys `main` only after they pass.
  ([MikeDoesDev/OAPP#5](https://github.com/MikeDoesDev/OAPP/pull/5), `6646089`)
- Officer decision sheet: the open questions only the officers can answer, in `docs/officer-decisions.md`.
  ([MikeDoesDev/OAPP#7](https://github.com/MikeDoesDev/OAPP/pull/7), `ca43497`)
- Delivery plan: how work gets done now (branches, reviewed pull requests, the deploy checklist) and the task list, in
  `docs/delivery-plan.md`. ([MikeDoesDev/OAPP#3](https://github.com/MikeDoesDev/OAPP/pull/3), `99c46d0`)
- **Request points right from the event**: past event cards offer "I was there: request points", and the request form
  opens already set to that event. (`d05d6fa`)
- **Navy & Gold palette**, matched to the OA icon: navy scoreboard, royal links, gold main button. (`f133fe9`)
- **Card redesign**: home cards share one style; past events are cards that show your semester total building up.
  (`608ab72`)
- **Finance reimbursements**: members ask to be paid back by Venmo or Zelle, with an optional receipt photo; the
  Treasurer and President approve, deny and mark paid. Migrations V40 and V41. (`8e47dcc`)

## 6 December 2026

- `/api/health/database` for the uptime monitor; it answers 503 when the database can't be reached. (`266be84`,
  directly on `main`)
- Bulk Edit events can make events mandatory and keep or clear the type. (`aacf3b6`, directly on `main`)

## 3 December 2026

- **Render now deploys `main`.** Every push to `main` goes live. (`3897bec`)
- **The December plan, Phases 1–3**, plus everything that had been live from `feature/hosting-prep`: hosting on Render
  and Supabase, sessions in Postgres (V28), invitation links that can be copied again (V29), goal history (V30), event times separate from
  check-in (V31), roles and the resource hub (V32, V33), alumni and the alumni map (V34), Slack links (V35), group
  posts (V36, V37), mobile UX items 1–15, one Progress page and the new tab bar, event types (V38) and Gladiator Dash
  requests (V39). Release notes are in [docs/archive/](docs/archive/README.md). (`552a784`)

## Before December

Earlier work is described in the release notes in [docs/archive/](docs/archive/README.md) and in `git log`.
