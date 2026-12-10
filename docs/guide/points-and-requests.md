# Points, requests and the Progress page

How points are earned and counted, what members see on Progress, point requests, Gladiator Dash, requirements on
restricted events, and the settings officers control.

The idea behind the rules: anything the organization has not finally decided is an **officer setting with a safe
default**, not a guess written into the code. Officers change it in Officer Portal → Admin → Settings, and every
change is audited.

## How points add up

- Three point categories: **Service, Brotherhood, Leadership**. Gladiator Dash is tracked separately and never
  changes them.
- A member's total in a category = their check-ins that weren't removed (each keeps the points it was given) + officer
  adjustments in that category. Nobody overwrites a total.
- Points are counted per semester. A new semester starts everyone at zero.
- Semester requirement used by the "semester requirement" button on restricted events: 6 Service, 3 Brotherhood,
  4 Leadership. No official overall eligibility rule is built in; restricted events carry their own bar.
- There are no member rankings (decision D14). Officers see who is behind or at risk, not a leaderboard.

## Progress (what members see)

`/progress`, the first tab:
- **Scoreboard**: one card per category with the total, a bar, a tick at "expected by today", and the pace status.
  Each card opens its ledger ("where these came from"): every check-in, removed credit and adjustment, adding up to
  the total (`GET /api/me/points/{category}`). Pending points from waiting requests show separately.
  Members with Gladiator Dash data get a fourth row, **Gladiator Dash** (below).
  Bars fill green as each requirement is met; once **every** requirement is met (each category with a requirement,
  and Gladiator Dash when the member has it), all the requirement bars turn **gold** and screen readers hear "All
  requirements met this semester" (`allComplete.ts`). The attendance strip keeps its own colors.
- **Your buddy**, right under the scoreboard, once a member has an accountability buddy (below).
- **Needs your attention** at the top when something does.
- **Requirements**: only upcoming restricted events, each with Met or Not yet, each opening its event. Hidden when
  there are none.
- **Coming up**: the next three events that haven't ended, open check-ins first, then by start time
  (`ComingUp.tsx`, rules in `comingUp.ts`). Each row has a date tile, the time, and a label: "+2 Service" when it
  earns points, "Mandatory" when it's mandatory, otherwise "No points", plus "Check-in open" while it is. Tapping a row
  opens the event. If none of the three earns a category the member still needs, one line points to the next event
  that does ("Next chance for Service: Food bank, Mon, Dec 14"). With nothing left: "Nothing else on the calendar
  yet." It uses the events list Progress already loads (refreshed every 2 minutes) and looks again the moment a
  shown event ends or opens its check-in, so the next one slides in.
- **Getting started** for new members (profile, review points, join a group), until done or hidden.
- **My record** at the bottom: the recap, **Missing points?** (request points and your requests) and your history.
  Old links to `/attendance` land here.
- A **Reimbursements** card appears once a member has sent one ([finance.md](finance.md)).

### Attendance on Progress

The bottom of the scoreboard (`AttendanceStats`):
- **Streak**: attended mandatory events in a row, counting back from the latest. Excused and waiting ones are
  skipped; a miss or removed credit ends it.
- **Last 8 mandatory events**: green attended, red missed, yellow waiting for an officer, gray excused.
- **X% of events this semester**: every held event with check-in this semester, mandatory or not. Late counts as
  attended; excused and waiting are left out until decided.
- **High attendance** badge at or above the setting (80% by default). Only the member sees it.

### Pace (a guide, not official standing)

`PacePolicy` (server) and `Pace.tsx` (screen). It needs the semester's first and last day (Officer Portal → Semester);
without dates Progress shows plain totals.
- Expected by today = the requirement spread evenly from the first to the last day (Central Time calendar days).
- **On track**: at or above expected. **Behind**: below, and catching up needs at most 1.5× the normal weekly rate.
  **At risk**: catching up needs more than 1.5×, or behind with fewer than 14 days left. Also Complete, Not started,
  Ended short, No dates.
- Officers see Behind and At risk flags in Member points, with filters, and the Download CSV file has a pace column per
  category.

The 1.5× and 14-day thresholds are product choices, not organization policy. Change them in `PacePolicy` (with
tests) if officers want different rules.

