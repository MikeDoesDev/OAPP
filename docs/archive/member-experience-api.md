# Member experience API

Local integration reference for the member profile, leadership placement and onboarding screens. Identifiers in examples are abbreviated. The API uses UUIDs. The baseline and sample member scenarios are in [Phase 0 notes](member-experience-contract.md).

## 1. Member identity and contacts

Member-facing profile and directory rows use `display_name` for the trimmed preferred name, falling back to the roster name. The stable member ID is the key for sign-in, points and assignments. The officer roster uses the roster name. The placement queue identifies the same person by both names.

### Read the profile

Example fields from `GET /api/me/profile`. The existing academic, birthday, phone, social and position fields remain available.

```json
{
  "id": "m", "display_name": "Alex", "displayName": "Alex", "preferred_name": "Alex",
  "bio": "Design student from Waco.", "status_kind": "CUSTOM", "status_text": "Studying for finals",
  "email": "alex@example.com", "personal_email": "home@example.com", "school_work_email": null,
  "cc_year": 26, "major": "Design", "grad_month": 5, "grad_year": 2028,
  "has_photo": true, "photo_revision": "d4540051-34f6-47d6-9e91-52222426b898", "self": true
}
```

Both optional contact addresses and the Google sign-in address are owner-only profile fields. The peer profile at `GET /api/members/{id}` applies the member's phone-sharing preference. The directory at `GET /api/members` returns active members with resolved names, CC class, major, photo and status. It omits phone and email fields. Two members may share the same name. Rows sort by lowercased display name, then member ID.

### Save the profile

`POST /api/me/profile` accepts the existing full profile form plus optional identity edits.

```json
{
  "major": "Design", "ccYear": 26, "gradMonth": 5, "gradYear": 2028,
  "phone": null, "phoneVisible": false, "birthdayMonth": null, "birthdayDay": null, "socials": {},
  "preferredName": "Alex", "bio": "Design student from Waco.",
  "statusKind": "CUSTOM", "statusText": "Studying for finals",
  "personalEmail": "home@example.com", "schoolWorkEmail": null
}
```

Omit a new key to keep its stored value. Send null to clear it. The original form fields retain their full-form replacement behavior. Preferred names accept Unicode and up to 160 characters. Status is voluntary. Its three choices are ACTIVE, AWAY and CUSTOM. Custom text allows up to 120 characters. Clearing the status removes its text. A bio allows up to 150 words, counted as nonempty runs between whitespace. A valid save returns `{"status":"SAVED"}`.

### Photo and navigation

The authenticated `POST /api/me/profile/photo` accepts the cropped JPEG or PNG via multipart field `photo`. A successful replacement returns `status: SAVED` and a fresh `photo_revision` UUID. Use it in `/api/members/{id}/photo?v={photo_revision}`. A rejected replacement preserves the old image and revision. The session summary at `GET /api/me` supplies the resolved `displayName` and a nullable `photoRevision`. Both contact slots are independent of login.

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
