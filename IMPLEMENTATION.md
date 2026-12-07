# Java implementation ledger

User explicitly chose Java/Spring Boot after stack comparison. This supersedes the short-lived TypeScript backend draft. React/TypeScript remains the frontend plan.

Scope of this delivery: backend foundation for roster-based Google sign-in, officer events, QR generation, server-validated attendance, PostgreSQL uniqueness and category progress. The complete application is not yet delivered.

Java, javac, Maven, Docker and a local Maven Spring cache were not found. Network package resolution also failed. Tests must be written now but cannot be executed in this environment; no red/green or compilation claim is made. This is an environment blocker to verification, not passing evidence.

Use JDBC rather than JPA for the initial attendance slice: explicit PostgreSQL INSERT ON CONFLICT provides a small, inspectable duplicate-safe write. All credit is persisted; there is no in-memory production store.

Use a clean feature/attendance-core branch in a new repository. Existing projects and the live spreadsheet remain unchanged.

Source review: corrected Spring Boot 4 OAuth starter naming against the official migration guide. Independent review identified a self-invoked transaction boundary on officer identity resolution; added @Transactional to the public officer entry point so roster row locking is retained. This correction is not runtime verified. No additional concrete critical/important findings were reported. Remaining verification: compilation, PostgreSQL concurrency, OAuth/CSRF integration and complete application behavior.

Static checks: POM XML parsed successfully and staged whitespace check passed. These do not establish a successful build. Work remains uncommitted because runtime verification is blocked.

## Resumed implementation — November 10, 2026

Portable JDK 21 and Maven were downloaded into a sibling tools directory; no global Java installation or system settings were changed. Environment-specific Maven proxy configuration stays outside the repository. Frontend dependencies now install successfully.

Added React/TypeScript frontend, shadcn-style Radix Button, Tailwind, member progress/history, officer event creation/QR/closure and event check-in. Source-only fixture APIs live in browser tests, never in the application. Added integrated static resources, same-origin sign-in routing and safe QR return destinations.

Java compilation and the initial 6 unit tests passed. PostgreSQL 14 test binaries failed with Windows DLL relocation; tests now use PostgreSQL 17.11.0. Its default sandbox-temp data directory failed WAL renames; a unique backend/target data directory resolved this. The 9-test suite then passed, including concurrent attendance; two additional roster/permission tests were subsequently added for final verification.

Frontend API client tests were observed failing before implementation, then all 3 passed. Production frontend build passed. All 8 Playwright desktop/mobile fixture tests passed. Final verification outputs are summarized in the delivery.

Logo materialization is still blocked by the transfer helper's unsupported os.setxattr on Windows. Its source identity remains libfile_3d4ef6ab228c81919cd78047bb2dfcdd; no substitute organization logo or claimed extracted palette was introduced.

No live Google OAuth credentials are configured. Google Sheets synchronization, GD tasks, corrections and deployment remain pending. No changes to the live spreadsheet.

Final verified results: 11 backend tests passed (including 5 real PostgreSQL tests); 3 frontend API tests passed; 8 desktop/mobile browser fixture tests passed; TypeScript and Vite production build passed. Live Google OAuth and the complete browser-to-real-backend flow remain unverified.

## Approved Officer Portal release — November 10, 2026

Implemented the user-approved plan without a visual redesign: optional protected event check-in, password replacement and guessing limits; officer-only portal near profile; five-second visible-page polling; event history and attendance detail; member category totals; missed attendance, revoke/restore, and category adjustments with audit history and idempotency keys. Member progress/history polls its own records. Ordinary members cannot access officer endpoints.

Schema V2 was applied through Flyway after backing up the local data. Migration verified preservation of 1 member, 1 event and 1 attendance record, with zero revoked records. No synthetic check-ins or corrections were inserted into the live local database. Tests use a separate temporary PostgreSQL instance.

