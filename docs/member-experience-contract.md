# Member experience: Phase 0 contract

Companion to `docs/member-experience-handoff.md`. Both tracks build against the samples below. Change one only by editing this file in both tracks before writing code that depends on the change.

Drafted 19 November 2026 by the frontend track. **Status: frozen for implementation.** Both tracks use this contract, including the request ID for withdrawal and the selected semester for dismissal.

## Baseline

- **Revision:** `main` at `d8cb930`, the merge of PR #1. Its tree is identical to `c5107e8`, where the suites below were last run. Work happens on `feature/member-experience`.
- **Database:** Flyway at V24 (live local database checked 19 Nov). The next migration is V25; there is no V14.
- **Backend:** 129 passing, 2 skipped (real-calendar checks that need local files). Photo suites excluded (`PhotoProcessorTest`, `LeadershipChallengeTest`).
- **Browser:** 218 passing, 4 tour-only skipped, desktop and phone projects.
- **Known flake:** the accessibility sweeps and the leadership/challenges specs can time out under full parallel load; they pass when rerun alone. Treat a timeout there as a baseline failure, not a regression, only if it passes on a solo rerun.
- **Screens captured:** Me, Edit profile, assigned Group, unassigned Group and the Progress shell. Captured in light and dark, on desktop (1280 px) and phone (iPhone 13). The files are local, not committed.

What the baseline shows:
- On a phone, **Edit profile** sits below six rows and the socials, roughly a full screen down.
- Me mixes the profile, the semester, links, notifications, calendar, app settings and account on one long page.
- The unassigned Group screen only says to wait, and its single action leads to Challenges.
- The desktop sidebar has a Me link and a separate name block above Sign out. The phone header has no route to Me except the tab.

## Naming conventions (existing)

- Responses use **snake_case** for database-backed rows (`display_name`, `has_photo`, `cc_year`). The `/api/me` session summary is the exception and uses **camelCase** (`displayName`, `canAdmin`).
- Request bodies use **camelCase** (`ccYear`, `phoneVisible`).
- Errors: `{"code": "PROFILE", "message": "…"}` with 400 for validation, 403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 for conflicts.
- Writes return `{"status": "SAVED"}` or a similar status word.

## Fixture members

Use these identities in browser fixtures, backend tests and the walkthrough. Semester `s` is Fall 2026. Group `g` is "Group A".

| id | Roster name | Preferred name | Situation |
|---|---|---|---|
| `n1` | Jordan Lee | none | New member: empty profile, no group, no requests, 0 points. |
| `p1` | Samuel Ortiz | Sam | Awaiting placement: a pending placement request and a pending point request (Service, 2 points). CC class and major filled in; no graduation date. |
| `m` | Alex Member | Alex | Assigned to Group A with a completed profile, photo, bio and status; points reviewed. This is the existing fixture member id. |
| `c1` | Christopher Hale | Chris | Same preferred name as `c2`. CC 25, Finance. |
| `c2` | Chris Nguyen | Chris | Same preferred name as `c1`. CC 27, Computer Engineering. |
| `L` | Lee Leader | none | Holds the Leadership position; manages placements. |

## 1. Profile

### Name and photo resolution
- `name` = trimmed `preferred_name` when it isn't blank, otherwise the roster `display_name`. **Every member-facing view shows `name`.**
- `display_name` stays the roster name in every existing response, so older screens and officer tools keep working. The stable member `id` never changes.
- `roster_name` (same value as `display_name`) is returned only to the profile owner and to officers, so they can tell apart two members who both chose "Chris". Members distinguish them by CC class and major, which the directory already shows.
- `photo_version`: the photo's `updated_at` in epoch milliseconds, or `null` with no photo. The shared avatar requests `/api/members/{id}/photo?v={photo_version}`. `has_photo` stays for older callers.

