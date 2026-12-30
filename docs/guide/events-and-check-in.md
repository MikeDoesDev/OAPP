# Events and check-in

What members and officers see on Events, how QR check-in works, excused absences, and the Google Calendar sync.
Point requests for a missed check-in are in [points-and-requests.md](points-and-requests.md).

## Event types

Every event has one **Type** (V38): None, Service, Brotherhood, Leadership, Gladiator Dash or Sponsorship Blitz.

| Kind of event | Check-in | Points | Notes |
|---|---|---|---|
| Service, Brotherhood, Leadership | QR check-in | The event's points in that category | The only types that earn points (the database refuses points on any other type) |
| Gladiator Dash, Sponsorship Blitz | QR check-in | None | Checking in at a Gladiator Dash event counts as a qualifying activity |
| Type None, mandatory | QR check-in | None ("Attendance only") | A meeting: counts for the attendance streak |
| Type None, not mandatory | No check-in | None | **Calendar-only**: on the calendar so the whole One Army calendar shows in the app |

Calendar-only events (V19, kind `CALENDAR`) have no check-in, no points, no absence or point requests, and never
count as attended or missed. Their statuses are UPCOMING, HAPPENING, ENDED and CANCELLED. The server refuses
check-ins and manual attendance on them (`409 CALENDAR_ONLY`), and the database enforces that they have 0 points and
aren't mandatory.

## What members see

- **Events tab** (`/events`): a list plus **Day, 3 Days, Week and Month** views. Week is the first view; the app
  remembers the last one chosen on that device. On a phone the view switch spans its own row with five equal
  segments (labels step down to caption size under 360 px so all five fit at 320 px), and **Today** and the arrows sit
  on the row below the date title. Hours run down the side, the current time is a red line, all-day
  events sit at the top, and you can swipe or use the arrows. The chosen view and day are in the address, so Back and
  refresh return to them.
- **List**: Happening now, Upcoming (the next 12 with **Show more**) and Past (the last 15 with **Show earlier
  events**). A search box matches name, category or place.
- **Past events** are cards (`PastEvents.tsx`): the date tile takes the status color, and an attended card shows what
  it earned and the semester total it brought you to. An event that ended in the last 14 days, earns points and has
  nothing waiting offers **I was there: request points**, which opens the request form already set to that event.
  A card with a request waiting shows **Points requested**.
- **Event page** (`/events/:id`): time, place, type and points, the check-in line when check-in differs from the
  event time, Add to calendar, **Copy for Slack**, and any point requirement.
- Times are always Central Time.

Statuses come from `MemberEvents` (`GET /api/me/events`): ATTENDED, LATE, CREDIT_REMOVED (an officer removed it),
OPEN, UPCOMING, MISSED (mandatory and ended without attendance), NOT_ATTENDED (optional and ended), EXCUSED, WAITING
(a point request for it is waiting) and CANCELLED (closed before check-in opened; never counted as missed). The
response never includes check-in tokens, share links or passwords, so seeing an event doesn't let anyone check in
without the QR code. A test (`memberFacingReadsNeverContainTheCheckInToken`) guards this.

