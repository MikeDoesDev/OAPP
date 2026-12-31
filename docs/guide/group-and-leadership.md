# Group and leadership

The Group tab (weekly goals, activity, challenges), how members join a group, the Leadership Portal,
and the Class Candidate Advisor and GD responsibilities. Services: `GoalService`, `GroupPosts`,
`PlacementService`, `ChallengeService`, `LeadershipHistory`, `Responsibilities`. Screens:
`frontend/src/features/group/`.

## What members get

**Teammate strip (T31)** at the top of Group: your teammates' photos and first names (with a last initial when two
share one), alphabetical (D14), in a row that scrolls sideways inside its own box. You aren't in it. A gold dot marks a
teammate who ticked, set or finished a goal the group can see since you last opened their week (before a first look,
news from the last 7 days). "Last opened" is kept on the device only (`localStorage`, key `teammates-seen`), so the
dot may come back on another phone; it's a nicety, not a record. Tap a face for **their week**, a sheet with their
goals this week as read-only cards (T42: the same cards and boxes as your own) and their latest update with the 👏 cheer
chip. No points or attendance. `View profile` goes to their profile. One request answers it all:
`GET /api/group/{semester}/members/{id}/week`.

Three views, each with its own address:
- **Goals** (`/group`): this week's goals as cards with boxes to tick, then your group's goals and your past weeks.
- **Activity** (`/group/activity`): posts and goal activity, newest first.
- **Challenges** (`/group/challenges`): the weekly challenge with your group's progress and the group standings,
  upcoming ones, and past challenges. The last results stay on top until the next challenge starts.

### Weekly goals (T42, D27)

Goals are set for one week, Monday to Sunday in Central Time, and every week starts empty. They replaced the goal
tracker (T32), the semester grid (T33) and units for new goals (T29), which are retired with their screens and endpoint.

- **Two kinds**, fixed once a goal is added: **N times this week** (1 to 14, a box per time) and **Done by a day** (one
  box, due Monday to Sunday of this week). Up to 20 goals a week.
- **The week on one screen:** "7 of 10 done" with a bar on top, counting boxes, then a card per goal. A tap ticks a box
  and another unticks it. It shows at once, and goes back with a message if the save fails (`useTicks.ts`). Ticking the
  last box completes the goal; unticking one reopens it and takes the tick, with its cheers, back out of Activity.
- **Due days** show as a chip: "Due Thu", amber "Due today", and a quiet "Was due Tue" after. A goal can still be ticked
  after its day, until the week ends. No reminders.
- **Copy last week's goals** brings back titles, kinds, times, emoji, color, privacy and due weekdays with nothing ticked.
  It copies from the week just before, in the same group, and never adds a goal twice: not one already copied (also if
  the copy was renamed since; a copy that was removed can be copied again), nor one this week already has by title and
  kind. The button shows only when there is something to copy. Copies aren't announced in Activity, so a Monday doesn't push everything else out of it.
- **The pencil** opens a goal: title, times or day, privacy, looks, photos, and **Remove from this week** (hidden from
  everyone, kept in the database). Fewer times than are ticked is refused with a
  message that says so; ticks on boxes that go move to empty ones.