Verification: 19 backend tests passed; 3 API-client tests passed; 18 desktop/mobile browser fixture tests passed; TypeScript/Vite build and executable Spring Boot packaging passed. A packaged-server startup check uses a temporary local port and does not replace the user's existing running instance. The user should restart their normal Spring Boot process to load the new release.

Source review: password hashes are excluded from previews/reports; correction writes serialize on the affected member and use advisory request locks; revoked attendance cannot be recreated through member check-in; original credit timestamps/snapshots are retained. Actual Google OAuth login remains a manual check.
## November 10 follow-up

Implemented reusable officer event links/QR retrieval (original links retained), light/dark preference, accepted-check-in confetti with reduced-motion support, dated semester creation with academic-year label, event search, officer CSV exports, and a personal semester attendance recap.

V3 is additive and has been tested against an isolated PostgreSQL database. It has NOT been applied to the live database during this work. Restarting the backend applies it automatically. Back up the live database first.

Verification: frontend production build and 3 API-client tests passed; 21 backend tests passed. Existing 18 desktop/mobile browser checks passed. Theme persistence checks passed on both layouts. Browser tests use mocked APIs.

Remaining scope: configurable semester requirements, semester-specific enrollment, archive/current-semester controls, recurring event templates, correction requests, GD completion, calendars, broader milestones, and transition checklist. Hosting, access changes and security setup are deferred for joint work. The share token is a stored random bearer link, only retrieved through an officer-authorized endpoint; it is not encrypted at rest. Password and check-in window checks still apply.

## Roster release — November 11, 2026
Added RosterService/RosterController, V4 migration, Officer Portal roster tab, manual member creation, personal/group invitations, expiry and usage limits, explicit request approval/rejection, invitation revocation and non-officer deactivation. All new accounts receive member role; inactive accounts cannot self-reactivate through an invitation. Invitation bearer values are shown once and stored as hashes. Join paths survive Google sign-in; authenticated nonmembers can submit requests without passing roster authorization. No live migration/deployment performed. See docs/roster-and-launch.md for operational limits and joint launch steps.

## Leadership challenges release — November 11, 2026
Baseline committed (17bbaa6) before this work. Added V6, ChallengeService/ChallengeController, LeadershipOfficers and Challenges.tsx; Leadership.tsx rewritten in readable form with unchanged goal/photo behavior. Challenge formats, dated entry logs, removal history, Leadership Officer review, appointment list/revoke with audit, and active/upcoming/past grouping. See docs/leadership.md.

Fixes: three frontend files contained Windows-1252 bytes inside UTF-8 source, rendering separators as replacement characters; re-encoded to UTF-8. useLiveQuery no longer clears its data on manual refresh (it caused list children to remount and drop confirmation messages); data still clears when the query path changes.

Verification: 36 backend tests passed (10 new, including a V5-to-V6 migration check); 3 API-client tests; 34 desktop/mobile browser fixture tests (6 new); TypeScript and production build passed. V6 has not been applied to the live database: back it up, then restart the backend. Live Google sign-in and real-backend browser flow remain unverified.

## Challenge entry photos — November 11, 2026
V7 adds challenge_log_photos (one photo per entry, PNG bytes in PostgreSQL; include in backups). Goal and entry uploads now share PhotoProcessor. Access is group-only via challenge participation; Leadership Officer status does not unlock photos. Oversized multipart requests now return a 413 with a readable message instead of a server error. Frontend: api.postForm helper (CSRF, server error text), photo field on the log form, thumbnails and add/delete in the group feed. Fixed a mobile layout overflow where file inputs widened form grids.

Verification: 39 backend tests (3 new, including metadata stripping with a synthetic EXIF segment and cross-group denial); 4 API-client tests; 38 desktop/mobile browser fixture tests (2 new). Build passed. V6 and V7 not applied to the live database.

