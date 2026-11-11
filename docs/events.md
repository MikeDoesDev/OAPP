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
