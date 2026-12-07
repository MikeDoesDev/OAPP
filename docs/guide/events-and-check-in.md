# Member Events page

Members see the selected semester's events in three groups: Happening now (check-in window open), Upcoming (grouped by day) and Past (newest first, filterable: All, Attended, Missed, Mandatory). A summary line shows "Mandatory events: attended X of Y". Times are Central Time; an event's time is its check-in opening time (events have no separate start time).

Statuses come from `MemberEvents` (GET /api/me/events): ATTENDED, CREDIT_REMOVED (an officer revoked it), OPEN, UPCOMING, MISSED (mandatory and ended without attendance), NOT_ATTENDED (optional and ended), CANCELLED (closed before check-in opened; never counted as missed). The response never includes check-in tokens, share links or passwords, so seeing an event does not allow checking in without the QR code.

Officers mark events mandatory and add an optional location when creating an event, or later from the event's detail view (POST /api/officer/events/{id}/details). V8 adds both columns; existing events default to optional.

Navigation: Events is in the desktop sidebar and replaces Attendance in the phone tab bar (Progress, Events, Group, Officer, Me). The existing attendance history page is unchanged and opens from the Events page's "My attendance" button (and the desktop sidebar).


## Excused absences and attendance record
Rules (AbsenceService; change with tests if officers want different ones):
- Only mandatory events can be excused. Members request any time before the event until 7 days after it ends, unless they already have attendance for it.
- One live (pending or approved) request per member per event, enforced by a partial unique index. Denied or withdrawn requests stay as history; after a denial the member may ask again.
- Any officer approves or denies from Officer Portal > Absences (count of pending shown on the tab). A denial requires a short reason, shown to the member. A request can only be decided once.
- An approved excuse turns MISSED into EXCUSED. It never adds points, and real attendance always wins over an excuse.

Attendance record on the Events page (AttendanceStats, from ended mandatory events):
- Streak: consecutive attended mandatory events counting back from the most recent; excused ones are skipped, a miss or removed credit ends it.
- Rate: attended out of the last 10 mandatory events, excluding excused ones.
- Unexcused absences (all semester) and a 10-segment colored history bar.

Endpoints: POST/GET /api/me/absences, POST /api/me/absences/{id}/withdraw, GET /api/officer/absences, POST /api/officer/absences/{id}/decide. V9 adds absence_requests.

## Calendar-only events and the Google Calendar import
Events have a kind (V19). **POINTS** events are the usual ones: a check-in window, a QR code, a category and points. **CALENDAR** events are on the calendar for everyone and nothing more: no check-in, no points, no category, never mandatory, no absence requests, no point requests, and they never count as attended or missed. They exist so the whole One Army Google Calendar (meetings, games, deadlines, socials) shows in the app next to the points events.

What members see: calendar-only events in the same lists, calendar and event pages, showing the time (or "All day") and place but no category or points. Their statuses are UPCOMING, HAPPENING (shown under Happening now), ENDED (no badge) and CANCELLED. The event page says "No points: on the One Army calendar. There is no check-in for it." A check-in link to one (there is none in practice: the token is random and never shown) explains the same instead of offering a button. Because a full org calendar has a couple of hundred entries, the Events list shows the next 12 upcoming and the last 15 past events with a "Show more" button; the month calendar marks days that only have calendar-only events with a hollow dot ("No points" in the legend).

What officers see: the event list has a "Calendar only (no points)" filter and shows "Calendar only" in the category column. Opening one shows its time and place, **Assign points**, **Edit event** and the point-requirement panel (a calendar-only event such as Semi can still carry a point bar for buying tickets). Assign points opens the edit form with points switched on; once saved it is an ordinary points event and **Show link and QR** gives its check-in link.

Server rules: AttendanceService and OfficerService refuse check-ins and manual attendance (409 CALENDAR_ONLY); PointRequestService refuses EVENT requests for them; the details endpoint refuses mandatory=true; the officer dashboard's "last event" only looks at points events. The database enforces the same with checks: a CALENDAR event has 0 points and is not mandatory, and a POINTS event must have a category.