- **When Sunday ends** (midnight Central, by the server's clock) the week is history: it can't be ticked, edited or
  removed. **Past weeks**, at the bottom, lists yours: "Week of Nov 30: 8 of 10 done". Only you see it.
- **Goals from before T42** are untouched in the database (`week_of` is null) and leave the week's screen. Their owner
  finds them under Past weeks → **Earlier goals**, read-only, as they ended ("90 of 300 pages"), and can still hide one
  from the group or delete its photos. What was logged on them stays in Activity.
- **Looks:** an optional emoji and one of the six profile color presets (`features/me/accents.ts`, keys in
  `ProfileAccents.java`); the card carries the color as a band along its top and in its boxes.
- **"Show to my group"** (on by default) in the add and edit sheets. Off, the goal is **Only me** (D21): see below.
- Goals never affect attendance or points.
- **Data (V54):** a weekly goal is a `personal_goals` row with `week_of` (its Monday), kind `HABIT` or `DONE`, and
  `copied_from`. A tick is a `goal_updates` row (`PROGRESS`, `box` from 1), unique per goal and box, so a repeated or late
  tap changes nothing.
- **Server:** `GET /api/group/{semester}` (the week, `copyable`, the feed), `GET …/weeks` (your history),
  `POST …/goals`, `POST …/goals/copy`, `POST /api/group/goals/{id}`, `…/boxes/{box}` with `{on}`, `…/remove`, `…/hide`.
- **Right after the T42 deploy** a phone can open the previous frontend from its saved copy. `GET /api/group/{semester}`
  still has every field it reads, and the endpoints it lost, and its old goal forms, answer 410 "One Army Points was
  updated. Close the app and open it again." (`RetiredGoals`). Remove both one release later.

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
- Goal updates show who, what, the goal and when (and the note, on logs from before T42). Anyone in the group can cheer an update (one cheer each),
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
  back to the group shows everything again; nothing is deleted. Later views of goals (the teammate sheet, for one)
  must filter them the same way.
- **A teammate's week** (T31, `GET /api/group/{semester}/members/{memberId}/week`): the viewer must be in a group that
  semester (403 otherwise) and the member in the same one (**404** for anyone else, as if they didn't exist). It
  filters Only me goals like the goal list, and returns no points or attendance. The strip's dot uses `last_activity`
  on the Group home's members, built from the same group-visible updates the feed shows (comments excluded).
- Officers and Leadership Officers get **no** access through their role. They see a group only if they are in it.
  The Leadership Portal manages groups and challenges and never shows goals.
- Only a goal's owner can tick, edit, remove or hide it.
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
- **Challenges** (T43, D28): publish the weekly challenge to every group, in one of two kinds:
  - **Everyone does it** (format `completion`): each member marks it done with one tap, and can undo it until the
    deadline (`POST /api/leadership/challenges/{id}/done` with `{"on": true}` or `false`; twice is harmless). A group's
    score is members done ÷ group size. No amounts, notes or photos.
  - **Group total** (format `count`): members log amounts, with up to two decimals, and the group's add up. No target.
    **Unit** (optional) is a short label of at most 12 characters ("lb", "miles"); without one the number stands
    alone. **Rank groups by** Total (the default) or Per member, see Scoring.
- **The week**: Tuesday to the next Monday night. The form offers This week (today to Monday) and Next week (Tuesday to
  Monday), opens on Next week from Saturday to Monday, and lets the officer change either date. A challenge runs at most
  120 days and closes at midnight Central after its last day.
- **Who takes part** is frozen at publication: every active member who is in a group then. Place members before
  publishing; anyone placed later joins the next challenge. The form says how many active members will take part and
  how many aren't in a group yet. Group sizes don't change if someone leaves or moves.
- **Older formats** (daily habit, rounds, distance, and any with a target) can't be published any more. Challenges that
  have them still take entries and keep their results. Daily habits count distinct days.
- **Logging an amount:** the **Log** button opens a sheet with the amount (and unit), today's date, a note and a photo
  (one per entry, at most 20 per member per challenge). Dates run from the start to today, Central Time. One entry is at
  most 100,000 (1,000 for the older distance format).
- Marking done and logging both show at once; if the server says no, the card goes back and says why.
- **What your group sees**: every entry, with its name, date, amount, note and photo, or for Everyone does it who's
  done, by name. Never a list of who isn't. Other groups see only your group's numbers.
- **Review**: a per-challenge table of entries. Members may remove their own entries while the challenge is open;
  the Leadership Officer may remove any entry, with a required reason. Removed entries are kept with who removed them
  and why.
- **Scoring** (V47): each challenge says how groups are ranked, and the leaderboard shows it ("Ranked by total").
  Removed entries never count, and no points are awarded.
  - **Total**: everything the group logged, added up (distinct days for daily). Every session moves the bar.
  - **Per member**: the total divided by the group's participants **frozen at publication**, not by who logged, so a
    group can't improve its average by its quiet members staying quiet. Fair for groups of different sizes.
  - **Capped average**: each participant's progress toward the target, capped at 100%, averaged per group.
    Everyone does it always uses it (it's the share of the group that's done; a total of "done" is a head count that
    favors big groups), and so does every challenge published before V47.
  - Tied groups share a rank (1, 1, 3), listed by name. A group with nothing yet has no rank.
- **Leaderboard** (`GET /api/leadership/challenges/{id}/standings`): one bar per group, ranked by the challenge's
  scoring and scaled to the leader (the capped average to 100%), with the total and the per-member number. Only your
  own group is marked, and only its bar shows **your own** contribution ("You: 12,000 lb"). There is never a list of
  members inside a group: groups are ranked, members are not (D14). The Leadership Officer's review table (who logged
  what) stays officer-only. The card refreshes every 2 minutes while open, when you come back to the app, and right
  after you log.
- Past challenges open to the same card and leaderboard, including later audited corrections (they are not frozen
  snapshots).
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
unit text. Leaderboard ranking and bar scaling are `rankGroups` in `challengeModel.ts`, with
the challenge week (`challengeWeeks`) and the deadline text (`deadline`).

`GoalServiceTest`, `GroupPostsTest`, `PostReportsTest`, `PlacementTest`, `ChallengeKindsTest`, `LeadershipChallengeTest`
(older formats), `ResponsibilitiesTest` and `PhotoProcessorTest` on the server; `group`, `weekly-goals`, `group-feed`,
`post-reports`, `placement`, `challenge-kinds`, `challenges`, `leadership`, `leadership-history` and `responsibilities` in the browser; `lib/units.test.ts`
for units, and `features/group/goalModel.test.ts` for the week's progress, ticking, due days and earlier goals.
