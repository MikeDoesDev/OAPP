# Member Events page

Members see the selected semester's events in three groups: Happening now (check-in window open), Upcoming (grouped by day) and Past (newest first, filterable: All, Attended, Missed, Mandatory). A summary line shows "Mandatory events: attended X of Y". Times are Central Time; an event's time is its check-in opening time (events have no separate start time).

Statuses come from `MemberEvents` (GET /api/me/events): ATTENDED, CREDIT_REMOVED (an officer revoked it), OPEN, UPCOMING, MISSED (mandatory and ended without attendance), NOT_ATTENDED (optional and ended), CANCELLED (closed before check-in opened; never counted as missed). The response never includes check-in tokens, share links or passwords, so seeing an event does not allow checking in without the QR code.

Officers mark events mandatory and add an optional location when creating an event, or later from the event's detail view (POST /api/officer/events/{id}/details). V8 adds both columns; existing events default to optional.

Navigation: Events is in the desktop sidebar and replaces Attendance in the phone tab bar (Progress, Events, Group, Officer, Me). The existing attendance history page is unchanged and opens from the Events page's "My attendance" button (and the desktop sidebar).

Next on the roadmap: excused absences (officer-approved) and attendance streaks, built on the mandatory flag.
