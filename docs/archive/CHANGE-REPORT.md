# Change report: One Army Points (dashbOArd)

**Covers:** every change on branch `feature/member-officer-completion` that is not yet on GitHub, from 12 to 17 November 2026.
**Compared with:** `origin/main` on GitHub (last pushed 12 November 2026, commit `b1c9ca4`).
**Size:** 25 commits; 225 files changed, about 20,400 lines added and 1,600 removed; 11 database migrations (V13, V15–V24).
**Status:** everything is committed locally and has passed its tests; nothing has been pushed or deployed.

---

## 1. Summary

The app went from a working attendance tracker to a fuller tool for running the organization:

- **For members:** a redesigned app with real web addresses, event pages, a month calendar, every One Army Google Calendar event, point bars for restricted events like Semi, easier group goals, community posts and polls, and notifications.
- **For officers:** a reorganized Officer Portal. Officers can edit any event and give it points and a QR code. They also get a qualifying list for restricted events, Gladiator Dash tracking, settings, an audit history and an automatic Google Calendar sync.
- **For leadership:** nine named positions (Admin, President, Vice President, Treasurer, Brotherhood, Service, Leadership, Social, Fundraising). Each has switches that control what it can do. Positions are now the only way to make someone an officer.

### How the work was done

- **Commit only after checks.** Each piece was committed locally only after its tests passed.
- **Database changes add, never remove.** Every migration adds tables or columns. Before each one was applied to the local database, I made a backup and checked that it restores (`scripts/backup.ps1`, `scripts/restore-check.ps1`).
- **No new services or costs.** It's still one Spring Boot server and one Postgres database, with no paid services. The Google Calendar sync reads a calendar file Google already publishes; it doesn't need Google sign-in permissions or keys.
- **Privacy is enforced on the server.** Every new feature states who can see what, and the server enforces it rather than the screens.

---

## 2. Look, layout and navigation

