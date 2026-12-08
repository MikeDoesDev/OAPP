# What comes next — plan (November 15, 2026)

This plan covers Andrew's six new requests plus what is still open from the overhaul. Each item says what members
and officers get, how it would be built, what is already in place, and what Andrew has to decide. Nothing here needs
a paid service.

**Status, November 17:** items 0–3 are done (see `docs/group.md`, `docs/points-rules.md`). The first part of item 5 is done early: the whole One Army Google Calendar can be loaded as calendar-only events, and every event can be edited in full (see `docs/events.md`). Item 4 is done: positions, Admin, and per-position switches using the approved table (see `docs/positions.md`). Item 5 is done: the Google Calendar syncs by itself every six hours and members get Add to Google Calendar (see `docs/events.md`). Next is item 6, Slack.

Order of work: 0 → 1 → 2 → 3 → 4 → 5 → 6. Items 1 and 2 are screen work only. Items 3 and 4 change the database
(back up first). Items 5 and 6 talk to Google and Slack and need Andrew to do a small setup step in each.

---

## 0. Finish and tidy what was just built — done

State today: every screen is redesigned; settings, Gladiator Dash, eligibility, Late and closed semesters are built;
a second session added officer roles, audit history, dashboard, bulletin, polls, documents, notifications, a private
calendar link and leadership history on the branch `feature/member-officer-completion`.

- Verify that second session's work independently (backend, browser and accessibility suites).
- Its screen code for bulletin, polls and history is written in very long lines. Reformat it into the same readable
  style as the rest, with no behavior change.
- The Officer Portal now has ten sections. On a phone that is four rows of tabs. Group them:
  **Overview · Events · Members · Requests · Admin** (Admin holds Roster, Roles, Semester, Settings and Audit).
- Add every new screen to the screenshot tour and review it at phone and desktop size, light and dark.
- Write the design-system guide and the feature notes for settings, Gladiator Dash, Late and semesters.
- Still open: merge the branch into `main` locally once Andrew has looked at it. Nothing is pushed.

## 1. My attendance becomes the one place for points — done

**Request:** move "Missing points?" off Progress; everything about requesting and viewing points lives under
attendance.

