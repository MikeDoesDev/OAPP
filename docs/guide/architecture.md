# Architecture

How One Army Points is put together today. The area pages in this folder say what each feature does; this page says
how the pieces connect.

## The stack

| Part | What it is |
|---|---|
| Server | Java 21, Spring Boot 4 (web MVC, security, OAuth2 client, JDBC, Flyway, Spring Session JDBC). Plain JDBC with `JdbcTemplate`: no JPA. Code is in `backend/src/main/java`, one package per feature under `org.orgpoints` (see [Code layout](#code-layout)). |
| Database | PostgreSQL 17 locally (`compose.yaml`) and Supabase's free Postgres in production. Photos are stored in the database, not in files. |
| Screens | React 19, TypeScript, Vite 7, Tailwind 4, in `frontend/`. Built into `frontend/dist`, which Maven copies into the server's static files, so one jar serves both. |
| Packaging | One Docker image (`Dockerfile`): builds the screens, packages the server, runs Java as a non-root user. Render runs it today and deploys `main` automatically after the GitHub CI checks pass; Heroku is prepared but not in use. |
| Sign-in | Google (OpenID Connect). Only accounts on the roster get in. |

## Code layout

The server's classes are grouped by feature, one package each under `org.orgpoints`. Each package has a
`package-info.java` saying what lives there. Spring finds every class because component scanning starts at
`org.orgpoints` (`OrgPointsApplication`). Tests sit in the same package as the code they test; `TestDatabase` is
shared from the root test package.

| Package | What lives there | Classes |
|---|---|---|
| `org.orgpoints` | Starts the app | `OrgPointsApplication` |
| `.platform` | Plumbing every feature uses: security, sign-in, rate limits, errors, health, photos, audit log | `SecurityConfig`, `RateLimitFilter`, `RateLimiter`, `SessionIdleFilter`, `KeepSignedIn`, `SignInDestination`, `ApiErrors`, `ApiException`, `HealthController`, `HostedDatabase`, `InitialOfficer`, `AppRoutes`, `PhotoProcessor`, `PhotoRetention`, `AuditLog`, `AuditService` |
| `.members` | Members: access checks, profiles, onboarding, workspace, alumni | `MemberAccess`, `ProfileController`, `ProfileService`, `ProfileUpdate`, `Onboarding`, `OnboardingController`, `WorkspaceController`, `Alumni`, `AlumniController`, `AlumniGate` |
| `.roster` | The roster and invite links | `RosterController`, `RosterImport`, `RosterService`, `InviteLinks` |
| `.events` | Semesters, events, check-in and the calendar | `ApiController`, `EventService`, `MemberEvents`, `EventRequirements`, `PasswordGate`, `Semesters`, `CalendarFeed`, `CalendarFeedController`, `CalendarFeedService`, `CalendarImport`, `CalendarImportCommand`, `CalendarSync`, `CalendarSyncController` |
| `.points` | Points and attendance, requests, absences, Gladiator Dash | `AttendanceService`, `AttendancePolicy`, `AttendanceStats`, `MemberProgress`, `PacePolicy`, `GladiatorDash`, `PointRequestController`, `PointRequestService`, `AbsenceController`, `AbsenceService`, `GdRequestController`, `GdRequests` |
| `.group` | Goals, challenges, group posts, placements, leadership | `GoalController`, `GoalService`, `ChallengeController`, `ChallengeService`, `GroupPosts`, `GroupPostsController`, `PlacementController`, `PlacementService`, `LeadershipController`, `LeadershipHistory`, `LeadershipHistoryController`, `LeadershipOfficers` |
| `.community` | Community posts, Slack links, policy and points-rules endpoints | `CommunicationController`, `CommunicationService`, `SlackLinks`, `PolicyController` |
| `.buddies` | Accountability buddies (T27) | `Buddies`, `BuddyController` |
| `.notifications` | Member notifications | `NotificationController`, `NotificationService` |
| `.officer` | Officer Portal, positions, responsibilities, settings | `OfficerController`, `OfficerService`, `OfficerToolsController`, `OfficerDashboard`, `OfficerRoleGuard`, `OfficerRoles`, `Positions`, `Responsibilities`, `Settings`, `PortalController` |
| `.finance` | Payouts and reimbursements | `Payouts`, `Reimbursements`, `ReimbursementController` |

A class used from another package is `public`; anything only its own package needs stays package-private. A new
class goes in the package of the feature it belongs to.

## How a request flows

1. **Spring Security** decides whether the path needs a sign-in. Screen addresses (`AppRoutes.SECTIONS`), the
   check-in and join pages, static files, `/api/health`, `/api/health/database` and the private calendar feed
   (`/api/calendar/feeds/<token>.ics`) are open. Everything else under `/api` needs a signed-in Google account and
   answers `401 UNAUTHENTICATED` otherwise. Security headers are set here: a strict Content-Security-Policy (own
   scripts only), Referrer-Policy and Permissions-Policy (`SecurityConfig.java`).
2. **CSRF.** Every write needs the CSRF token. The browser gets it from `GET /api/csrf` (`{token, headerName}`)
   and sends it as a header (`frontend/src/lib/api.ts` does this for every write, uploads included).
3. **Rate limit** (`RateLimitFilter`, `RateLimiter`). Per signed-in account, or per IP before sign-in, per minute:
   sign-in 300 (a whole meeting can share one Wi-Fi address), check-in 30, photo uploads 10, other writes 120, reads 600. Over the limit: `429` with `Retry-After`.
   The counters live in memory, which is right for one server.
4. **Idle sign-out** (`SessionIdleFilter`, `KeepSignedIn`): signs a member out after the idle time set in Settings,
   or keeps them signed in for the "kept" length when they ticked **Keep me signed in on this device**.
5. **Alumni gate** (`AlumniGate`): an alumnus may call only `/api/me`, their own profile and work details, the
   directory, the alumni map, `/api/csrf`, `/api/health` and `/api/logout`. Everything else answers
   `403 ALUMNI_LIMIT` (decision D6d).
6. **Controller** (`*Controller.java`). Each endpoint starts with an access check: `MemberAccess.require` (on the
   active roster), `MemberAccess.officer`, `MemberAccess.admin`, or a `Positions` check for a switch (see
   [officer-portal-and-positions.md](officer-portal-and-positions.md)). The check happens on the server for every
   request; hiding a button on screen is never the protection.
7. **Service** (`*Service.java` and the plain-named classes such as `Reimbursements`, `GdRequests`). Rules live
   here, in transactions. Every officer action that changes data writes an audit row (`AuditLog.record`, or the
   older `point_audit` and `leadership_audit` tables).
8. **JDBC.** Parameterized SQL only. Database checks and unique indexes back up the important rules (one check-in
   per member per event, one live absence request per event, nobody deciding their own reimbursement).
9. **Errors** (`ApiErrors`, `ApiException`): JSON `{code, message}`. Conflicts are `409`; anything unexpected is a
   generic `500`, logged on the server, with no details sent to the browser.

## Sessions and sign-in

- Google sign-in through Spring Security's OAuth2 client. `MemberAccess` matches the verified Google account to a
  row in `members` (by Google subject, or by email the first time) on every request.
- Sessions are stored in Postgres (Spring Session JDBC, tables from V28), so restarts and deploys don't sign anyone
  out.
- `INITIAL_OFFICER_EMAIL` adds the first officer on an empty database (`InitialOfficer.java`).
- After sign-in the member goes back where they started, but only to the app's own check-in or join paths
  (`SignInDestination`).

## Database and migrations

- Flyway runs every pending migration in `backend/src/main/resources/db/migration` when the server starts. There
  are 42 today, V1 to V43 (there is no V14).
- New migrations are additive only, and a migration already on `main` is never edited. The rules are in
  `docs/delivery-plan.md` section 2.5.
- Settings live in the `settings` table; a missing row means "use the default" (see below).

## Scheduled jobs

| Job | When | What |
|---|---|---|
| `CalendarSync` | 00:07, 06:07, 12:07 and 18:07 Central; also 2 minutes after start and hourly, if the last run is over 6 hours old | Reads the connected Google Calendar and updates calendar-only events ([events-and-check-in.md](events-and-check-in.md)) |
| `PhotoRetention` | 3:30 AM Central; also 3 minutes after start and every 6 hours | Deletes proof and challenge photos past the retention setting. Does nothing while the setting is 0 |

The catch-up runs exist because the free Render plan sleeps and can miss a timer.

## Settings: rules as data

`Settings.java` holds every rule the organization hasn't finally decided, each with a cautious default. Add a
`Definition` there and it appears on Officer Portal → Admin → Settings, is validated on save and audited. No
migration is needed. The current list is in [points-and-requests.md](points-and-requests.md#settings). New risky
behavior goes behind a setting.

## Who can do what

- **Member**: on the active roster. Sees their own points and attendance, events, their group, People, More.
- **Officer**: `members.role = 'officer'`. Opens the Officer Portal. Since 17 November 2026 officer access comes
  from holding a **position** (Admin, President, Vice President, Treasurer, Brotherhood, Service, Leadership,
  Social, Fundraising).
- **Switches**: each position turns on switches such as `events_service` or `finance`; the server checks the switch
  for each action (`Positions`). Admin has every switch.
- **Responsibilities**: Head CCA, CCA and the GD role give narrow powers without making anyone an officer
  (`Responsibilities`).
- **Leadership Officer**: runs groups and challenges, through the Leadership position's `challenges` switch or a
  per-semester appointment.
- **Alumnus**: off the active roster, can still sign in to People and Me only.

Details: [officer-portal-and-positions.md](officer-portal-and-positions.md),
[group-and-leadership.md](group-and-leadership.md), [profiles-and-alumni.md](profiles-and-alumni.md).

## How the screens talk to the server

- `frontend/src/lib/api.ts` makes every request, adds the CSRF token to writes, and turns error responses into
  `ApiError`.
- `useLiveQuery(path, tier)` (`frontend/src/lib/useLiveQuery.ts`) loads data and refreshes it while the page is
  visible, again when the member comes back to the app or back online, and at once after a save (`refresh()`).
  Every call names its tier:
  - `LIVE`, every 5 seconds: officer views of an event whose check-in window is open right now (`checkInTier`);
  - `ACTIVE`, every 30 seconds: officer request queues, the officer's waiting count and the notification bell;
  - `CALM`, every 2 minutes: member pages such as Progress, Events and Group, and most officer lists;
  - `ONCE`: load once, then refresh on return to the app or after a save.
  Components on screen that ask for the same path share one request. A screen opened again shows its last data at
  once and refreshes it in the background (kept 10 minutes, at most 40 paths). When the app is idle and online, the
  shell loads the other tabs' code and first data once (`app/prefetch.ts`, `prefetchTabs` in `Screen.tsx`); it skips
  Data Saver and never polls. Pull to refresh reloads every path on screen (`refreshLiveQueries`). Polling stops while the page is hidden or the
  device is offline. After a failed refresh the wait doubles (2×, 4× …, at most 2 minutes) until one succeeds; the
  last data stays on screen with a warning. A `401` or `403` clears it and stops polling.
- Only the shell, My progress and check-in are in the first download. Every other screen (and the Leadership
  Portal, officer tools on an event page, and the alumni map) downloads the first time it opens (`onDemand` in
  `frontend/src/app/onDemand.tsx`), so members never download officer code.
- Every screen has a real address. The server returns the app shell for those addresses only (`AppRoutes`,
  `PortalController`), never for `/api`. See [frontend-guide.md](frontend-guide.md).
- A small service worker (`frontend/public/sw.js`) keeps the app's own files so it draws itself with no signal. It
  never stores member data or anything from `/api`. Once it has a saved page it answers with it at once and refreshes
  the copy in the background (T24), so a reopened app never waits on a sleeping server; a new release therefore
  shows from the open after the one that downloaded it. A page is saved only together with the scripts and styles it
  names (T48), so the app starts with no signal even if it was opened only once or a new release has just come out.
- Browser caching (`StaticFileCaching`): files under `/assets/` are named after their content by the build, so
  browsers keep them for a year without asking again. The app shell (`/index.html`, which `/` and every screen address
  return), `sw.js` and `manifest.json` are `no-cache`: kept, but checked with the server on every load (a small
  "304 Not Modified" when nothing changed). Icons and launch images (favicons, Home Screen and manifest icons, the
  brand mark, `/startup/`) keep the same name when the picture changes, so they are kept for a day and then checked
  (`max-age=86400, must-revalidate`) rather than for a year. `/api` answers are never stored.

## Environment variables (names only)

| Name | What it's for |
|---|---|
| `DATABASE_URL` (or `DATABASE_USER` and `DATABASE_PASSWORD`), `DATABASE_POOL_SIZE` | The database. A `postgres://` address is converted to JDBC at startup with SSL and a 5-connection pool (`HostedDatabase`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `PUBLIC_URL` | The address used in links and QR codes |
| `INITIAL_OFFICER_EMAIL` | Makes this account the first officer on an empty database; also the way back in if no officer is left |
| `PORT`, `SERVER_ADDRESS`, `FORWARD_HEADERS_STRATEGY`, `COOKIE_SECURE`, `JAVA_TOOL_OPTIONS` | Server plumbing, already set by the Dockerfile and `render.yaml` |
| `INVITE_LINK_KEY`, `INVITE_LINK_KEY_PREVIOUS` | Optional. Sign invitation links; without them the server keeps its own key in the database |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Optional. Phone notifications (Web Push); without all three, push is off and hidden ([community-and-notifications.md](community-and-notifications.md#phone-notifications-web-push)) |
| `SLACK_BOT_TOKEN` | Optional, secret. Slack direct messages and channel announcements: the One Army Points Slack app's bot token. Without it Slack is off and hidden ([community-and-notifications.md](community-and-notifications.md#slack-direct-messages)) |

Values are never written in the repository, the docs or chat. The repository is public.
