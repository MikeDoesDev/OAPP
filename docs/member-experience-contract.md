# Member experience: Phase 0 baseline and frontend notes

Companion to `docs/member-experience-handoff.md`. **The wire contract is the backend's `docs/member-experience-api.md`,** on branch `feature/member-experience-api` (worktree `MDD\org-points-member-api`). The frontend builds against it as written. This file records the baseline, the shared fixture members, the frontend routes and the questions the frontend needs answered before it freezes. Change the contract only by editing `member-experience-api.md` first.

Updated 19 November 2026 by the frontend track.

## Baseline

- **Revision:** `main` at `d8cb930`, the merge of PR #1. Its tree is identical to `c5107e8`, where the suites below were last run. Frontend work happens on `feature/member-experience`; backend work happens on `feature/member-experience-api`.
- **Database:** the live local database is at Flyway V24 (checked 19 Nov). The backend branch adds V25 (profile identity), V26 (group placement) and V27 (points reviews). There is no V14.
- **Backend:** 129 passing, 2 skipped (real-calendar checks that need local files). Photo suites excluded (`PhotoProcessorTest`, `LeadershipChallengeTest`). Run the photo suites in Phase 1, because the photo revision changes photo writes.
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

## How the frontend reads the backend contract

- `display_name` is the resolved name everywhere a member sees it (from the backend's `member_public_identity` view), so existing screens pick up preferred names without changes.
- The avatar URL becomes `/api/members/{id}/photo?v={photo_revision}`. With no revision yet, it falls back to `has_photo` and initials.
- Profile POST: send only the new keys a form touched. A cleared field is sent as `null`. Existing fields are sent in full, as today.
- The bio counter splits on Unicode whitespace (`/\s+/u`) and ignores empty tokens, matching the server.
- Onboarding "hide for now" is stored per device (local storage), as the backend note allows. Completion always comes from the server summary.

## Frontend routes

- `/me?edit=1` opens the profile editor. `&field=<name>` focuses a field, using the onboarding `missingProfileFields` names (`ccYear`, `major`, `graduation`).
- Onboarding destinations: profile → `/me?edit=1&field=…`, points → `/attendance`, group → `/group` (then `/group/challenges` once assigned).
- No other new routes.

## Questions for the backend before freezing

1. **Lengths:** what are the server maximums for `preferredName` (the column allows 160) and `statusText` (the column allows 120)? The editor will use the same `maxLength`. The handoff asks for a "short" custom status, so the frontend suggests 60.
2. **Officers telling duplicates apart:** where do authorized officers get the roster name now that `display_name` is resolved? For example, a `roster_name` field on officer-facing rows (the roster, placements queue, point-request queue).
3. **Placements queue:** please add `ccYear` (and `photoRevision` if cheap) to `GET /api/leadership/{semester}/placements`, so two pending "Alex"es can be told apart and shown with avatars.
4. **Session summary:** does `GET /api/me` return the resolved `displayName` and a `photoRevision`? The Phase 4 account control (avatar plus name in the sidebar and phone header) needs both, without fetching the full profile.
5. **Directory:** does `GET /api/members` include `status_kind` and `status_text`? The directory preview should match the profile header.
6. **Conflicts:** what error `code`s do a second decision on the same request, a request while already assigned, and a withdraw after a decision return? The screen shows the current state for each and refreshes.
7. **Placement on the Group home:** the frontend will call `GET /api/group/{semester}/placement` alongside `GET /api/group/{semester}`. Confirm the home response stays unchanged for unassigned members (`{"assigned": false, "memberId": …}`).
8. **Photo upload response:** does `POST /api/me/profile/photo` return the new `photo_revision`? That would let the screen swap the avatar without a second fetch. If not, the screen re-fetches the profile.

## Integration note (19 Nov)

The backend now uses the original Phase 0 contract (frozen in its worktree, with the withdraw `requestId` and a semester on dismissal) for **placement and onboarding**, and the frontend follows it. For the **profile**, the backend code and the frozen text differ. The frontend follows the code:

| Frozen text | Backend code and frontend |
|---|---|
| `name` (resolved) plus `display_name` (roster) | `display_name` is the resolved name; no separate `name` |
| `photo_version` (epoch ms) | `photo_revision` (opaque string) |
| `status: {kind, text}` | flat `status_kind`, `status_text` |
| `work_email` / `workEmail` | `school_work_email` / `schoolWorkEmail` |
| preferred name 1–40, status 1–60 | preferred name up to 160, status up to 120 |

Settle this at integration by updating the frozen text to match the code, unless the backend changes the code first.