## Semester recap

"Your semester" at `/recap` (T15): a short run of cards about the member's own semester, ending with a card to share.

- **When.** From 14 days before the semester's last day (Central Time), and for every past semester. A semester
  without an end date has a recap once it is closed. My progress shows a banner then, and **Your updates** gets one
  item ("Your Fall 2026 recap is ready"), which members can turn off in their notification preferences (D23).
- **What.** Points per category against the requirement and how many categories are complete; events attended;
  mandatory meetings attended (excused ones left out); the **longest streak** (same rules as the streak above, the
  best run anywhere in the semester); the first event attended and the busiest month; Gladiator Dash complete or not;
  group goals completed; and challenge rounds logged (removed logs don't count). The numbers come from the same
  records as Progress and Events, so they can't disagree.
- **Privacy.** Own data only: the endpoint takes no member id. No comparison with anyone (D14). Alumni get nothing:
  the alumni gate refuses the path, and the service answers 404 (D6d).
- **Share card.** A 1080×1350 PNG drawn in the browser on a `<canvas>` (`shareCard.ts`): the OA mark, the member's
  first name and their numbers. Nothing is uploaded. **Share** uses the phone's share sheet where it can take files;
  **Download** saves the PNG everywhere. Every card is text, and the PNG's alt text holds all its numbers, so screen
  readers get the whole recap. Motion is off when the device asks for reduced motion.
- **Picking a semester.** The recap follows the semester picker at the top; past semesters' recaps are also one tap
  away under the cards.

Endpoint: `GET /api/me/recap?semesterId=` (`SemesterRecap`). Before the recap opens it answers 404 `RECAP_NOT_READY`.

## Point requests

QR check-in is the normal way to earn credit. Point requests cover what it can't, always with officer review.

**Members** (Progress → My record → Request points, or **I was there: request points** on an event):
- **I didn't check in**: an event that ended in the last 14 days, earns points, and has no credit for you. Not before
  it starts, not for cancelled events, not if you already have credit, and not if an officer removed your credit
  (talk to an officer instead). Gladiator Dash and Blitz events aren't offered; they're asked for from Gladiator Dash on Progress.
- **Other activity** (for example off-site service): category, 1–10 points, the date (today or earlier, within the
  semester when dates are set) and what you did.
- Optional: name an officer who can confirm, and one proof photo (resized, upright, metadata removed). Proof photos
  are seen only by the requester and officers.
- One waiting request per event; at most 10 waiting per member. Waiting requests can be withdrawn.

**Officers** (Officer Portal → Requests, tabs **All · Service · Brotherhood · Leadership · Gladiator Dash ·
Absences**, each with its waiting count):
- An officer sees only the areas their position decides (`requests_*` switches); President and VP see all. An officer
  who decides nothing has no Requests section.
- **Approve**: a missed check-in adds normal attendance with the event's points; other activity adds an adjustment,
  and the officer can lower the points first. **Deny** needs a short reason, shown to the member.
- Approval runs through the same code as manual corrections, keyed by the request id, so credit is audited and can
  never be applied twice. Requests are decided once.
- The "Who can decide point requests" setting can limit a request to the officer the member named.

Endpoints: `POST`/`GET /api/me/point-requests`, `POST /api/me/point-requests/{id}/photo`,
`POST /api/me/point-requests/{id}/withdraw`, `GET /api/me/point-requests/officers`,
`GET /api/point-requests/{id}/photo`, `GET /api/officer/point-requests`,
`POST /api/officer/point-requests/{id}/decide`. Tables from V10.

## Gladiator Dash

A member completes it with the required **calls** (5 by default), the **Sponsorship Blitz**, and the required number
of different **qualifying activities** (3 by default).

**Members** see it as the scoreboard's fourth row: its status and three small tracks drawn from the server's numbers,
one dot per required call, one bar for the Blitz and one dot per required activity (`GdScoreRow`, `gdTracks.ts`; a
part set to 0 isn't drawn). Screen readers hear "Gladiator Dash: calls 3 of 5, Sponsorship Blitz done, activities 1
of 3". Tapping the row opens a sheet with three rows (**Calls · 3 of 5**, **Sponsorship Blitz · not yet**,
**Qualifying activities · 1 of 3**), each with its own button and its requests (Waiting, Approved, or Denied with the
note). A waiting request can be withdrawn.
- **Log a call**: who you called, company (optional), when (not in the future), how it went (20–1000 characters).
  Each approval adds one call.
- **Sponsorship Blitz**: when, which run (a Blitz event or "Other run or companies"), and notes of at least 150
  characters. Approval marks the Blitz done.
- **Qualifying activities**: checking in at a Gladiator Dash event counts by itself. For a missed check-in, pick the
  event (approval records the check-in); for one not on the calendar, give its name and date.

**Reviewers**: positions with the `gd` switch (President and VP by default) in Officer Portal → Requests →
Gladiator Dash, and the GD Marketing and GD Logistics responsibilities in Me → Your responsibilities. A denial needs a
note; every decision is audited. Officers can also update a member's record directly (Member points → the member →
Gladiator Dash → Update, with a reason).

