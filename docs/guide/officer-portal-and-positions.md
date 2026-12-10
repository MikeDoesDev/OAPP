# Officer Portal and positions

What officers can do, how positions and switches decide who can do it, and how to run the app year to year.
Services: `Positions`, `MemberAccess`, `OfficerService`, `OfficerDashboard`, `OfficerRoles`, `OfficerExports`, `AuditService`.
Screens: `frontend/src/features/officer/`.

## The Officer Portal

Officers open it from **More** on phones (it's first, with "N decisions waiting") or the desktop sidebar
(`/officer/<screen>`). Every officer can view it; switches decide what they can change. The "N decisions waiting"
count (the badge on More, and the Requests tab) comes from one small request, `GET /api/officer/waiting`, which counts
only what this officer may decide, by the same rules as each queue; the queues themselves load on the Requests
screen. Sections:

| Section | What's there |
|---|---|
| **Overview** | At-risk members (behind pace or at risk), waiting requests, mandatory events in the next 7 days, the last event's attendance, the storage meter, and a Leadership Portal shortcut for those with challenge powers. Join requests are organization-wide; the rest is for the selected semester |
| **Events** | Create event, Edit events (bulk), filters (all, upcoming and open, past and closed, calendar only), and each event's live attendance (`/officer/events/:id`). See [events-and-check-in.md](events-and-check-in.md) |
| **Member points** | Totals per category, pace flags, unexcused absences, a Gladiator Dash column and filters; one member's history and corrections (`/officer/members/:id`); **Download CSV** |
| **Requests** | Tabs **All · Service · Brotherhood · Leadership · Gladiator Dash · Absences**, plus **Reimbursements** for finance reviewers and **Reported posts** for the `posts` switch. An officer sees only what their position decides |
| **Admin** | **Roster** (members, invitations, join requests, graduates; [roster.md](roster.md)), **Roles** (positions and access, responsibilities), **Semester** (dates, start a semester, close or reopen, Leadership Officer appointments), **Settings**, **Audit history** |

Ordinary members never receive officer data: every officer endpoint checks the account's active roster role and the
needed switch on the server.

**Reported posts** (T38, D25, `ReportedPosts.tsx`, `PostReports`) lists **only group posts with open reports**,
newest report first: the post's text, author, group and semester, then each report (who reported it and the reason, or
"No reason given"). **Remove** asks first, then the post stays in its group's feed as "Removed by an officer", with its
reactions hidden; **Dismiss** closes the reports and leaves the post. Either closes every open report on it, and each
report, removal and dismissal is in Audit history. Reports about your own post show a note instead of the buttons;
another officer reviews them. Officers see nothing else from any group, and the `posts` switch opens no group feed. The
count is part of "N decisions waiting" (`reportedPosts`). Endpoints: `GET /api/officer/post-reports`,
`POST /api/officer/post-reports/{postId}/remove` and `.../dismiss`.

## Downloads (CSV)

Three screens have a **Download CSV** button for records kept outside the app. The file opens cleanly in Excel and
Google Sheets (UTF-8 with a byte-order mark, so accents survive; text that would run as a formula starts with `'`).
The server checks the same permissions as the screen, and every download is written to Audit history
(`DATA_EXPORTED`, with what and how many rows). Times and dates are Central.

| Where | Who | File | Columns |
|---|---|---|---|
| Events → an event → Attendance | any officer | `one-army-attendance-<event>-<event date>.csv` | Member, Email, Status (Attended, Late, Revoked, Excused, Missed), Checked in (Central), Points, How recorded |
| Member points | any officer | `one-army-member-points-<semester>-<today>.csv` | Member, Email, Active, then per category earned, required and pace, Unexcused absences, Gladiator Dash |
| Requests → Reimbursements | finance switch | `one-army-reimbursements-<today>.csv` | Member, Purpose, Amount (USD), Spent on, Status, Submitted on, Decided on, Decided by, Paid on, Paid by |

- **Attendance** lists everyone with a check-in record, and, once a mandatory event has ended, every active member
  without one (Excused when an absence was approved, otherwise Missed), the same rule as the member's own Events list.
- **Member points** is the whole semester, every member on the screen, whatever filter is showing.
- **Reimbursements** is every request ever submitted except withdrawn ones, oldest first. Payout handles and receipts
  are never in it. `?from=YYYY-MM-DD&to=YYYY-MM-DD` limits it to requests submitted in that range.