- My attendance gets three parts: **Request points** (the button and form that are on Progress today), **My requests**
  (pending, approved, denied, with the officer's note), and **My record** (the month timeline and corrections).
- Progress keeps only the scoreboard, what to do next, Gladiator Dash and requirements, with one line:
  "Missing points? Request them in My attendance."
- Event pages and the closed check-in page already send people to request points; they will point at My attendance.
- On phones, My attendance is reached from Events and Me today. With requests living there it should be one tap
  from Progress too (a button under the scoreboard).
- No database change. Small.

## 2. A Group tab that is easy to use — done

**Request:** goals feel restricted, group activity looks bland; make goals easy to set and progress easy to log.

What restricts goals today: a goal must have a number target and a deadline, progress can only be changed by typing a
new total plus a required note, and a goal can't be edited, finished or removed.

- **Add a goal in one step:** a title is enough. Three kinds, chosen with big buttons: *Do it* (done / not done),
  *Count* (e.g. read 3 books), *Habit* (e.g. 4 workouts a week). Target and deadline become optional. A few starter
  ideas to tap.
- **Log progress in one tap:** a "+1" button (or "Mark done") right on the goal card, with an optional note and
  photo. No form to open for the common case.
- **Manage a goal:** edit the title, target and deadline, mark it complete, or archive it.
- **Group activity that reads like a feed:** each update shows the member's photo, what they did, the goal's
  progress and time; members can cheer an update with one tap. (Built: comments are left on the goal and show in
  the feed; replying under a single feed entry was not built.)
- **Layout:** top of the tab is "This week" (the active challenge with a Log button, and my goals with their quick
  buttons); then the group's goals; then the feed. Leadership Officers keep the Leadership Portal link.
- Group members still never see each other's attendance unless officers turn that setting on.
- Database: additive columns on goals (kind, optional target and deadline, completed/archived dates) and a small
  table for cheers. Medium.

## 3. Requirements: point bars for restricted events — done

**Request:** set how many points someone needs by a certain date to go to a restricted event. Example: Semi needs
6 Service, 3 Brotherhood and 4 Leadership.

- Officers mark an event **Restricted** and set its bar: minimum Service, Brotherhood and Leadership points, whether
  Gladiator Dash must be complete, and the **deadline** the points must be earned by.
- Members see the bar on the event page, on the calendar (a lock badge) and on Progress under **Requirements**:
  "Semi Formal — you need 2 more Service points by Dec 1" or "You qualify". The "next chances" list points at
  events that close the gap.
- Officers get a **qualifying list** per restricted event: who qualifies, who is short and by how much, with export.
- Points are counted as of the deadline, so the list stops moving after it. (Built: credit counts when its event
  happened by the deadline; officer adjustments count when made by it. To count a later correction an officer
  moves the deadline, which is audited, instead of a separate "recount" button.)
- This replaces the single "Semi eligibility" line built last week: Semi becomes one restricted event with its own
  bar, and any other event can have one too. The "Is Gladiator Dash required?" setting becomes a per-event choice.
- Database: one additive table (event, the three minimums, Gladiator Dash flag, deadline). Medium.

**Andrew decides:** should a member who doesn't qualify be *blocked* from checking in to a restricted event, or
only shown as not qualifying on the officers' list? Built as a per-event "refuse check-in" switch, off by default.

## 4. Leadership positions — done (steps one and two)

**Request:** add Admin (Andrew), President, Vice President, Treasurer, Brotherhood, Service, Social, Fundraising.

Today there are two levels: member and officer, plus a per-semester Leadership Officer.

- Add **positions** as named seats. A member can hold one or more. Positions show on profiles and in the directory.
- **Admin** is the top level: assigns positions, changes settings, closes semesters, sees audit history. An Admin
  can't be removed by anyone else, and the last Admin can't remove himself.
- Every other position gets officer access by default, so nothing stops working the day this ships.
- **Scoped permissions, second step:** each position gets switches an Admin can change in Settings.
  Suggested starting point:

  | Position | Suggested access |
  |---|---|
  | Admin | Everything |
  | President, Vice President | All officer tools; President can also assign positions |
  | Treasurer | View member points and exports; no corrections |
  | Brotherhood | Create Brotherhood events; decide Brotherhood point requests |
  | Service | Create Service events; decide Service point requests |
  | Social | Create events and bulletin posts |
  | Fundraising | Record Gladiator Dash (calls, Sponsorship Blitz, activities) |

- Every grant, removal and permission change is audited.
- Database: positions, who holds them, and permission switches. The existing officer flag stays as the base
  check, so current officers keep access. Medium to large.

**Andrew decides:** is the table above right, and do positions change each semester or each academic year?
Default until decided: all positions have full officer access (step one only), held until an Admin changes them.

## 5. Google Calendar — done

**Request:** link Google Calendar and the One Army points calendar.

- **One Army → Google (members), already built:** each member has a private, revocable calendar link in Me. Adding
  an "Add to Google Calendar" button makes it one tap. Google only reads links on a public HTTPS address, so this
  starts working when the app is hosted. Google refreshes subscribed calendars a few times a day, not instantly.
- **Done November 17: calendar-only events and a one-off import.** Every Google event can sit in the app as a
  calendar-only entry (no check-in, no points) that an officer turns into a points event with one form. A command
  imports a file and is safe to re-run. What is left below is making that automatic.
- **Google → One Army (officers), to build:** an officer pastes the org Google Calendar's secret iCal address into
  Settings. The app reads it a few times a day and lists new or changed Google events as **drafts**. An officer
  picks category, points, mandatory and the check-in window, then publishes. Nothing is created automatically, so a
  social lunch on the Google calendar never becomes a points event by accident.
- No Google sign-in permissions, API keys or cost. The address is a secret, so it is stored outside the settings
  list and never shown again after saving.
- Medium.

**Andrew decides:** which calendar is the source of truth. Recommendation: Google stays where officers plan; One
Army owns anything worth points. A full two-way sync through Google's API is possible later but needs Google to
review the app, and is not recommended now.

## 6. Slack

**Request:** show in a Slack channel when events are happening, while check-in stays restricted to the QR code or
link.

- The app posts to one Slack channel through a Slack **incoming webhook** (free): "Chapter Meeting check-in is open
  until 7:30 PM at MSC 2400. Scan the QR code at the event." Optional: a reminder the evening before mandatory
  events, and new bulletin posts.
- Messages never contain the check-in link, the QR code or any member's name or points, so Slack can't be used to
  check in from somewhere else.
- Officers choose which messages are sent in Settings, per event type; each event can opt out.
- Each announcement is sent once (recorded in the database), and a failed post never blocks check-in.
- Small to medium.

**Andrew does:** create the webhook in the One Army Slack workspace and give the address to the server as a
secret. **Andrew decides:** which channel, and whether reminders are wanted or only "open now".

---

## Decisions still open from the overhaul

These are officer settings with safe defaults, so nothing is blocked:

- Late check-ins: full credit, labeled Late.
- Group members can't see each other's category totals.
- Any officer decides point requests.
- Photos are kept.
- Sign-out after 30 minutes without activity.
- Amendment votes: percent of votes cast, 67% default; no quorum rule is applied.

## Not planned

Chat, payments, public profiles, push notifications before hosting, and a full two-way Google sync.