The per-semester activity list was retired in December: activities are calendar events now. Completions recorded
under the old list still count (decision of 3 December), and the officer form shows that part only when the semester
has an old list. Endpoints: `GET`/`POST /api/me/gd-requests`, `POST /api/me/gd-requests/{id}/withdraw`,
`GET /api/gd/requests`, `POST /api/gd/requests/{id}/decide`. Table `gd_requests` from V39.

## Requirements on restricted events

Semi and any other event can carry a point bar (V18, `EventRequirements.java`).
- **Officers set it** when creating the event or later on its page: minimum Service, Brotherhood and Leadership
  (0 = doesn't count), whether Gladiator Dash must be complete, the **deadline** the points must be earned by, an
  optional note, and whether to **refuse check-in** to members who don't qualify (off by default). One button fills in
  the semester requirement (6 / 3 / 4). Setting, changing and removing are audited.
- **What counts**: credit from events in the same semester on or before the deadline day (Central Time), including
  attendance an officer adds later for such an event, and adjustments made by the end of the deadline day. Gladiator
  Dash uses the member's current record. To count a later correction, an officer moves the deadline (audited).
- **Members** see "You need 4 more Service and 1 more Leadership by Dec 1" or "You qualify" on Progress and on the
  event page. Restricted events carry a Restricted badge.
- **Officers** see who qualifies, closest first, with filters and a CSV export.
- **Check-in**: with "refuse check-in" off, everyone can check in and non-qualifiers are only flagged. With it on, a
  member who doesn't qualify is refused with the reason. Someone already checked in is never refused.
- A member sees only their own standing (`/api/me/requirements`); the qualifying list is officer-only.

## Late check-ins

- Officers may set a **Late after** time inside an event's check-in window.
- A later check-in is labeled Late. Credit follows the setting (full points by default).
- Late still counts as attending a mandatory event.
- Officers can correct the label ("Mark on time" / "Mark late") with a reason. Only the label changes; points stay as
  recorded. The correction is in the point audit history.

## Closed semesters

- A closed semester is **read-only**: no check-ins, new events, corrections, point requests, absence requests or
  Gladiator Dash changes. Everything stays viewable, and members see a banner.
- Close and reopen from Officer Portal → Admin → Semester (Admin only). Both are audited, so a late correction always
  leaves a trace: reopen, correct, close.
- **Start a semester** creates the next one in one step. The roster carries over; everyone starts at zero. **Also
  close** closes the current semester at the same time.

## Accountability buddies (T27, decision D19)

Two members who both agree keep an eye on each other's progress. **Off until officers switch it on** (officer decision
17): Settings → Accountability buddies is Off, Officers only (officers try it with each other first) or Every active
member. While off, Me shows "Coming soon: accountability buddies" and nothing else, and every `/api/buddies` endpoint
answers 404 (`Buddies`, `BuddyController`, V45).

- **Pairing, from Me** (the "Accountability buddy" row in My records, `BuddyEntry.tsx`, `BuddySheet.tsx`): search an
  active member by name and invite them. They accept or decline from the same row, or from the notification
  (`/me?buddy=1`). One buddy at a time per semester, and one invitation waiting at a time; accepting quietly ends any
  other invitation either of them has waiting. Either member can end it at any time; the other just sees no buddy,
  never who ended it. Alumni can't be invited, and a pair disappears if one of them graduates (D6d).