### Importing a calendar
`CalendarImport` takes a list of items (uid, title, start, end, all-day, location) and, in one transaction:
- puts each in its semester by date in Central Time (January–June: Spring, July–December: Fall), creating the semester without dates if it does not exist yet (audited SEMESTER_CREATED); items in a closed semester are skipped;
- matches items by uid (`events.external_uid`), so re-importing the same file updates changed titles, times and places, adds new ones and never duplicates. An event an officer has edited or given points is left alone (so officers' changes are never overwritten);
- records one CALENDAR_IMPORTED audit entry with the counts.

For a one-off load from a file, an officer-run command works without stopping the app; it backs up the database first:

```
powershell -ExecutionPolicy Bypass -File scripts\import-calendar.ps1 -File ..\org-points-tools\imports\one-army-2026-2027.tsv -As officer@example.com
```

The file is tab-separated: `uid, start, end, allDay, title, location`, times as UTC instants, `#` lines ignored. `org-points-tools\imports\google_to_tsv.py` turns a saved Google Calendar events listing into that file (all-day events run midnight to midnight Central; cancelled events are skipped). Import files stay outside the repo.

## Editing events
Officers edit any event in full from its page (Officer Portal > Events > open > **Edit event**; on a calendar-only event also **Assign points**): name, start and end (or all day, with an optional last day for multi-day events), place, and **Earns points** with category, points, mandatory and late time. POST /api/officer/events/{id}/edit, officer only, audited as EVENT_EDITED with what changed. Rules (EventService.edit):
- Check-ins already recorded keep the points and category they were given; changing an event's points never rewrites anyone's totals. Adjust individual members from Members if needed. The form says how many have checked in.
- An event with check-ins, or pending point requests, can't be switched back to calendar-only (close check-in instead).
- The end must follow the start, a late time must fall inside the window, and a closed semester can't be edited.
- An edited event is marked (V20 `edited_at`, `edited_by`) and a later calendar import leaves it alone.

Check-in links and QR codes cost nothing ahead of time: the link is made the first time an officer presses Show link and QR (one small database write for that event), the QR picture is drawn when it is viewed, and check-in only works inside the event's window. Nothing is generated for events far in the future unless an officer asks.

### Automatic Google Calendar sync
An Admin connects the calendar once in Officer Portal > Admin > Settings > **Google Calendar sync** by pasting its iCal address (Google Calendar > Settings > the calendar > Integrate calendar > "Secret address in iCal format"). The app then reads it every six hours (CalendarSync, 00:07/06:07/12:07/18:07 Central) and on **Sync now**:
- new Google events become calendar-only events and changed ones are updated (CalendarImport), placed in semesters the usual way;
- upcoming calendar-only events no longer on Google are marked cancelled, and restored if they come back;
- events an officer edited or gave points, and anything in a closed semester, are never touched;
- only runs that change something are written to the audit history.

The .ics reader (CalendarFeed) expands repeating events into occurrences named exactly as Google names them (`<id>_<UTC start>`, `<id>_<date>` for all-day, and a "this and following" split keeps the original id), so the sync matches events loaded earlier from Google's own list. Checked against the real One Army calendar: 195 of 197 match exactly; the other two are private events, which only the secret address includes. A public address leaves private events out, so the screen warns when one is used. Supported repeat rules: daily, weekly, monthly and yearly with interval, count, until, weekdays (with "first Tuesday"-style ordinals), month days, months and excluded dates; a series with anything else is skipped and counted, never guessed.

Safety: only `https://calendar.google.com/calendar/ical/…/basic.ics` is accepted, redirects aren't followed, reads time out after 30 seconds and stop at 5 MB. The address is a secret (it opens the calendar), so it is stored once (V23 `calendar_sync`) and only shown masked. If the Admin who connected it loses officer access, syncing stops with a message until an Admin saves the address again.

Members: the private calendar link (Me) now has **Add to Google Calendar**, which subscribes in one tap. Google has to reach the app to read it, so the button appears once the app is at its public HTTPS address; on this computer the screen says so and the link can still be copied.