- Emails appear only where the screen already shows them to officers (attendance and member points, as described
  on `/privacy`); the reimbursement queue shows no emails, so neither does its file.

Server: `GET /api/officer/events/{id}/attendance.csv`, `GET /api/officer/semesters/{id}/member-points.csv`,
`GET /api/officer/reimbursements.csv`. All three answer `Cache-Control: no-store` and `Content-Disposition:
attachment`. The shared writer is `platform/Csv`.

## Corrections

- **Add missed attendance** from an event: records when the officer added it (not a made-up scan time), awards the
  event's points once, and needs an active member and a reason. Removed attendance must be restored, not added again.
- **Remove or restore credit** on an attendance row. The original row, time and points stay stored; removed rows
  count zero. Members can't check in again to undo a removal.
- **Adjust points** (Member points → a member → View / adjust): a signed change in one category, not tied to an
  event (for example −1 or +2). The form shows the before and after totals and asks for confirmation.
- **Mark late / on time** on one record, with a reason. Only the label changes.

Every correction needs a reason and records who, which member, semester, action, amount and time (`point_audit`).
The same request can't be applied twice. Corrections that would make a total negative are refused. Members see their
own corrections and reasons in their ledger. Corrections need the `points_correct` switch.

## Positions

Officer Portal → Admin → **Roles** (Positions and access). The positions (V21, V24): **Admin, President, Vice
President, Treasurer, Brotherhood, Service, Leadership, Social, Fundraising**. A member can hold several. Positions
last until an Admin changes them; they don't reset each semester.

- Positions make officers: giving any position grants officer access (audited OFFICER_GRANTED), and removing the last
  one ends it (OFFICER_REVOKED), except for the last officer. Every grant and removal is audited (POSITION_GRANTED,
  POSITION_REMOVED).
- Officers from before positions keep access until an Admin edits them; their Edit positions sheet offers **Remove
  officer access** (Admin only, never the last officer).

### Admin

Admin is the top level. Once at least one active Admin exists, only an Admin can: assign and remove positions (the
President can assign any but Admin, through the `positions` switch), grant and revoke officer access, change
settings, close or reopen a semester, and read the audit history.

Until the first Admin exists every officer can do these, and the Roles screen shows **Make me Admin**.
- An Admin can't be removed by anyone else (ADMIN_PROTECTED); only they can step down.
- The last Admin can't step down (LAST_ADMIN): make someone else Admin first. Saving grants before removals means
  handing over Admin in one save works.
- An Admin's officer access can't be revoked, so an Admin can't be deactivated from the roster.

### What each position can do

An Admin changes any switch in Officer Portal → Admin → Settings → **What each position can do**; every change is
audited (POSITION_PERMISSION_CHANGED). The defaults below are what the migrations set (V22, V24, V38, V40, V41).

| Switch | Lets them | On by default for |
|---|---|---|
| `events_all` | create, edit and run every event: points, check-in link and QR, password, late time, requirement, missed attendance; also meetings with no type | President, Vice President |
| `events_brotherhood` / `events_service` / `events_leadership` | the same for that category only | Brotherhood / Service / Leadership |
| `requests_all` | decide every point request and excused absence | President, Vice President |
| `requests_brotherhood` / `requests_service` / `requests_leadership` | decide that category's point requests and absences | Brotherhood / Service / Leadership |
| `points_correct` | point adjustments, removing or restoring credit | President, Vice President |
| `gd` | run Gladiator Dash and Blitz events, record Gladiator Dash, review GD requests, decide absences for GD events | President, Vice President |
| `posts` | bulletin posts, polls, documents; review reported group posts | President, Vice President, Social |
| `challenges` | Leadership Officer powers in every semester: groups, challenges, entry review, leadership history | Leadership, President, Vice President |
| `roster` | roster, invitations, join requests, Leadership Officer appointments | President, Vice President |
| `semesters` | semester dates, new semesters (closing stays Admin-only) | President, Vice President |
| `positions` | assign positions other than Admin | President |
| `finance` | review reimbursements and mark them paid; sees members' Venmo, Zelle and receipts ([finance.md](finance.md)) | Treasurer, President |

- Social lost `events_all` and Fundraising lost `gd` in V38; an Admin can turn either back on. Fundraising has no
  switches by default.
- Admin has every switch and can't be switched off. A member with several positions gets every switch any of them
  has.
- Officers with no position keep every switch except `positions`, `challenges` and `finance`, so nobody lost access
  when positions arrived. `challenges` and `finance` are never implicit.
