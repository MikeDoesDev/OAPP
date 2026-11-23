# Member experience: Phase 0 baseline and frontend notes

The [implementation handoff](member-experience-handoff.md) defines the member journeys. The [API reference](member-experience-api.md) defines their request and response formats. This page records the starting point and example members.

Updated 19 November 2026 by the frontend track.

## Baseline

- **Revision:** `main` at `d8cb930`, the merge of PR #1. Its tree is identical to `c5107e8`, where the suites below were last run. Frontend work happens on `feature/member-experience`; backend work happens on `feature/member-experience-api`.
- **Database:** the live local database is at Flyway V24 (checked 19 Nov). The backend branch adds V25 (profile identity), V26 (group placement) and V27 (points reviews). There is no V14.
- **Backend baseline on 19 November.** The full suite at `d8cb930` ran 153 tests, including both photo suites. 151 passed and two calendar checks skipped because their local files were unavailable.
- **Browser:** 218 passing, 4 tour-only skipped, desktop and phone projects.
- **Known flake:** the accessibility sweeps and the leadership/challenges specs can time out under full parallel load. A timeout there counts as a baseline failure, not a regression, only if the spec passes when rerun alone.
- **Screens captured:** Me, Edit profile, assigned Group, unassigned Group and the Progress shell. Captured in light and dark, on desktop (1280 px) and phone (iPhone 13). The files are local, not committed.

What the baseline shows:
- On a phone, **Edit profile** sits below six rows and the socials, roughly a full screen down.
- Me mixes the profile, the semester, links, notifications, calendar, app settings and account on one long page.
- The unassigned Group screen only says to wait, and its single action leads to Challenges.
- The desktop sidebar has a Me link and a separate name block above Sign out. The phone header has no route to Me except the tab.

## Fixture members

Browser fixtures use these identities. The backend examples use the same three situations, with every member called Alex to test duplicate names. Semester `s` is Fall 2026. Group `g` is "Group A".

| id | Roster name | Preferred name | Situation |
|---|---|---|---|
| `n1` | Jordan Lee | none | New member: empty profile, no group, no requests, 0 points. |
| `p1` | Samuel Ortiz | Sam | Awaiting placement: a pending placement request and a pending point request. CC class and major filled in; no graduation date. |
| `m` | Alex Member | Alex | Assigned to Group A with a completed profile, photo, bio and status; points reviewed. This is the existing fixture member id. |
| `c1` | Christopher Hale | Chris | Same preferred name as `c2`. CC 25, Finance. |
| `c2` | Chris Nguyen | Chris | Same preferred name as `c1`. CC 27, Computer Engineering. |
| `L` | Lee Leader | none | Holds the Leadership position; manages placements. |

The implemented request and response examples, including the profile editor links, are in [Member experience API](member-experience-api.md).