## One Army branding — November 11, 2026
Replaced the OP placeholder with the official OA mark and the logo navy (#030048, sampled from both supplied logos). Added favicons, an iOS home-screen icon, the "One Army Points" name, and a dark-theme tint with a dedicated primary hover (dark mode previously had no readable primary hover). Contrast: 9.4:1 or better for every primary pairing. Originals saved in docs/brand/. 40 desktop/mobile browser checks passed, including screenshot review of sign-in, light and dark.

## Real phone photos — November 11, 2026
Found while planning launch: re-encoding to PNG made a 12 MP phone photo about 28 MB, over the 10 MB storage cap, so nearly all real photos were rejected (tests only used tiny images). PhotoProcessor now subsamples large decodes, scales to 1600 px, applies EXIF orientation (otherwise portrait photos would be stored sideways once metadata is dropped), and writes metadata-free JPEG. Limits raised to 20 MB / 60 MP to accept 24 MP and 48 MP phones; Spring multipart limits match. Measured: 12 MP input -> 222 KB in ~0.7 s; 24 MP -> 209 KB in ~0.9 s.

Verification: 46 backend tests (new PhotoProcessorTest with 12 MP and 24 MP images, real EXIF orientation segments 1/3/6/8, transparency, header-only oversize rejection); 4 API-client; 38 browser fixtures; build passed.

## Installable app and bottom tab bar — November 11, 2026
Inspired by another organization's installed web app. Added manifest.json, icons, iPhone home-screen tags and an install suggestion (Install button on Chrome/Android, Share > Add to Home Screen steps on iPhone); phones now use a fixed bottom tab bar instead of the wrapped top navigation. SecurityConfig permits only the manifest and the three icon files. Verified on the running server: manifest and icons 200 without sign-in, /api still 401. Tests: 46 backend; 4 API-client; 46 browser fixtures pass (2 skipped by design per device), including tab-bar position and padding, iPhone steps with persistent dismissal, hidden when installed, and the Chrome install flow. Actual home-screen install needs HTTPS hosting and has not been tried on a phone.

## Pace, at-risk warnings and Me tab — November 11, 2026
First items from the comparison with another organization's app, added without changing check-in or leadership features. PacePolicy computes per-category pace from semester dates; progress, the officer member list (with filters and flags) and the Me tab use it. Officers can now set dates on an existing semester (Fall 2026 locally has none yet, so pace stays hidden until set). Me tab adds own profile, semester summary, install status, Light/Dark/System appearance and sign out. Fixed along the way: dark-mode success badges were pale text on a light background (an !important light style overrode the dark one); the progress page crashed if a category was missing from the response; the Me profile no longer crashes on incomplete data. See docs/pace-and-me.md.

Verification: 56 backend tests (PacePolicyTest 9 cases plus database tests for progress, officer list and missing dates); 4 API-client; 54 browser fixture tests on desktop and phone (2 skipped by design). Running server rebuilt and restarted; new endpoints return 401/403 when signed out. Not yet tried signed in with real Google accounts.

## Member Events page — November 11, 2026
V8 adds events.mandatory and events.location. MemberEvents computes each member's status per event; officers set mandatory/location at creation or afterwards. Phone tab bar swaps Attendance for Events; attendance history remains, reached from Events. Fixed a recurring issue where icons inside sentences broke onto their own line (Tailwind base svg display:block). Local database backed up (before-v8 dump) and upgraded to V8; 2 events and 2 attendance records preserved. Verification: 57 backend tests (new status/summary/secrets test); 4 API-client; 58 browser fixture tests on desktop and phone (2 skipped by design); new endpoints 401/403 when signed out. See docs/events.md.

## Excused absences and attendance streaks — November 11, 2026
V9 adds absence_requests. Members request excuses for mandatory events and see a streak / rate / unexcused card with a last-10 history bar; officers approve or deny (reason required) from a new Absences tab. Fixed: on phones the officer section tabs did not wrap, so the fourth tab (Absences) was pushed off-screen; they now lay out two per row. Local database backed up (before-v9 dump) and upgraded to V9 with all counts unchanged. Verification: 62 backend tests (AttendanceStatsTest plus a database test covering every absence rule and the streak); 4 API-client; 62 browser fixture tests on desktop and phone (2 skipped by design); new endpoints 401/403 when signed out. See docs/events.md.

## Point requests with proof - November 11, 2026
V10 adds point_requests and point_request_photos. Members request credit for a missed check-in (last 14 days) or other activity, optionally naming an officer and attaching a proof photo visible only to officers and themselves. Officers approve through the existing audited correction paths (request id as idempotency key, so no double credit) or deny with a reason; points for other activity can be lowered on approval. Fixed: the two-option switch on the request form was squeezed into a three-column layout on phones. Local database backed up (before-v10 dump) and upgraded to V10 with all counts unchanged. Verification: 63 backend tests (new end-to-end request test covering every rule, photo privacy and idempotent approval); 4 API-client; 66 browser fixture tests on desktop and phone (2 skipped by design); endpoints 401/403 when signed out. See docs/point-requests.md.

## Profiles and member directory - November 11, 2026
V11 adds member_profiles, member_socials and member_photos. Profiles (major, CC class, graduation, birthday, opt-in phone, socials, photo) are edited from the Me tab and visible to all signed-in members through the Members directory; email only to the owner, phone only when opted in, socials stored as handles with fixed per-platform links. PhotoProcessor gained a square avatar mode. Hosting plan saved in docs/hosting-plan.md. Local database backed up (before-v11 dump) and upgraded to V11 with all counts unchanged. Verification: 65 backend tests (profile privacy/validation and square photos); 4 API-client; 70 browser fixture tests on desktop and phone (2 skipped by design); endpoints 401/403 when signed out. See docs/profiles.md.

## Launch-readiness pass - November 12, 2026
Full pre-production review without deploying. Fixed a critical check-in connection-pool starvation under event-start load, cancelled events turning into misses, missing security headers, missing rate limits, unhandled error shapes, app-wide crash on a render error, excess polling, keyboard access to scrollable tables and heading order; upgraded Vitest (npm audit 0); added launch indexes and events.closed_at (V12), roster import, unexcused column, and verified backup/restore scripts. Local database backed up and upgraded to V12 with counts unchanged; headers, CSP and rate limiting verified on the running server. Tests: 73 backend (incl. performance/burst), 4 API, 82 browser incl. axe WCAG 2.1 AA scans. Report: docs/launch-readiness.md.

## Visual refresh - November 12, 2026
Frontend-only redesign around the One Army navy; no API or database changes. New design tokens in styles.css (one set of colors for light and dark), self-hosted Archivo variable font (condensed widths for headings and numbers; served from the app, so the CSP is unchanged). Progress page opens on a navy "scoreboard": one pip per required point, a brass tick for today's expected pace, brass pips once a requirement is met; on phones each category is a compact row. Gladiator Dash placeholder shrunk to one row. Header: semester picker as a pill (in the phone header row), dark mode as an icon button. Officer Portal: section tabs first, with pending-count badges; semester dates, Leadership Officers and Create semester moved to a new Semester tab (missing dates still show above the tabs). Leadership Portal: groups and publishing split into blocks, challenge templates as chips. Restyled sign-in, events, tables, directory, file inputs and the phone tab bar. `e2e/tour.spec.ts` screenshots every screen for design review (TOUR=1 only). Tests: 82 browser incl. axe WCAG 2.1 AA in light and dark, 4 API; build clean.
# Officer tools, communication and leadership completion — November 15, 2026

Added officer role management with serialized last-active-officer protection, an integrated audit browser, and a weekly officer dashboard. Added roster-private bulletin posts/reactions/replies/moderation, timed single-vote polls with anonymous/named and hidden results, and a searchable document-link library. Header notifications, personal preferences and secret revocable calendar URLs are available; More is reached from Me without adding phone tabs. Leadership now includes audited publication/removal, ended challenge standings and optional group category totals (default off).

Additive migrations V15/V16 were applied locally after backup and a successful restore check; existing member/event/attendance/adjustment counts were preserved. No V14 migration was needed for officer tools. Backend: 112 tests passed. Frontend production build and 4 API tests passed; npm audit reported zero vulnerabilities. Browser verification and limitations are recorded in docs/completion-progress.md. Accessibility review fixed dialog focus restoration and dashboard link styling; storage errors no longer crash the dashboard. Nothing pushed or deployed publicly.

# App overhaul — November 15–16, 2026

Screen-by-screen redesign and foundations, on top of the committed visual refresh. No push, no deployment.

Foundations: the three dense front-end files were split into feature folders with no behavior change; every screen has a real address through a small History-API router, the server returns the app shell for those paths only, and sign-in returns to the screen that was asked for through a strict allow-list; a shared UI kit (dialog, sheet, confirm, toast, skeleton, empty state, field, badge, tabs, a table that becomes cards on phones, page header, offline banner) replaced all eleven browser confirm pop-ups and gives every action a toast; each feature has a typed request module. See docs/design-system.md and docs/frontend-guide.md.

Screens: check-in rebuilt with states for not open, open, closed, success, already recorded and invalid link, and it never shows success for a failed or offline request; Events rows open a new event page (Maps link, calendar file, excuse request in a sheet) and gained a month calendar; My attendance is a month timeline; officer tables are labeled cards on phones; Leadership Portal forms open from buttons. The Officer Portal's ten screens are grouped into Overview, Events, Member points, Requests and Admin.

Points rules (V13, docs/points-rules.md): policy settings with safe defaults and audited changes; officer-recorded Gladiator Dash; Semi eligibility computed only once officers set the policy; optional late cutoff per event with a Late label; closed (read-only) semesters and a guided rollover; named-officer review; idle sign-out; optional nightly photo retention; storage meter.

After the second session's officer tools, community, notifications and leadership history (previous entry): its dense screen code was reformatted; point requests moved from Progress to My attendance; the Group tab was rebuilt (V17, docs/group.md) with title-only goals in three kinds, one-tap logging, edit/complete/archive, and an activity feed with cheers; the officer overview and poll results were tidied. docs/next-plan.md holds the plan for requirements on restricted events, positions, Google Calendar and Slack.

Fixes found along the way: the attendance recap looked for an action name the server never sends (ADJUSTMENT instead of POINT_ADJUSTMENT), so officer adjustments always showed as zero; date formatting crashed a whole screen on a malformed timestamp; an active second-row tab was white on white.

Verification is recorded at the end of docs/completion-progress.md.

# Requirements on restricted events — November 17, 2026

Officers can give any event a point bar: minimum Service, Brotherhood and Leadership points, optionally Gladiator Dash, a deadline, a note, and an optional switch that refuses check-in to members who don't qualify (off by default). Members see a Requirements section on My progress and a box on the event page with exactly what they are short; restricted events carry a badge. Officers get a qualifying list (closest first, filters, CSV) on the event page. Credit counts when its event happened by the deadline; adjustments count when made by it. This replaces the single Semi eligibility line and its setting. V18 is additive; the local database was backed up (orgpoints-20261117-112006.dump) and the restore check passed before writing it. See docs/points-rules.md.

## Calendar-only events and the One Army calendar import — November 17, 2026

Andrew asked for every event on the One Army 2026–2027 Google Calendar to be in the app, as calendar entries without points (officers turn individual ones into points events). V19 adds an event kind (POINTS or CALENDAR), all-day events and an external uid; calendar-only events have no check-in, points, absences or point requests, enforced in the services and by database checks. Members see them in the lists, month calendar and event pages; long lists now start with the next 12 and the last 15 events. Officers filter them, edit the place, give them a point requirement, or use **Make it a points event**. `CalendarImport` places items by semester (creating Spring 2027 when needed), upserts by uid and skips closed semesters; `scripts\import-calendar.ps1` backs up and runs it from the packaged jar. The Google listing (197 events: 138 in Fall 2026, 59 in Spring 2027, 32 all-day) was converted with `org-points-tools\imports\google_to_tsv.py`. See docs/events.md.

## Full event editing — November 17, 2026

Andrew asked to assign points, get a check-in link and edit the whole event from Officer Portal > Events > open. One Edit event form (name, time or all day, place, earns points with category, points, mandatory and late time) now serves both calendar-only and points events; calendar-only events also get Assign points, which opens it with points on. POST /api/officer/events/{id}/edit replaces the old details-only sheet for officers. Recorded check-ins keep their points; an event with check-ins or pending point requests can't go back to calendar-only. V20 marks edited events so the calendar import never overwrites them. Officer-only for now: the app has member and officer roles, and an Admin position comes with plan item 4. See docs/events.md.

## Leadership positions and Admin — November 17, 2026

Plan item 4, step one. Eight positions (Admin, President, Vice President, Treasurer, Brotherhood, Service, Social, Fundraising), several per member, held until changed, shown on profiles and in the directory; any position brings officer access. Once an Admin exists, only Admins assign positions, change officer access and settings, close semesters and read the audit history; until then officers can, and the Roles screen offers Make me Admin. Admins can't be removed by others and the last Admin can't step down. V21 is additive. Scoped per-position permissions are step two and wait on Andrew. See docs/positions.md.

## What each position can do — November 17, 2026

Plan item 4, step two, with the table Andrew approved. Twelve switches per position (events in every category or only Brotherhood/Service, deciding requests likewise, correcting points, Gladiator Dash, posts, roster, semesters, assigning positions), stored in V22 and changed by an Admin in Settings. The server checks every officer action against them (category-aware for events and point requests); screens hide or disable what a position can't use. Treasurer is view-only, officers with no position keep everything but assigning positions, and nothing is enforced before the first Admin. See docs/positions.md.

## Automatic Google Calendar sync — November 17, 2026

Plan item 5. An Admin pastes the One Army calendar's iCal address once in Settings; every six hours (and on Sync now) the app reads it and runs the calendar import: new events come in as calendar-only, changes are applied, upcoming events deleted in Google are marked cancelled and restored if they return, and officer-edited or points events are never touched. A new .ics reader expands repeating events with Google's own occurrence ids, verified against the real calendar (195 of 197 identical; the other two are private and need the secret address). Google addresses only, no redirects, size and time limits, address never shown back. Members get Add to Google Calendar on their private calendar link once the app is public. V23 is additive. See docs/events.md.

## Leadership Officer position — November 17, 2026

The Leadership Officer is now a position (V24): Officer Portal access, Leadership events and point requests, and a new challenges switch for groups and challenges in every semester (also on for President and Vice President, always for Admin). Per-semester appointments still work. One check (Positions.leadsChallenges) replaces three copies. The officer overview links straight to the Leadership Portal, and publishing a challenge has This week / Next week / Two weeks dates. See docs/positions.md.

## Positions are how officers are made — November 17, 2026

Andrew: the Grant officer and Grant leadership buttons on Roles are pointless because officers are assigned through Edit positions. The Roles screen now has only Edit positions. The first position makes someone an officer, removing the last one makes them a member again (never the last officer), and officers from before positions get a Remove officer access button in their sheet. Per-semester Leadership Officer appointments stay under Semester. See docs/positions.md.

## Reimbursements — December 7, 2026

From Michael's December 6 and 7 notes. Members ask to be paid back from More → Reimbursements: what it was for, the total, the date and Venmo or Zelle, with the payout method saved for next time. Each request is a card with a status tag, and open requests show on the home page. The Treasurer (new finance switch, V40; also every Admin, and never implicit) approves or denies under Officer Portal → Requests → Reimbursements, then marks it paid. Submitted → Approved → Paid, or Submitted → Denied. Nobody reviews their own; amounts up to $5,000 in cents; decisions and payments are audited and reach the member's updates. See docs/finance.md.

Follow-up the same day (V41): an optional receipt photo per request, seen only by the member and reviewers, and the President reviews reimbursements alongside the Treasurer. The $5,000 cap and Venmo/Zelle-only stay.
