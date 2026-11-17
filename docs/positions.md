# Leadership positions

Plan item 4, step one (docs/next-plan.md). Officer Portal > Admin > Roles is now **Positions and access**.

## Positions
Admin, President, Vice President, Treasurer, Brotherhood, Service, Social, Fundraising (V21 `positions`, fixed list). A member can hold several (`member_positions`). Positions are held until an Admin changes them; they don't reset each semester.

- Giving a member any position also gives them officer access (audited OFFICER_GRANTED "with the … position").
- Taking a position away leaves officer access as it is; revoke that separately. Revoking officer access removes every position they held.
- Positions show on profiles (as chips, in place of "Officer") and in the member directory.
- Every grant and removal is audited: POSITION_GRANTED, POSITION_REMOVED.

## Admin
Admin is the top level. **Admin-only** once at least one active Admin exists:
- assigning and removing positions,
- granting and revoking officer access,
- changing settings (viewing stays open to officers),
- closing or reopening a semester (also "close the previous semester" during rollover),
- the audit history.

Until the first Admin exists every officer can do these, so nothing stopped working on release day and the first Admin can be made: the Roles screen shows **Make me Admin**. Officers who aren't Admin don't see the Settings and Audit history screens, and the Roles screen hides the position and officer-access buttons (Leadership Officer appointments stay open to every officer).

Protection:
- An Admin can't be removed by anyone else (ADMIN_PROTECTED); only they can step down.
- The last Admin can't step down (LAST_ADMIN): make someone else Admin first. The positions form saves grants before removals, so handing over Admin in one save works.
- An Admin's officer access can't be revoked, so an Admin also can't be deactivated from the roster.

## What each position can do (step two)
Andrew approved the plan's table on November 17, 2026; it is the starting point (V22 `position_permissions`). An Admin changes any switch in Officer Portal > Admin > Settings > **What each position can do**; every change is audited (POSITION_PERMISSION_CHANGED).

| Switch | Lets them | On for |
|---|---|---|
| events_all | create, edit and run events in every category: assign points, check-in link and QR, password, late time, requirement, missed attendance | President, Vice President, Social |
| events_brotherhood / events_service | the same for that category only (and assigning it to a calendar-only event) | Brotherhood / Service |
| requests_all | decide every point request and excused absence | President, Vice President |
| requests_brotherhood / requests_service | decide that category's point requests | Brotherhood / Service |
| points_correct | point adjustments, removing or restoring credit | President, Vice President |
| gd | Gladiator Dash records and activities | President, Vice President, Fundraising |
| posts | bulletin posts, polls, documents | President, Vice President, Social |
| roster | roster, invitations, join requests, Leadership Officers | President, Vice President |
| semesters | semester dates, new semesters, rollover (closing stays Admin-only) | President, Vice President |
| positions | assign positions other than Admin | President |

- Treasurer has no switches: they see member points and exports and change nothing.
- Admin has every permission and can't be switched off.
- Viewing the Officer Portal stays open to every officer; switches cover actions.
- A member with several positions gets every switch any of them has.
- Officers with no position keep every tool except assigning positions (so nobody loses access before an Admin assigns them, and nobody without a position can hand out positions).
- Nothing is enforced until the first Admin exists.
- The server enforces every switch (POSITION_LIMIT: "Your position doesn't include …"); screens hide or disable what a position can't use. GET /api/me returns `permissions`.
- Settings itself, officer access, closing semesters and the audit history stay Admin-only.

## Server
`Positions` (rules above), `MemberAccess.admin(user)` for Admin-only endpoints, GET /api/officer/positions, POST /api/officer/positions/{memberId} `{position, hold}`. GET /api/me now also returns `positions`, `canAdmin` and `adminExists`. Switches: GET /api/officer/positions/permissions, POST /api/officer/positions/{position}/permissions `{permission, on}` (Admin). Tests: PositionsTest, PositionPermissionsTest, e2e/positions.spec.ts.