- Nothing is enforced until the first Admin exists (except that `challenges` and `finance` still need a position).
- The server refuses an action a position doesn't include (`POSITION_LIMIT`: "Your position doesn't include …");
  screens hide or disable what a position can't use. `GET /api/me` returns `permissions`, `positions`, `canAdmin`
  and `adminExists`.

Endpoints: `GET /api/officer/positions`, `POST /api/officer/positions/{memberId}` `{position, hold}`,
`GET /api/officer/positions/permissions`, `POST /api/officer/positions/{position}/permissions` `{permission, on}`,
`GET /api/officer/roles`, `POST /api/officer/roles/{id}`.

Responsibilities (Head CCA, CCA, GD) are given on the same Roles screen; see
[group-and-leadership.md](group-and-leadership.md#responsibilities-cca-head-cca-and-gd).

## Audit history

Officer Portal → Admin → Audit history (Admin only) combines the general audit log, point audit, leadership audit,
request decisions and roster records, without rewriting old data. Filter by member, acting officer, action type and
dates (Central Time, inclusive). 25 records a page on screen; the server allows up to 100
(`GET /api/officer/audit`).

## Running it year to year

### Every semester

Setting it up (Officer Portal → Semester):
1. Start the semester with its first and last day (pace needs the dates).
2. Check Admin → Settings, especially late check-in credit and point requirements.
3. Check the Google Calendar sync uses the calendar's *secret* address.
4. Give points to the events that earn them (Events → Calendar only → Assign points, or Edit events in bulk).
5. Make group invitation links for recruitment, with an end date (Roster → Invitations).
6. Make sure each group has its members (My Group → Leadership Portal).

Closing it (after the last event):
1. Decide waiting point requests, GD requests and excused absences. After closing they can't change.
2. Download member points if you keep records outside the app (Member points → Download CSV).
3. Close the semester (Admin only). An Admin can reopen it to correct a mistake.

### Every May (elections)

1. **Hand over positions** (Admin → Roles): give the new officers their positions first, then remove the outgoing
   officers'. Hand over Admin last.
2. **Responsibilities end on May 31.** Give them again to the new people (Roles → Responsibilities).
3. **Graduates** (Roster → Graduates): confirm everyone whose graduation month has passed. Officers with positions
   are refused until step 1 is done.
4. **Accounts**: add the new Admin to the One Army Google account and the services (GitHub, Render, Supabase, Google
   Cloud), and remove people who are leaving (decision D8). Write down who holds each account in a private officer
   document, never in this repository.
5. Back up the database and check the backup ([backup-restore.md](backup-restore.md)).

### When something goes wrong

| Problem | What to check |
|---|---|
| No Admin left | While nobody is Admin, every officer gets the Admin tools; one of them uses **Make me Admin** (Roles) |
| No officers left at all | Set `INITIAL_OFFICER_EMAIL` on Render to a trusted member's Google email and redeploy. It only acts when there is no active officer |
| "Check-in isn't open" | The event's check-in window (Edit event) |
| The first scan at an event takes a minute | The free Render plan sleeps when unused. The uptime monitor keeps it awake; otherwise open the site a few minutes before check-in ([deploy-render.md](deploy-render.md)) |
| "This check-in link is unavailable" | Someone replaced the event's link. Use Show link and QR again; old printed QR codes stop working on purpose |
| "This code has expired" when a member checks in | The event's QR code is on a screen and the member used an old code or a screenshot. They scan the screen again. If sign-in is slow at your venue, raise Settings → Attendance → Rotating QR codes keep working for |
| An invitation link "was replaced" or "reached its member limit" | Roster → Invitations: copy the current link, or make a new one with a higher limit |
| A leaked invitation link | Replace link (or Revoke) on that invitation. If the signing key leaked, set a new `INVITE_LINK_KEY`; every link must then be replaced |
| A member says their points are wrong | Their Progress category card opens the ledger, every record behind the total. Officers correct points from Member points |
| An alumnus wants their details removed | They can clear their work details and contact email on Me. To remove an account completely, an Admin deactivates it; attendance history stays |
| "Database" errors after a long break | Supabase paused the project. Restore it in the Supabase dashboard ([deploy-render.md](deploy-render.md)) |

## Tests

`PositionsTest`, `PositionPermissionsTest`, `OfficerToolsTest`, `AttendanceDatabaseTest` and `AbsenceRoutingTest`
on the server; `positions`, `officer`, `officer-tools`, `officer-event-tools`, `bulk-edit` and `requests-by-area` in
the browser.