| Change | How it was done | Commit |
|---|---|---|
| Visual refresh | A navy "scoreboard" look built around the One Army colors. Archivo is the type family, served locally because the security policy doesn't allow outside font services. Colors, spacing and type are shared design tokens, with light and dark themes. | `8965004` |
| Readable front-end code | `App.tsx`, `OfficerPortal.tsx` and `Roster.tsx` were huge single files. They were split into feature folders (`src/features/{auth,events,group,me,officer,progress,…}`) with an `@/` import alias. The code was only moved and reformatted; nothing changed in behavior. | `c664ee1` |
| Real addresses for every screen | A small router built on the browser's History API (`src/lib/router.tsx`). Every screen has its own address (`/events`, `/events/:id`, `/officer/events/:id`, …), and the phone's back button stays inside the app. The chosen semester survives a reload. The server serves the app for those addresses only, and sign-in returns to the requested screen through a strict allow-list (`AppRoutes`). | `57fe384` |
| Shared UI kit | Dialog and Sheet (built on the browser's own dialog element), confirms and toasts, Skeleton, EmptyState, Field, Badge, TabLinks, Segmented and PageHeader. DataTable shows a table on desktop and labeled cards on phones, so no officer screen scrolls sideways. Every browser `confirm` pop-up was replaced with an in-app dialog. | `57fe384`, `23eacc6`, `b83b373` |
| Officer Portal in five sections | Overview, Events, Member points, Requests (point requests and absences) and Admin (roster, roles, semester, settings, audit). Each has a second row of links. On phones this cut the tabs from four rows to two. | `d65c1ad` |

## 3. Member features

| Area | What changed | How |
|---|---|---|
| Check-in | Clear states: not open yet, open, closed, success, already recorded and invalid link. A failed or offline request never shows success. Check-in reports the points actually recorded. A calendar-only event's link explains there is nothing to check in to. | `6d2aa81`, `0b150c1`, `f7ed011` |
| Events | A list or a month calendar (`/events/calendar`) and an event page with time, place, points, status, a Maps link, a calendar file and an excuse request. "Happening now" includes calendar-only events. Long lists start with the next 12 and last 15 events, with a "Show more" button. | `6d2aa81`, `f7ed011` |
| My attendance | One place to request and view points: the Missing points panel moved here from Progress, above a month-by-month timeline and the list of corrections. | `6d2aa81`, `281527f` |
| Progress | A loading skeleton, plus "Next chances", which links each missing requirement to upcoming events in that category. It also shows the Gladiator Dash checklist and a Requirements section for restricted events. | `b83b373`, `0b150c1`, `6ea26a4` |
| Point bars on restricted events (Semi and others) | Each restricted event shows what you're short ("You need 4 more Service and 1 more Leadership by Dec 1") on Progress and on the event page, with a Restricted badge. Credit counts if its event happened by the deadline; officer adjustments count if made by it. | `6ea26a4` (V18) |
| Profiles and directory | Page headers, back links and empty states. **Positions** (for example "President, Treasurer") show on profiles and in the directory. | `b83b373`, `0974118` |
| Notifications | A notification center with read/unread state and per-type preferences. | `05e658b` (V16) |
| Private calendar link | A revocable personal calendar link. All-day events show as all-day. **Add to Google Calendar** subscribes in one tap once the app has a public HTTPS address. | `05e658b`, `f7ed011`, `a0865ba` |
| Community | Bulletin posts with reactions, read tracking and replies (officers can remove replies). Polls and amendment votes with result bars and passed/did-not-pass labels. A shared documents list. | `05e658b`, `9395deb` (V15) |

## 4. Group and Leadership

| Area | What changed | How |
|---|---|---|
| Easy goals | A goal needs only a title. There are three kinds: do it once, reach a number, and weekly habit. Target and deadline are optional. **Log 1** or **Mark done** takes one tap; a sheet handles larger amounts, notes and corrections. Goals can be edited, completed, reopened, archived and restored. | `9395deb` (V17) |
| Group activity | The feed shows who did what on which goal, and each member can cheer once. Only members of the same group can read it or react, and no role unlocks another group's goals. | `9395deb` |
| Leadership Portal | Moved to its own page. Creating a group, assigning members, publishing a challenge and logging an entry each open from a button, so the phone page is about 40% shorter. Standings and review use DataTable. | `b83b373` |
| Weekly challenges | When publishing a challenge, **This week** (today to Sunday), **Next week** (Monday to Sunday) and **Two weeks** fill in the dates. | `2dd69ba` |
| Leadership history | Challenge history and aggregate standings per semester, readable by Leadership Officers. | `05e658b` |
| Leadership Officer as a position | The Leadership position gives Officer Portal access, runs Leadership events, decides Leadership point requests, and has the "groups and challenges" switch in every semester. The Officer overview links to the Leadership Portal. Per-semester appointments still work. | `2dd69ba` (V24) |

## 5. Officer Portal

| Area | What changed | How |
|---|---|---|
| Overview | "Decisions waiting" tiles (point requests, absences, join requests), at-risk members, mandatory events in the next 7 days, the last event's attendance, and a storage meter. | `05e658b`, `9395deb` |
| Create an event | Opens in a sheet; the point change is shown before saving. Has an optional "Limit to members who reach a point bar" section. The category list shows only categories the officer's position allows. | `23eacc6`, `fe290aa`, `5de5f4a` |
| Edit any event | One **Edit event** form for every event: name, start and end or all day (with a last day), place, and **Earns points** with category, points, mandatory and late time. Members who already checked in keep the points they got. An event with check-ins can't go back to calendar-only. | `47aec33` (V20) |
| Calendar-only events | Events imported from Google with no points or check-in. Officers filter them, use **Assign points** (which opens the edit form with points switched on), then **Show link and QR**. | `f7ed011`, `47aec33` |
| Check-in link and QR | Made only when an officer asks for it: one small database write, and the QR picture is drawn when viewed. Nothing is made in advance for future events. | (existing, documented in `47aec33`) |
| Qualifying list | On a restricted event's page: who meets the bar, closest first, with filters and a CSV export. | `6ea26a4` |
| Late check-ins | An optional "late after" time per event. Late arrivals get full credit by default and are labeled Late; officers can correct the label. | `8822eaa`, `0b150c1` (V13) |
| Member points | Gladiator Dash column and filter. A member page with category adjustments (the change is previewed) and their Gladiator Dash record. | `23eacc6`, `0b150c1` |
| Requests | Point requests and absences with waiting counts, request age and empty states. Decisions are limited to the officer's categories. | `23eacc6`, `5de5f4a` |
| Roster | Add members, create invitation links and approve join requests, import a spreadsheet, and deactivate. Gated by the roster switch. | `23eacc6`, `5de5f4a` |
| Roles (Positions and access) | Only **Edit positions** remains. The first position makes someone an officer, and removing the last one makes them a member again (never the last officer). **Make me Admin** appears while nobody is Admin. | `0974118`, `4d811fe` |
| Semester | Dates, a guided rollover to a new semester (it can copy the Gladiator Dash list), close or reopen (Admin only), and per-semester Leadership Officer appointments. A closed semester shows a read-only banner. | `0b150c1`, `0974118` |
| Settings (Admin) | Policy settings with safe defaults, the Gladiator Dash activity list, storage, **What each position can do** (switches per position) and **Google Calendar sync**. | `0b150c1`, `5de5f4a`, `a0865ba` |
| Audit history (Admin) | Filter by semester, member, officer, action and dates, page by page. | `05e658b` |

## 6. Rules and policy (server)

- **Settings registry** (V13): typed settings with safe defaults and validation; every change is audited. Nothing that is the organization's decision is hard-coded.
- **Gladiator Dash**: officer-recorded calls, Sponsorship Blitz and qualifying activities per semester. The required counts are settings (5 calls, 3 activities).
- **Closed semesters**: points, events, requests and Gladiator Dash become read-only until reopened.
- **Point requirements** (V18): replace the old single Semi-eligibility line. Each restricted event has its own bar: minimum Service, Brotherhood and Leadership points, optionally Gladiator Dash, a deadline and a note. An optional switch refuses check-in to members who don't qualify; it is off by default.
- **Calendar-only events** (V19): database checks guarantee they have 0 points, aren't mandatory, and can't be checked in to.

## 7. Google Calendar

1. **One-time import** (`f7ed011`, `431e011`): `CalendarImport` places each event in its semester by date (January–June Spring, July–December Fall) and creates a missing semester. It updates events by their Google ID, so running it again never makes duplicates, and it never touches events officers changed. `scripts/import-calendar.ps1` backs up the database first. **Loaded:** 197 events (138 in Fall 2026, 59 in a newly created Spring 2027).
2. **Automatic sync** (`a0865ba`, V23): an Admin pastes the calendar's iCal address once in Settings. Every 6 hours, and on **Sync now**:
   - new Google events come in as calendar-only events, and changed ones are updated;
   - upcoming events deleted in Google are marked cancelled, and restored if they come back;
   - events officers edited or gave points are never changed.
3. **Calendar file reader** (`CalendarFeed`): expands repeating events into one entry per occurrence, named exactly the way Google names them, so the sync matches the imported events. Checked against the real calendar: 195 of 197 identical. The other 2 are private events, which only the calendar's secret address includes.
4. **Safety:** only `https://calendar.google.com/calendar/ical/…/basic.ics` addresses are accepted, redirects aren't followed, and reads stop at 30 seconds or 5 MB. The address is only ever shown masked.

## 8. Positions and permissions

| Step | What | Commit |
|---|---|---|
| Positions and Admin | V21: 8 positions (Leadership added later). A member can hold several. Admin is the top level: only Admins assign Admin, change officer access and settings, close semesters, and read the audit history. An Admin can't be removed by someone else, and the last Admin can't step down. Before any Admin exists, officers keep their previous powers. | `0974118` |
| What each position can do | V22: switches per position, seeded with Andrew's approved table, which an Admin changes in Settings. The server checks every officer action against them, including categories for events and point requests. Viewing stays open to all officers. Treasurer is view-only. | `5de5f4a` |
| Leadership position | V24: 15 switches in all, including Leadership events and requests and **challenges** (groups and challenges in every semester). The challenges switch is never given automatically. | `2dd69ba` |
| Positions make officers | Removing the last position ends officer access; the Grant/Revoke buttons are gone. | `4d811fe` |

The full table of switches is in `docs/positions.md`.

## 9. Database migrations (new since GitHub)

All are additive, and every one is applied to the local database.

| Migration | Adds |
|---|---|
| V13 settings_gd_late | settings, audit_log, Gladiator Dash tables, events.late_after, attendance.late, semesters.closed_at |
| V15 communication | posts, replies, reactions, read tracking, polls and votes, documents |
| V16 notifications_calendar_feeds | notifications, preferences, private calendar feeds |
| V17 easy_goals | goal kinds (done, count, habit), optional target and due date, completed/archived, goal update kinds, cheers |
| V18 event_requirements | event_requirements (point bars) |
| V19 calendar_only_events | events.kind, all_day, external_uid and the rules that keep calendar-only events point-free |
| V20 event_edits | events.edited_at, edited_by |
| V21 positions | positions (reference list), member_positions |
| V22 position_permissions | per-position switches with the approved defaults |
| V23 calendar_sync | the saved calendar address and sync status (one row) |
| V24 leadership_position | the Leadership position and its switches |

(There is no V14. That number was deliberately skipped and must not be reused.)

## 10. API (added or changed)

- **Members:** `/api/me` (now with positions and permissions), `/api/me/progress`, `/api/me/requirements`, `/api/me/calendar-feed` (+ rotate and revoke), `/api/me/notifications` (+ read and preferences), `/api/group/…` (goals: create, log, complete, archive, cheer), `/api/community/…` (posts, replies, reactions, polls and votes, documents), `/api/leadership/{semester}/…` (audit, results, history).
- **Officers:** `/api/officer/events/{id}/edit`, `/make-points`, `/requirement` (+ remove), `/qualifying`, `/late`, `/share`, `/password`; `/api/officer/attendance/{id}/late` and `/status`; `/api/officer/adjustments`; `/api/officer/gd/…`; `/api/officer/members/{id}/standing` and `/gd`; `/api/officer/settings` (+ `/{key}`); `/api/officer/storage`; `/api/officer/semesters/rollover` and `/{id}/closed`; `/api/officer/dashboard`, `/roles`, `/audit`.
- **Positions:** `/api/officer/positions`, `/positions/{memberId}`, `/positions/permissions` and `/positions/{position}/permissions`.
- **Calendar sync:** `/api/officer/calendar-sync` (+ `/run` and `/remove`).

Every officer endpoint checks officer access first, then the position switch it needs, on the server. Admin-only endpoints use `MemberAccess.admin`.

## 11. Security and privacy

- **Visibility, enforced by the server:**
  - email only to its owner;
  - phone numbers only if the member opts in;
  - proof photos only to the requester and officers;
  - goal photos and goals only within the group;
  - members see only their own attendance.
- **Officer actions are checked against position switches on the server.** The screens only hide what won't work; they aren't the safeguard.
- **Calendar sync can't be pointed elsewhere:** Google addresses only, no redirects, time and size limits, and the address is masked when shown.
- **Strict content security policy is unchanged.** There are no outside scripts or fonts.
- **No secrets in the repo.** `.env` is ignored. A scan of the tracked files found no keys or personal addresses. One test used a fragment of the real calendar ID; it was replaced with a made-up one before this report, but the fragment remains in an earlier commit (`a0865ba`). The repository is private and the calendar is public, so the exposure is minor.

## 12. Tests and verification

| Suite | When pushed to GitHub (12 Nov) | Now |
|---|---|---|
| Backend (Java, real embedded PostgreSQL) | 73 | 129 passing + 2 real-calendar checks that run only where the calendar files exist. The 2 photo-heavy suites are excluded by default (see below). |
| API client unit tests | 4 | 4 |
| Browser (Playwright, desktop and phone, including axe WCAG 2.1 AA in light and dark) | 82 | 218 passing + 4 tour-only (they run only in screenshot-tour mode) |

Notes:
- **Photo suites:** the full challenge and photo suites (`LeadershipChallengeTest`, `PhotoProcessorTest`) take about 20 minutes, and Andrew asked to skip them unless photo code changes. They last passed when photo code last changed. Challenge access changed in `2dd69ba`; that is covered by the new tests, but the long suite wasn't rerun.
- **Accessibility timeouts:** the two accessibility sweeps sometimes time out when both suites run at once on one machine. They pass when run alone, as they did for the final commit.

## 13. Scripts and operations

- `scripts/restart.ps1`: starts the database if it's stopped, stops the old app, builds the screens, packages with the portable Java and Maven, and starts the app.
- `scripts/import-calendar.ps1`: backs up the database, then imports a calendar file with the packaged app on a spare port.
- `scripts/backup.ps1` and `scripts/restore-check.ps1`: used before every migration.
- `docs/hosting-plan.md` and `scripts/heroku-cost-check.ps1`: Heroku within the GitHub Student credit ($12 of $13 a month), with a cost check that refuses anything over budget. **Not set up yet.**

## 14. Documentation added or updated

`docs/events.md`, `points-rules.md`, `positions.md`, `group.md`, `community.md`, `notifications.md`, `officer-tools.md`, `leadership-history.md`, `design-system.md`, `frontend-guide.md`, `next-plan.md`, `completion-progress.md`, `hosting-plan.md`, `fable-brief.md`, `IMPLEMENTATION.md` (a dated entry for each change), and this report.

## 15. Commit log

| Date | Commit | Change |
|---|---|---|
| 12 Nov | `9f61942` | Hosting plan: Heroku on the student credit, with cost guardrails |
| 15 Nov | `8965004` | Visual refresh: navy scoreboard, Archivo, design tokens, tour spec |
| 15 Nov | `c664ee1` | Split dense frontend files into feature folders (no behavior change) |
| 15 Nov | `57fe384` | Real URLs for every screen; shared UI kit foundation |
| 15 Nov | `6d2aa81` | Check-in, Events, event page, month calendar and attendance timeline |
| 15 Nov | `23eacc6` | Officer Portal on the UI kit |
| 15 Nov | `b83b373` | Member screens and Leadership Portal on the UI kit |
| 15 Nov | `8822eaa` | Server: settings, Gladiator Dash, eligibility, late check-ins, closed semesters |
| 15 Nov | `0b150c1` | Screens for the above |
| 15 Nov | `05e658b` | Officer tools, community, notifications, calendar feeds, audit, leadership history |
| 15 Nov | `d65c1ad` | Officer Portal in five sections; readable code; next plan |
| 15 Nov | `281527f` | My attendance is the one place to request and view points |
| 17 Nov | `9395deb` | Group tab rebuilt for easy goals |
| 17 Nov | `6ea26a4` | Point requirements on restricted events |
| 17 Nov | `fe290aa` | Requirement while creating an event; one-command restart |
| 17 Nov | `43ca1c1`, `ad90b0e` | Restart script path fix in the guide |
| 17 Nov | `f7ed011` | Calendar-only events and the One Army calendar import |
| 17 Nov | `431e011` | Run the calendar import on a spare port |
| 17 Nov | `47aec33` | Edit events in full and assign points |
| 17 Nov | `0974118` | Leadership positions and the Admin role |
| 17 Nov | `5de5f4a` | Per-position switches |
| 17 Nov | `a0865ba` | Automatic Google Calendar sync; Add to Google Calendar |
| 17 Nov | `2dd69ba` | Leadership Officer as a position; weekly challenges |
| 17 Nov | `4d811fe` | Positions are how officers are made |

## 16. What pushing would and would not do

- **Pushing branch `feature/member-officer-completion`** to the private repository `MikeDoesDev/dashbOArd` uploads these 25 commits (plus the commit holding this report and the project plan) as a new branch. `main` on GitHub stays unchanged until a pull request is merged.
- **It deploys nothing.** There is no hosting connected yet, so no one can use the app because of a push.
- **Local `main` is 9 commits ahead of GitHub's `main`.** All 9 are also on the feature branch, so pushing the branch covers them.