Attendance (streak, last 8 mandatory events, semester percentage) is on **Progress**, not Events. See
[points-and-requests.md](points-and-requests.md#attendance-on-progress).

## Event time and check-in window

- An event has its own start and end (V31, decision D2), separate from the **check-in window** (`opens_at` to
  `closes_at`). Empty event times mean "same as check-in". Officers can open check-in early or keep it open late.
- An optional **Late after** time inside the window labels later check-ins Late. Credit follows the late-credit
  setting ([points-and-requests.md](points-and-requests.md#late-check-ins)).
- Multi-day events show on each day ("Day 2 of 3"). All-day events run midnight to midnight Central.

## Check-in

1. An officer who runs the event presses **Show link and QR**. The link is made the first time (one database write);
   the same link comes back every time after. **Download QR** is named after the event. The QR picture is drawn when
   viewed (`GET /api/officer/events/{id}/qr`), only for officers who can run that event.
2. A member scans it and lands on `/check-in/<token>`. Signed out, they go through Google sign-in and come back to the
   same check-in.
3. `POST /api/check-ins/{token}` records attendance, inside the window only. A second tap returns the existing record:
   one check-in per member per event, enforced by the database. Points and category are copied onto the attendance
   row, so editing the event later never rewrites anyone's credit.
4. The page shows the points actually recorded, including zero. A failed check-in says "You're not checked in
   yet". With no signal, the check-in is saved on the phone and sent later (below).

### No signal: the check-in is saved on the phone (T14)

When **Confirm my attendance** can't reach the server, the phone saves the check-in and the page says **"Saved on
this phone. You are NOT checked in yet."** The app never shows success before the server says so, and the server is
unchanged: it decides the window, password and code by its own clock, and the app sends no times.

- **What is saved:** `localStorage` key `oa-pending-checkins`, one entry per member and event: member id, link token,
  the event password and rotating code if any, the event's name and id, and when it was saved. Frontend only
  (`features/events/checkInQueue.ts`, sent by `PendingCheckIns.tsx` in the app shell).
- **When it is sent:** at once, when the connection comes back, when the app returns to the front, and every 20
  seconds while the app is open, each time with a fresh CSRF token. Only while **the same member** is signed in;
  another member's saved check-in on a shared phone is never sent or shown.
- **Expiry:** an entry is deleted 12 hours after it was saved. The password is deleted as soon as the entry is
  sent, refused or expired.
- **While offline,** the offline banner says "1 check-in waiting to send".
- **What the member sees next**, on the check-in page if it's open, or anywhere in the app:
  - **Accepted:** the usual confirmation on the check-in page, or a toast ("You're checked in to …") elsewhere.
  - **Check-in had closed:** "Your phone reconnected after check-in closed", with **Request points for this event**.
    That opens the event's point request (`/events/<id>?request=points`), filled in with what happened for the member
    to check and send.
  - **Wrong password:** "The event password was incorrect … Enter it again", with the password field.
  - **Rotating code expired:** "Scan the code on the screen again".
  - **Signed out:** the check-in is kept, and the page (or a line on other screens) asks them to sign in again. The
    sign-in page says a check-in is waiting.
  - Any other refusal shows the server's message. On other screens a line says "Your saved check-in to … wasn't
    recorded. See what to do", which opens the check-in page; the explanation shows there once.

### Opened with no signal at all (T48)

When a check-in link opens and the server can't be reached to say who is signed in, the phone saves the check-in for
the member it remembers: "You're offline", who it is for, and **Confirm my attendance**. From there everything is T14
above: the same queue, wording, sending and expiry. The code is `app/OfflineStart.tsx`,
`features/events/OfflineCheckIn.tsx` and `features/auth/remembered.ts`.

- **What the phone remembers:** `localStorage` key `oa-remembered-member`, the member's id and name, written after each
  successful `/api/me`. It grants nothing: it opens no other screen and shows no member data. The check-in is still sent
  only while that same member is signed in, and the server decides.
- **When it is forgotten:** on sign-out, on any `401`, when the membership has ended (`403` from `/api/me`), and when
  someone else signs in. Alumni are never remembered. Nor is anyone who unticked **Keep me signed in**: the sign-in page
  notes that choice on the phone (`oa-shared-device`) until a sign-in with it ticked. The server doesn't tell the app
  about the choice, so a session started unticked before T48 went live is remembered until it ends.
- **Not you?** On a shared phone this saves nothing, takes back a check-in saved a moment ago by mistake, and explains
  what to do. A check-in the member saved earlier stays.
- **The event isn't known offline,** so the saved entry has no event name or id (`''`), and messages leave the name out.
  - **Password:** the page says one may be needed. The server refuses the first send, and the check-in page asks for it.
    That uses one of the member's five tries.
  - **Saved before check-in opened:** the server refuses it like a closed one. The page says it was too early and lets
    the member confirm once check-in opens.
  - **Code on a screen:** it still expires after the usual 90 seconds, so the member often has to scan again.
- **Any other screen, or nobody remembered:** a plain "You're offline" page with **Try again**. It also opens by itself
  when signal returns. A server that answers with an error still shows the sign-in page with that error.
- **Not covered:** a phone (or browser) that has never opened the app. Nothing is stored there yet, so the link can't
  open and nothing can be saved. On an iPhone the home-screen app and Safari store things separately, and a scanned code
  opens in Safari, so the member must have signed in there.

Tokens are 256-bit random values stored hashed. **Replace link** (decision D11: any officer who runs that event's
category, after a warning) turns off the old link and every printed QR code. A lasting QR code isn't proof of
presence: a photo of it works from anywhere. A code on a screen (below) makes that much harder.

**Check-in passwords** (optional). An officer can require a password when creating an event, or set or replace it
from the event. 4–72 bytes, case-sensitive, stored as a BCrypt hash, never in the link or the QR. Five wrong tries
lock that member out of that event for up to five minutes. Replacing it resets the count.

**QR code on a screen** (rotating, T10, V42). On the officer event page, **QR code** chooses between *Printed/shared
link (lasting)*, the default, and *On a screen (changes every 30 s)*. Switching to a screen warns that printed QR codes
and shared links stop working for the event; switching back makes them work again. Both are audited
(`QR_MODE_CHANGED`).
- **Open display screen** (`/officer/events/:id/display`) replaces Show link and QR: the code as large as the screen
  allows, the event's name, a ring counting down to the next code, and the live check-in count. It follows the
  server's clock, keeps the screen awake where the browser allows (Wake Lock), offers **Full screen**, and after a
  network blip keeps the last code up and reconnects by itself.
- Each code is the first 8 characters of base32(HMAC-SHA256(event secret, event id ‖ 30-second window)), carried as
  `?c=` on the check-in link (`RotatingQr`). The secret (`events.rotation_secret`, 32 random bytes) is made the first
  time an event switches and never leaves the server. `GET /api/officer/events/{id}/rotating` gives the display the
  current link, when it changes and the server's time; `GET /api/officer/events/{id}/qr?rotating=1` draws it. Both,
  and the switch (`POST /api/officer/events/{id}/qr-mode`), are for officers who can run the event.
- A check-in to such an event needs a code that first appeared at most **90 seconds** ago (Settings → Attendance,
  `checkin.rotating_qr_grace_seconds`, 60–600), so a slow sign-in still counts but a shared screenshot soon stops
  working. Otherwise the member sees "This code has expired. Scan the code on the screen again." (`422
  CODE_EXPIRED`), never a success. The code is checked before the password, so an old code never uses up password
  tries. The code survives Google sign-in.
- Officers adding missed attendance and members' point requests work as before. Events on their lasting link ignore
  codes.

**Restricted events.** An event can carry a point bar (Semi and others). See
[points-and-requests.md](points-and-requests.md#requirements-on-restricted-events).

## Officers: creating and editing events

- **Create event** (Officer Portal → Events): name, type, points, start and end, check-in window, place, mandatory,
  late time, password and requirement. Who may create which type depends on their position's switches
  ([officer-portal-and-positions.md](officer-portal-and-positions.md)).
- **Edit event** (open an event → Edit event; `POST /api/officer/events/{id}/edit`, audited as EVENT_EDITED with
  what changed): every field. Check-ins already recorded keep their points; the form says how many have checked in.
  An event with check-ins or waiting point requests can't go back to calendar-only. The end must follow the start,
  the late time must fall inside the window, and a closed semester can't be edited. An edited event is marked
  (V20 `edited_at`, `edited_by`) and the calendar sync leaves it alone.
- **Assign points** on a calendar-only event turns it into a points event.
- **Edit events** (bulk): select events with checkboxes and search, then set the type and points on all of them, or
  make them mandatory. Events your position doesn't run show **Locked**. Members who already checked in keep their
  points.
- **Officer tools** on the ordinary event page: Show link and QR (or Open display screen), Change type or points, Edit event, and
  **N checked in**, for officers who run that kind of event. Members never see it.
- **Live attendance** (Officer Portal → Events → an event): names, times, points given, how each was recorded, and
  removed or valid status. It refreshes every 5 seconds while the check-in window is open (from 2 minutes before it
  opens until it closes or an officer closes it), and every 2 minutes otherwise. **Download CSV** adds who missed or
  was excused once a mandatory event has ended ([officer-portal-and-positions.md](officer-portal-and-positions.md#downloads-csv)).
- **Corrections**: add a missed check-in (needs a reason; records when the officer added it, not a made-up scan time),
  remove or restore credit, and mark a record late or on time. All audited. See
  [officer-portal-and-positions.md](officer-portal-and-positions.md#corrections).

## Excused absences

Rules (`AbsenceService`):
- Only mandatory events can be excused. Members ask from the event, any time before it until 7 days after it ends,
  unless they already have attendance for it, and not in a closed semester.
- One live (waiting or approved) request per member per event, enforced by a partial unique index. Denied or
  withdrawn requests stay as history; after a denial the member may ask again.
- **Who decides** follows the event's area (V39 routing): that category's chair plus President and Vice President;
  Gladiator Dash and Blitz events go to positions with the `gd` switch; meetings with no type go to President and VP.
  Officers find them in Officer Portal → Requests → **Absences** (`/officer/absences` opens it).
- A denial needs a short reason, shown to the member. A request is decided once.
- An approved excuse turns MISSED into EXCUSED. It never adds points, and real attendance always wins.

Endpoints: `POST`/`GET /api/me/absences`, `POST /api/me/absences/{id}/withdraw`, `GET /api/officer/absences`,
`POST /api/officer/absences/{id}/decide`. Table from V9.

## Google Calendar

### Automatic sync

An Admin connects the calendar once in Officer Portal → Admin → Settings → **Google Calendar sync** by pasting its
secret iCal address (Google Calendar → Settings → the calendar → Integrate calendar → "Secret address in iCal
format"). The app then reads it every six hours (`CalendarSync`, see [architecture.md](architecture.md#scheduled-jobs))
and on **Sync now**:
- new Google events become calendar-only events and changed ones are updated, placed in semesters by date in Central
  Time (January–June Spring, July–December Fall; a missing semester is created without dates);
- upcoming calendar-only events no longer on Google are marked cancelled, and restored if they come back;
- events an officer edited or gave points, and anything in a closed semester, are never touched;
- only runs that change something go into the audit history.

The reader (`CalendarFeed`) expands repeating events (daily, weekly, monthly, yearly with interval, count, until,
weekdays and ordinals, month days, months and excluded dates). A series with any other rule is skipped and counted,
never guessed.

Safety: only `https://calendar.google.com/calendar/ical/…/basic.ics` addresses are accepted, redirects aren't
followed, reads stop after 30 seconds or 5 MB. The address is a secret, stored once (V23 `calendar_sync`) and shown
masked. If the Admin who connected it loses officer access, syncing stops with a message until an Admin saves it
again. A public address leaves private events out, so the screen warns when one is used.

### One-off import from a file

`CalendarImport` loads a tab-separated file (`uid, start, end, allDay, title, location`, UTC instants, `#` lines
ignored) in one transaction, matching by uid (`events.external_uid`) so a re-import updates instead of duplicating.
An officer runs it with `scripts\import-calendar.ps1 -File <file> -As <officer email>`; the script backs up the
database first. Import files stay outside the repository.

### Members' own calendars

**Me → Settings → calendar**: a private calendar link for the selected semester, and **Add to Google Calendar**.
Details in [community-and-notifications.md](community-and-notifications.md#private-calendar-link).
