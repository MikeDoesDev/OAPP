# Group and leadership

The Group tab (goals and the goal tracker, activity, challenges), how members join a group, the Leadership Portal,
and the Class Candidate Advisor and GD responsibilities. Services: `GoalService`, `GoalTracker`, `GroupPosts`,
`PlacementService`, `ChallengeService`, `LeadershipHistory`, `Responsibilities`. Screens:
`frontend/src/features/group/`.

## What members get

**Teammate strip (T31)** at the top of Group: your teammates' photos and first names (with a last initial when two
share one), alphabetical (D14), in a row that scrolls sideways inside its own box. You aren't in it. A gold dot marks a
teammate who logged, set or finished a goal the group can see since you last opened their week (before a first look,
news from the last 7 days). "Last opened" is kept on the device only (`localStorage`, key `teammates-seen`), so the
dot may come back on another phone; it's a nicety, not a record. Tap a face for **their week**, a sheet with their
shared goals as read-only tracker cards (T32: this week's boxes or bar, streaks, units and deadlines, no Check-in)
and their latest update with the 👏 cheer chip. No points or attendance.
`View profile` goes to their profile. The cards come from the tracker endpoint (`TeammateTracker`); the week
endpoint (`GET /api/group/{semester}/members/{id}/week`) answers only who they are and their latest update (T33 dropped
its unused `goals` list).

**Semester at a glance (T33):** the sheet has two tabs, **This week** (the cards and latest update above) and
**Semester**: every shared goal as a row (its emoji or color, and title) with a square per week of the semester. A
square is filled in the goal's color when the week's target was reached (for a goal without a weekly target, when
anything was logged), a ring when part of it was, grey when nothing was logged; weeks before the goal are blank, future
weeks are empty outlines, and this week is outlined. A done one-time goal has one filled square, in its week. A table
for screen readers says the same per goal ("Lift: 13 of 15 weeks", counting weeks as the tracker does: a week in
progress or the part week a goal was set in is never a miss). The same grid is a **Semester** section on a member's
profile (People → a member), shown only when you're in the same group for the semester you have open: alumni never ask
for it, your own profile doesn't show it, and anyone else gets 403 or 404 from the tracker, so the section isn't there.
It's built on the client from the tracker's `weeks` (`glanceModel.ts`, `SemesterGlance.tsx`); no new endpoint.

Three views, each with its own address:
- **Goals** (`/group`): your goals as tracker cards with a **Check-in** button, then your group's goals.
- **Activity** (`/group/activity`): posts and goal activity, newest first.
- **Challenges** (`/group/challenges`): the current group challenges with their leaderboard, upcoming ones, and past
  results.

### The goal tracker (T32, D22)

Your goals (Group → Goals → My goals) are **tracker cards**, one per goal in its color, that fill up over the
semester. It replaced **My month** (retired with its screen and `/api/me/goals/month`; old links open Goals).
- **The header** is the same in every view: the emoji and title, the **streak** ("🔥 3 wk": weeks in a row; a
  habit's weeks on target, a count goal's weeks with something logged) and the square **Check-in** in the goal's
  color. Check-in logs the unit's usual amount (+1 time, +15 min, +1 mi, +10 pages) or marks a "do it once" goal
  done, shown at once and put back with a message if the save fails. Once today is logged it shows a tick; a Times
  goal checked in more than once today shows the count. **Hold** Check-in for **Log more** (also in the goal's sheet).
- **Day | Month | Semester** at the top of My goals sets how much time every card shows. It starts on Semester and
  remembers the last choice on the device.
  - **Day:** this week's boxes or bar ("☑☑☐", "90 of 150 min") and the numbers: the fastest "did I do it today?".
  - **Month:** a calendar of one month (Monday to Sunday) with the date in each dot and each week's result at the
    row's end ("2 of 4", by the target in force that week). Arrows step through the semester's months; days outside
    the semester are blank.
  - **Semester:** weeks as columns, 7 days as rows, month initials on top, the whole semester from its dates (fits a
    320 px phone). A Times habit marks each week's column top when the week was on target.
  - Under the Month and Semester grids: this week's boxes or bar, small, and the words.
- **Dots:** a filled dot is a day with a log. Goals in minutes, miles or pages show three steps by the share of the
  week's target the day brought: none, some (a ring) or a lot (filled, a quarter of the week's target or more; a
  count goal's week is its target spread over the weeks to its deadline). A "do it once" goal has one dot, on the day
  it was done. Future days are grey. A newly filled dot pops in (200 ms); with reduced motion it just appears.
- **The rules My month had:** weeks run Monday to Sunday (Central); a log counts on its day and a correction on the
  day it was made; each week is measured against the target in force that week; a week in progress, or the part week
  a goal was set in, is never a miss and never breaks a streak; nothing logged is "nothing logged", never "failed";
  no combined score.
- **Tap a card** for its sheet: the numbers, every week so far ("2 of 4 · on target"), photos, and on your own goal
  Log more, Edit, Mark complete or Reopen, and Archive. **Add a goal** is the round "+" in the corner.
- **Colors** are the six profile presets; a goal without one takes the next preset in order. Every grid has words
  for screen readers ("Work out: 9 of 12 weeks on target, logged on 23 days").
- **Server:** `GET /api/group/{semester}/tracker?member=<id>` (`GoalTracker`): one answer for all three views, with
  each day's amount and shade, the weeks and the streak, all worked out in Java. Yours (no `member`), or a
  teammate's in the same group that semester. As for a teammate's week: a viewer in no group gets 403, a member
  outside your group **404** (as if they didn't exist), alumni 403 (D6d), and teammates never get Only me goals.
  `TeammateTracker` (`features/group/Tracker.tsx`) shows a teammate's cards read-only in the teammate sheet (T31),
  always in the Day view: the sheet's This week | Semester tabs are its only control, so the cards have no switch of
  their own (T37). The cards' `week_progress` (Group home, a teammate's week) counts logs by `logged_for`, like
  the tracker, so the two never disagree about which week a log is in.

### Goals

- A goal needs only a title. Three kinds: **Do it once**, **Reach a number** (the number is optional; without one
  it's a running count) and **Weekly habit** (the count starts over every Monday, Central Time). A deadline is
  optional.
- **Units (T29, V48):** a habit or number counts **Times** (the default), **Minutes**, **Miles** or **Pages**: "150 min
  a week", "Read 300 pages". Miles take one decimal and are stored in tenths (3.1 mi is 31), in the same columns as
  the rest. The unit is fixed once progress is logged. All unit wording comes from `frontend/src/lib/units.ts` and
  `GoalUnit.java`; components never spell a unit. The weekly ceilings are 50 times, 5,000 min, 100 mi, 5,000 pages.
- **Check-in** logs the unit's usual amount (see the goal tracker above). **Log more** opens a stepper (steps of 1, 5, 0.5 and 1) and a note; a
  negative amount fixes a mistake. Progress never goes below zero.
- **The week at a glance:** a Times habit of 7 or less shows one box per time (☑☐☐), drawn from the current target;
  larger targets and other units show a slim bar with "90 of 150 min". `weekBreakdown`, `quickLog`, `dueChip` and
  `goalProgressText` in `features/group/goalModel.ts` are the shared functions for this.
- **Set on any day:** a habit set after its week's Monday never counts that part week as a miss
  (`GoalTracker.weekCounts`); its boxes still fill, and the goal's sheet marks it "set mid-week".
- **Deadlines** show as a chip: "Due Thu" within the coming week, "Due Dec 14" further out, amber "Due today" on the
  day, and a quiet "Past due" after. No reminders.
- **Looks:** an optional emoji and one of the six profile color presets (`features/me/accents.ts`, keys in
  `ProfileAccents.java`); the card carries the color as a band along its top and in its boxes and bar.
- **"Show to my group"** (on by default) in the add and edit sheets. Off, the goal is **Only me** (D21): see below.
- Reaching the number completes the goal; dropping back under it reopens it. Habits and running counts are completed
  by hand.
- In the goal's sheet (tap the card): edit, mark complete or reopen, archive, and photos. **Archive** hides a goal and its activity from
  the group; nothing is deleted, and the owner can restore it.
- Goals never affect attendance or points.

### Activity and posts

- **Say something to your group** posts to Activity. Posts appear for the rest of the group within about 2 minutes,
  or straight away when they open or come back to the app.
  Authors edit or delete their own posts. No photos in posts.
- **Reactions are quiet** (T30, `features/group/Reactions.tsx`): under a post, only the reactions someone used, as
  small chips (emoji and count, tinted when one is yours), then one round **add reaction** button that opens the
  five (👍 ❤️ 🔥 💪 😂) in a small popover, or a bottom sheet on phones. Tap a chip to add or remove yours. **Who
  reacted** opens in a sheet: hold a chip (or right-click it), or use *Who reacted* in the add menu. Chips look small
  but each is a 44 px tap area. Every change shows at once and goes back with a message if the save fails.
- New posts put a small dot on the Group tab and a count on Activity; opening Activity clears it on every device
  (V36, V37).
- **Report a post** (T38, D25, V51, `features/group/PostReport.tsx`, `PostReports`): someone else's post has a quiet
  **…** at the end of its reaction row (44 px, no text, so the feed stays calm); it opens **Report this post** with an
  optional reason (up to 280 characters). The reporter sees "Reported. Officers will take a look." One report per
  member per post; reporting again updates the reason. Nobody in the group sees who reported, or that anyone did.
  Officers with the `posts` switch review it under **Officer Portal → Requests → Reported posts**
  ([officer-portal-and-positions.md](officer-portal-and-positions.md)). A post they **remove** stays in the feed as
  "Removed by an officer", without its text, reactions or "…", and nobody can edit or react to it; it no longer
  counts as unread. `POST /api/group/posts/{id}/report` with `{reason}`.
- Goal updates show who, what, the goal, the note and when. Anyone in the group can cheer an update (one cheer each),
  shown as a 👏 chip with its count, the same as a reaction. Comment on a teammate's goal from **Encourage** on its
  card, or reply in Activity.
- **Comments fold** under the newest update about their goal: "2 comments" and the newest one in one line. Tap to
  open the thread (oldest first, each with its own 👏), and to reply. Comments on a goal whose updates are no longer
  in the feed (it holds the newest 60) stay together as one entry. Folding is done on the phone
  (`features/group/feedModel.ts`); the server and data are unchanged.

### Joining a group

When a member isn't in a group for the selected semester, the Group tab offers to ask for one. The states are
UNASSIGNED, PENDING, ASSIGNED and DECLINED (V26).
- `POST /api/group/{semester}/placement` asks (safe to tap twice); `.../placement/withdraw` withdraws. After a
  decline the member may ask again.
- Managers (the `challenges` switch or a Leadership Officer appointment) see waiting requests oldest first
  (`GET /api/leadership/{semester}/placements`) and approve into a group or decline with an optional note. Assigning
  a member directly also closes their waiting request.
- A member never receives group goals, members or the feed unless assigned.

## Who sees what

- Goals, progress, notes, comments, cheers, posts and goal photos are visible **only to members of the same group**
  for that semester. The one exception is a **reported post** (D25): officers with the `posts` switch see that post,
  its author, group and semester, and its reports, and nothing else from any group.
- **Only me goals** (T29, D21) are visible to their owner only, with all their logs, photos and comments. Every group
  query filters them in SQL (the goal list, Activity and photos), so
  they appear in no teammate's list or count, and not in the owner's Activity either (it's a group view). A teammate
  who asks for one directly (comment, cheer, photos) gets **404**, the same as a goal that doesn't exist. Switching
  back to the group shows everything again; nothing is deleted. Later views of goals (teammate sheet, tracker,
  semester glance) must filter them the same way.
- **A teammate's week** (T31, `GET /api/group/{semester}/members/{memberId}/week`): the viewer must be in a group that
  semester (403 otherwise) and the member in the same one (**404** for anyone else, as if they didn't exist). It
  filters Only me goals like the goal list, and returns no points or attendance. The strip's dot uses `last_activity`
  on the Group home's members, built from the same group-visible updates the feed shows (comments excluded).
- Officers and Leadership Officers get **no** access through their role. They see a group only if they are in it.
  The Leadership Portal manages groups and challenges and never shows goals.
- Only a goal's owner can log, edit, complete or archive it.
- Group members never see each other's attendance or points, unless officers turn on "Group members can see each
  other's category progress", which shares Service, Brotherhood and Leadership totals only, for active members of the
  same group (`GET /api/leadership/{semester}/group-progress`).

The server enforces all of this: every read and write checks group membership in the database first.

## Leadership Portal (My Group → Leadership Portal)

Who: officers whose position has the **challenges** switch (Leadership, President and Vice President by default;
Admin always), and anyone given a per-semester Leadership Officer appointment (Officer Portal → Semester).
`Positions.leadsChallenges` is the single check. The challenges switch is never given implicitly.

What they can do:
- **Groups**: create groups and assign members. Each group opens a sheet with its members' profiles and **Move to…**.
  Moving a member doesn't rewrite challenges already published, and existing goals stay with their original group.
- **Challenges**: publish dated challenges in five formats: completion, daily habit (one entry per day), count,
  rounds, and distance (two decimals). Dates offer This week (today to Sunday), Next week (Monday to Sunday) and Two
  weeks; a challenge runs at most 120 days. Participant groups are frozen at publication.
  - **Unit** (optional): a short label of at most 12 characters ("lb", "push-ups", "miles"). Daily challenges show
    "days". Without a label the number stands alone. It's separate from goal units on purpose (Wave 6, Q3).
  - **Rank groups by** (every format except completion): **Total** (the default) or **Per member**, see Scoring.
- Members log dated entries (between the start and today, Central Time, while the challenge is open) with an
  optional note and one optional photo (at most 20 per member per challenge). Entries add up; daily habits count
  distinct days. One entry is at most 100,000 (1,000 for distance).
- **Log in one tap:** the **Log** button on a challenge opens a sheet with the amount (and unit), today's date, a
  note and a photo. Your group's bar moves as soon as you tap Log; if the server says no, it goes back and the card
  says why.
- **Review**: a per-challenge table of entries. Members may remove their own entries while the challenge is open;
  the Leadership Officer may remove any entry, with a required reason. Removed entries are kept with who removed them
  and why.
- **Scoring** (V47): each challenge says how groups are ranked, and the leaderboard shows it ("Ranked by total").
  Removed entries never count, and no points are awarded.
  - **Total**: everything the group logged, added up (distinct days for daily). Every session moves the bar.
  - **Per member**: the total divided by the group's participants **frozen at publication**, not by who logged, so a
    group can't improve its average by its quiet members staying quiet. Fair for groups of different sizes.
  - **Capped average**: each participant's progress toward the target, capped at 100%, averaged per group.
    Completion challenges always use it (a total of "done" is a head count that favors big groups), and so does
    every challenge published before V47.
- **Leaderboard** (`GET /api/leadership/challenges/{id}/standings`): one bar per group, ranked by the challenge's
  scoring and scaled to the leader (the capped average to 100%), with the total and the per-member number. Only your
  own group is marked, and only its bar shows **your own** contribution ("You: 12,000 lb"). There is never a list of
  members inside a group: groups are ranked, members are not (D14). The Leadership Officer's review table (who logged
  what) stays officer-only. The card refreshes every 2 minutes while open, when you come back to the app, and right
  after you log.
- Ended challenges show the same leaderboard in the results history, including later audited corrections (they are
  not frozen snapshots). No goal text, photos or attendance are included.
- **Activity history**: appointments, revocations, challenge publications and entry removals, 50 rows per page
  (`GET /api/leadership/{semester}/audit`), visible to Leadership Officers only.

Challenge-entry photos are visible only to the entry owner's challenge group; the review table and standings never
show them.

## Responsibilities: CCA, Head CCA and GD

Narrow roles that don't make anyone an officer (V33, decisions D1–D1d). None of them opens the Officer Portal, the
roster, exports, settings or other groups' goals.

| Role | What it gives |
|---|---|
| **Class Candidate Advisor (CCA)** | Me → Your responsibilities: their assigned members' names, photos, class, and those members' points and attendance this semester |
| **Head CCA** | Everything a CCA sees, for every advisor's members; appoints and removes CCAs; decides which members each CCA is assigned to |
| **GD Marketing**, **GD Logistics** | One GD role with two titles: record Gladiator Dash for every member and review GD requests ([points-and-requests.md](points-and-requests.md#gladiator-dash)) |

- Given in Officer Portal → Roles → **Responsibilities**, with a preview of exactly what the role grants. Admins and
  the `positions` switch can give any role; a Head CCA can give CCA only.
- Each role ends on **May 31** (the elections) unless given another date; a lapsed role gives nothing.
- Every grant, removal and assignment is audited.

## Photos

All photos go through `PhotoProcessor`: JPEG or PNG up to 20 MB and 60 megapixels (checked from the file header
before decoding), scaled to at most 1600 px on the longest edge, turned upright using the EXIF orientation, and saved
as a fresh JPEG (quality 0.85) with no metadata, so GPS location and camera details are dropped. A typical phone
photo is stored at about 220 KB. Photos are stored in Postgres and served only through signed-in endpoints that check
who may see them. Uploaders can delete their own photos.

## Tests

Amounts and units are written by one helper, `frontend/src/lib/units.ts` (`challengeAmount`); components never build
unit text. Leaderboard ranking and bar scaling are `rankGroups` in `challengeModel.ts`.

`GoalServiceTest`, `GoalTrackerTest`, `GroupPostsTest`, `PostReportsTest`, `PlacementTest`, `LeadershipChallengeTest`,
`ResponsibilitiesTest` and `PhotoProcessorTest` on the server; `group`, `goal-units`, `group-feed`, `goal-tracker`,
`post-reports`, `placement`, `challenges`, `leadership`, `leadership-history` and `responsibilities` in the browser; `lib/units.test.ts`
and `features/group/goalModel.test.ts` for units, the weekly breakdown and the due chip, and
`features/group/trackerModel.test.ts` for the tracker grids (a semester starting mid-week) and Check-in.
