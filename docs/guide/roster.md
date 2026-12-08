# The roster: adding members and officers

The roster is the `members` table in PostgreSQL. `MemberAccess` checks the verified Google account against it on
every API request. Only active rostered accounts (and alumni, for People and Me) can use the app. Google's test users
list and the roster are separate lists: while the Google app is in Testing, a person must be on both.

## In the app (Officer Portal → Admin → Roster)

Needs the `roster` switch (President and Vice President by default; see
[officer-portal-and-positions.md](officer-portal-and-positions.md#what-each-position-can-do)).

- **Add a member** by name and Google email. Everyone added this way is a member; officer access comes from giving a
  position (Roles).
- **Import** from a pasted spreadsheet (name and email columns, a header row is skipped), with a preview first. At
  most 500 rows a run, audited, never makes officers, and never silently reactivates anyone.
- **Search** the roster and **deactivate** a member. Attendance is kept. An officer must lose their positions before
  they can be deactivated, and an Admin can't be deactivated.
- **Graduates**: confirm graduated members as alumni ([profiles-and-alumni.md](profiles-and-alumni.md#alumni)).

### Invitations

- **Personal invitation**: bound to one Google email, approved automatically when that verified account accepts,
  single use, lasts **14 days** (decision D3a). It can **invite as an alumnus**.
- **Group invitation link**: for recruitment. Runs until an end date the officer picks (at most 180 days), and can be
  revoked earlier. Its limit counts **approved members only**; rejected requests don't use it up, and a separate cap
  limits how many requests can wait (decision D3). Each request needs officer approval.
- Applicants open `/join/<token>`, sign in if needed, and submit. A signed-in person who isn't on the roster can use
  only the join endpoint.
- Each invitation shows its state (active, expired, revoked, used or full), who joined and who is waiting. **Copy
  link** any time; **Replace link** turns off the old one. Links are signed (`INVITE_LINK_KEY`, or a key the server
  keeps in the database) and only their hashes are stored.
- No email is sent: copy links into messages yourself. An inactive account can't be restored by accepting an
  invitation.

Endpoints: `/api/officer/roster`, `/api/officer/roster/import`, `/api/officer/roster/{id}/deactivate`,
`/api/officer/invitations` (and `/{id}/link`, `/{id}/replace`, `/{id}/revoke`), `/api/officer/join-requests`,
`POST /api/join/{token}`. Tables from V4 and V29.

## The first officer on a new database

Set `INITIAL_OFFICER_EMAIL` to a Google address. On start, if there is no active officer, the server adds that
account as an officer (`InitialOfficer`). They sign in, use **Make me Admin**, and give positions. Once any officer
exists it does nothing.

## From a terminal (local database)

`scripts/add-member.ps1` adds or updates one person in the local Docker database. From the project folder in
PowerShell:

```powershell
# Most people should receive member access.
powershell -ExecutionPolicy Bypass -File scripts/add-member.ps1 -Email "member@example.com" -DisplayName "Example Member"

# Officer access. Grant this only intentionally.
powershell -ExecutionPolicy Bypass -File scripts/add-member.ps1 -Email "officer@example.com" -DisplayName "Example Officer" -Role officer
```

- Use the exact Google account each person will sign in with.
- A duplicate email updates the existing member instead of adding another, and keeps their Google account link.
  Rerunning the member command never downgrades an officer; `-Role officer` promotes an existing member.
- Inactive accounts stay inactive unless you pass `-Reactivate`. `-Preview` prints the SQL without changing anything.
- It uses the Docker Compose `db` service. Docker Desktop must be running, `docker compose up -d db` must have
  succeeded, and the server must have started once so Flyway created the tables. Don't copy schema fragments by hand.

`backend/dev/seed-example.sql` is a synthetic example, not the live roster. Editing it adds nobody to a running
database.
