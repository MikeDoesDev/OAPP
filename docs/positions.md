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

## Not yet (step two, needs Andrew's decisions)
Every position currently has full officer access. The plan's scoped permissions (Treasurer view-only, Brotherhood and Service limited to their category, Social for events and posts, Fundraising for Gladiator Dash, President assigning positions) come as switches an Admin sets per position, once Andrew confirms the table in docs/next-plan.md. Restricting event points to Admin would fit there too.

## Server
`Positions` (rules above), `MemberAccess.admin(user)` for Admin-only endpoints, GET /api/officer/positions, POST /api/officer/positions/{memberId} `{position, hold}`. GET /api/me now also returns `positions`, `canAdmin` and `adminExists`. Tests: PositionsTest, e2e/positions.spec.ts.