### `GET /api/me/profile` (owner)
```json
{
  "id": "m",
  "display_name": "Alex Member",
  "displayName": "Alex Member",
  "roster_name": "Alex Member",
  "preferred_name": "Alex",
  "name": "Alex",
  "role": "member",
  "positions": null,
  "email": "alex@example.com",
  "personal_email": "alex.m@gmail.com",
  "work_email": null,
  "bio": "Kinesiology junior from Waco. Ask me about intramural flag football.",
  "status": {"kind": "CUSTOM", "text": "Studying for finals"},
  "major": "Kinesiology",
  "cc_year": 26,
  "grad_month": 5,
  "grad_year": 2028,
  "birthday_month": 2,
  "birthday_day": 14,
  "phone": "9795550100",
  "phone_visible": true,
  "has_photo": true,
  "photo_version": 1763560800000,
  "socials": {"instagram": "alexm"},
  "self": true
}
```
- `email` is the Google sign-in address from the roster, shown read-only as "Google sign-in".
- `personal_email` and `work_email` are optional, validated addresses, **visible only to the owner** in this version. The editor labels them "Personal email" and "School/work email".
- `status`: `{"kind": null, "text": null}` when unset (the initial state). `kind` is `ACTIVE`, `AWAY` or `CUSTOM`. `text` is required for `CUSTOM` (1–60 characters, one line) and `null` otherwise.
- `bio`: up to 150 words, `null` when empty. A word is a run of characters between Unicode whitespace, so "don't" and "well-known" each count once. Line breaks are kept (at most 2 in a row); 1,200 characters maximum as a backstop.

### `GET /api/members/{id}` (peer)
Same shape without `email`, `personal_email`, `work_email` and `roster_name`. `phone` is `null` unless `phone_visible`. `self: false`. Empty optional fields come back `null`, and the screen hides those rows.

### `GET /api/members` (directory)
```json
[
  {"id": "c1", "display_name": "Christopher Hale", "name": "Chris", "role": "member", "positions": null,
   "major": "Finance", "cc_year": 25, "grad_month": 5, "grad_year": 2026,
   "has_photo": false, "photo_version": null, "status": {"kind": "ACTIVE", "text": null}},
  {"id": "c2", "display_name": "Chris Nguyen", "name": "Chris", "role": "member", "positions": null,
   "major": "Computer Engineering", "cc_year": 27, "grad_month": null, "grad_year": null,
   "has_photo": true, "photo_version": 1763474400000, "status": {"kind": null, "text": null}}
]
```
Sorted by `lower(name)`, then id. Never includes any email or phone. Search on the screen matches `name`, `display_name` and major.

> **Open question for Andrew:** `display_name` (the roster name) is visible to every member today. Keep it in the directory so "Chris" can also be found as "Christopher Hale", or show it only to officers? The proposal keeps it, since it is already visible today.

### `POST /api/me/profile`
```json
{
  "preferredName": "Alex",
  "bio": "Kinesiology junior from Waco.",
  "statusKind": "CUSTOM",
  "statusText": "Studying for finals",
  "personalEmail": "alex.m@gmail.com",
  "workEmail": "",
  "major": "Kinesiology", "ccYear": 26, "gradMonth": 5, "gradYear": 2028,
  "phone": "9795550100", "phoneVisible": true, "birthdayMonth": 2, "birthdayDay": 14,
  "socials": {"instagram": "alexm"}
}
```
- **New fields: an absent key leaves the stored value unchanged, and `null` or `""` clears it.** An older client that never sends them keeps the member's name, bio, status and emails.
- **Existing fields keep today's behavior:** the full form is sent and replaces the stored values.
- `preferredName`: 1–40 characters after trimming, any Unicode letters, spaces and punctuation; control characters are rejected. Blank clears it, so the name falls back to the roster name.
- `statusKind: null` clears the status.
- Errors use `code: "PROFILE"` with a field-specific message, for example `"Keep your bio to 150 words (you have 151)."` or `"Enter a valid personal email, like name@example.com."`
- The response stays `{"status": "SAVED"}`, and the screen reloads the profile.

### Photo
- Unchanged endpoint: `POST /api/me/profile/photo` (multipart `photo`, JPEG/PNG, 20 MB). The screen crops in the browser and uploads the selected square as a JPEG (at most 1024 × 1024). The server normalizes it to 512 px as today.
- The response gains the new version: `{"status": "SAVED", "photo_version": 1763560800000}`. The screen swaps the avatar only after this arrives; a failed upload leaves the old photo.

### `GET /api/me` (session summary, for the Phase 4 account control)
Adds `name` and `photoVersion` (`null` without a photo) to the existing camelCase object. Nothing is removed.

## 2. Group placement

