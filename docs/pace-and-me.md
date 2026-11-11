# Pace and the Me tab

## Pace (a guide, not official standing)
Implemented in `PacePolicy` (backend) and `Pace.tsx` (display). Needs the semester's start and end dates; officers set them in Officer Portal > Semester dates (new endpoint `POST /api/officer/semesters/{id}/dates`). Without dates, progress shows plain totals.

- Expected by today = requirement spread evenly from the first to the last day (both inclusive). Today counts as time still available.
- ON_TRACK: earned at or above expected by today.
- BEHIND: below expected, and catching up needs at most 1.5x the normal weekly rate.
- AT_RISK: catching up needs more than 1.5x the normal rate, or behind with fewer than 14 days left.
- Also COMPLETE, NOT_STARTED (before the first day), ENDED_SHORT (after the last day), NO_DATES.
- Dates are Central Time calendar days.

Members see a status pill, a tick on the bar at "expected by today", the due date and points per week to catch up. Officers see Behind / At risk flags in Member points and can filter by "Behind or at risk" or "At risk"; the CSV export includes service_pace, brotherhood_pace and leadership_pace.

The 1.5x and 14-day thresholds are product choices, not organization policy. Change them in `PacePolicy` (with tests) if officers want different rules.

## Me tab
Profile (own name, email, role; Leadership Officer when appointed for the selected semester), this semester's categories with pace and events attended, install status (Install button on Chrome/Android, Share > Add to Home Screen steps on iPhone, Installed when running as the app), appearance (Light, Dark, System), privacy notes and sign out. `GET /api/me/profile` returns only the caller's own record.

On phones the Dark mode and Sign out buttons moved from the header into Me, and Me is the last tab in the bottom bar. On desktop, Me is in the sidebar and the header toggle remains. The theme choice is shared app-wide (`theme.ts`) and applied before first render.