- **What a buddy sees** (only each other, `GET /api/buddies/{pair}`): points per category against the requirement with
  pace (`PacePolicy`), attendance rate this semester (the same "X% of events" as Progress), and their next events in the
  categories they still need, chosen by Coming up's rules (`comingUp.ts`, via `buddy.ts`). Never their requests,
  pending points, absences, photos or their record for any event. Anyone else gets 403.
- **The Home card** (`BuddyCard.tsx`) turns amber, with the reasons in words, when the buddy is behind or at risk in a
  category or under the attendance line (40% by default).
- **Check in** sends the buddy an in-app notification: "Alex is checking in. Next Service event: Food bank, Thursday."
  One a day (Central Time) per pair, whichever of the two sends it; the second gets 429. Check-ins and invitations
  have no on/off preference; ending the pair stops them.
- Turning the setting off hides pairs without ending them; turning it on again brings them back.

## Settings

Defined in `backend/src/main/java/org/orgpoints/officer/Settings.java`. Only officers can read settings; only an Admin can
change them (any officer until the first Admin exists).

| Setting (Settings screen group) | Default | What it changes |
|---|---|---|
| Gladiator Dash: calls required (Points rules) | 5 | 0–100 |
| Gladiator Dash: qualifying activities required (Points rules) | 3 | 0–50. The Sponsorship Blitz is always required |
| Credit for late check-ins (Points rules) | Full points, labeled Late | Other choice: no points |
| Group members can see each other's category progress (Privacy) | Off | On shares category totals only, never events |
| Who can decide point requests (Requests) | Any officer | Other choice: only the officer the member named |
| New polls are anonymous by default (Polls) | Off | Chosen again per poll |
| Amendment votes: percent needed to pass (Polls) | 67 | 50–100, chosen again per vote |
| Delete proof and challenge photos after a semester ends (Privacy) | 0 (keep) | Days after the semester's end date, up to 730 |
| Sign out after this long without activity (Sign-in) | 30 minutes | 4 hours, 1 day, 7 days or 30 days |
| Members who keep themselves signed in stay signed in for (Sign-in) | 30 days | 7 or 90 days. Counted from the last use |
| High attendance starts at (Attendance) | 80% | 70–90% |
| Accountability buddies (Accountability buddies) | Off | Officers only, to try it with each other; or every active member |
| A buddy's card turns amber below this attendance, % (Accountability buddies) | 40 | 0–100 |
| Database size limit, MB (Storage) | 1024 | Drives the storage meter. Set it to 500 on Supabase free |

Other things on the Settings screen: what each position can do
([officer-portal-and-positions.md](officer-portal-and-positions.md)), the Google Calendar sync
([events-and-check-in.md](events-and-check-in.md#google-calendar)) and Slack channel links
([community-and-notifications.md](community-and-notifications.md#slack-links)).

## Photos and storage

- Photos are kept unless officers set a retention period. Then, once a night, proof photos on point requests and
  photos on challenge entries are deleted for semesters that ended more than that many days ago. Requests, entries,
  points and decisions are never touched. Profile, goal and receipt photos are never deleted by this. Each run that
  deletes something writes an audit entry.
- The storage meter (Overview and Settings) shows database size against the limit, with photos broken out. It turns
  to a warning at 70% and to danger at 90%.

## Tests

`EventRequirementsTest`, `PolicyDatabaseTest`, `PacePolicyTest`, `AttendanceStatsTest`, `GdRequestsTest`,
`AbsenceRoutingTest`, `AttendanceDatabaseTest`, `SemesterRecapTest` and `BuddiesTest` on the server; `points-ledger`, `progress-record`,
`requirements`, `point-requests`, `event-point-requests`, `gd-requests`, `gd-scoreboard`, `requests-by-area`, `recap`, `buddies` and `gold-complete` in the browser; `gdTracks.test.ts` for the tracks, `allComplete.test.ts` for the gold rule and `buddy.test.ts` for
the buddy card.