Four member-visible states for the selected semester: `UNASSIGNED`, `PENDING`, `ASSIGNED` and `DECLINED`.

### `GET /api/group/{semester}` (member)
When the member isn't in a group, the response adds `placement`:
```json
{"assigned": false, "memberId": "p1",
 "placement": {"state": "PENDING", "requestId": "r1", "requestedAt": "2026-11-19T15:04:00Z", "decidedAt": null, "note": null}}
```
```json
{"assigned": false, "memberId": "n1",
 "placement": {"state": "UNASSIGNED", "requestId": null, "requestedAt": null, "decidedAt": null, "note": null}}
```
```json
{"assigned": false, "memberId": "n1",
 "placement": {"state": "DECLINED", "requestId": "r0", "requestedAt": "2026-11-12T15:04:00Z", "decidedAt": "2026-11-13T18:20:00Z",
               "note": "Groups are full this semester; ask again in January."}}
```
When assigned, the response is today's shape plus `"placement": {"state": "ASSIGNED", …}`. A member never receives group goals, members or feed unless assigned.

### Member writes
- `POST /api/group/{semester}/placement` with body `{}`: creates the request, or returns the existing pending one (safe to tap twice). It returns the `placement` object. `409 ALREADY_ASSIGNED` if they are already in a group.
- `POST /api/group/{semester}/placement/withdraw` with body `{"requestId":"r1"}`: withdraws that specific request and returns the current state. Withdrawing something that is no longer pending returns the current state, not an error.
- `POST /api/group/{semester}/placement` after a decline creates a new request.

### Manager reads and writes (Leadership position or `challenges` switch, as today)
- `GET /api/leadership/{semester}/placements` returns the pending requests, oldest first:
  `[{"id": "r1", "member_id": "p1", "name": "Sam", "display_name": "Samuel Ortiz", "cc_year": 26, "requested_at": "…"}]`
- `POST /api/leadership/placements/{id}/approve` with `{"groupId": "g"}`: assigns and closes the request in one transaction and returns `{"status": "ASSIGNED"}`.
- `POST /api/leadership/placements/{id}/decline` with `{"note": "…" | null}`: returns `{"status": "DECLINED"}`.
- A second decision on a closed request returns `409 ALREADY_DECIDED` with the current state, and the screen refreshes.
- The existing `POST /api/leadership/{semester}/assign` also closes any pending request for that member as approved.

## 3. Onboarding

### `GET /api/me/onboarding?semester={semester}`
```json
{
  "semesterId": "s",
  "completed": 1,
  "total": 3,
  "dismissed": false,
  "steps": [
    {"key": "PROFILE", "state": "DONE", "missing": [], "to": "/me?edit=1"},
    {"key": "POINTS", "state": "TODO", "reviewedAt": null, "pendingRequests": 1, "to": "/attendance"},
    {"key": "GROUP", "state": "WAITING", "placement": "PENDING", "to": "/group"}
  ]
}
```
- Step states: `TODO`, `WAITING` (only `GROUP` while a placement is pending) and `DONE`.
- **PROFILE** is `DONE` when the name, `cc_year`, `major`, `grad_month` and `grad_year` are all set (the proposed basics; confirm with Andrew). Name always resolves, so in practice that means the other four. `missing` lists the unset keys in form order. `to` opens the editor focused on the first missing field: `/me?edit=1&field=cc_year`. Completion carries across semesters.
- **POINTS** is `DONE` once the member presses **I've reviewed my points** for this semester. `pendingRequests` counts their own pending point requests and is shown separately. It never affects `state`.
- **GROUP** is `DONE` when assigned for this semester, `WAITING` while pending, and `TODO` when unassigned or declined. Once assigned, `to` becomes `/group/challenges`.
- `dismissed` is the member's "hide for now" choice, kept per member (not per semester). It hides only the Progress section; Me still links to the list.

### Writes
- `POST /api/me/onboarding/points-reviewed` with `{"semester": "s"}`: returns the full summary above (safe to repeat).
- `POST /api/me/onboarding/dismiss` with `{"dismissed": true, "semester": "s"}`: returns the full summary.

## Frontend routes added

- `/me?edit=1` opens the profile editor; `&field=<key>` focuses that field.
- No other new routes. Group placement lives on `/group`, and onboarding on `/progress` and `/me`.
