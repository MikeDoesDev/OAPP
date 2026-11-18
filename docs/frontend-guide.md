# Front-end guide

Where things live and how to add to them. The look and the shared parts are in `docs/design-system.md`.

## Folders (`frontend/src/`)

```
app/         the shell: App.tsx (routes), session, tab bar, theme toggle, install hint, offline banner
components/  shared parts: Dialog and Sheet, feedback (confirm, toast), kit (PageHeader, Field, DataTable ...)
lib/         api.ts (requests), router.tsx (addresses), useLiveQuery.ts (loading and refresh), format.ts (dates)
features/
  auth/           sign-in, invitation landing
  progress/       My progress: scoreboard, pace, Gladiator Dash, eligibility
  events/         Events, calendar, event page, check-in, My attendance, point requests, absence requests
  group/          Group tab (goals, activity, challenges) and the Leadership Portal
  me/             Me, profile, member directory, More
  community/      bulletin, polls, documents
  notifications/  bell, notification list, preferences, calendar link
  officer/        Officer Portal and every officer screen
styles.css, styles/kit.css, styles/screens.css
```

Each feature folder has an `api.ts` with its request and response types and its calls. Screens import from there
instead of writing request paths inline. Keep lines short; one component per job.

## Addresses

Every screen has a real path, handled in `app/App.tsx` (`Screen`). `lib/router.tsx` is a small History-API router:
`<Link to>`, `navigate()`, `usePath()`, `matchPath('/events/:id', path)`.

| Path | Screen |
|---|---|
| `/progress` | My progress |
| `/events`, `/events/calendar`, `/events/:id` | Events list, month calendar, one event |
| `/attendance` | My attendance and point requests |
| `/check-in/:token` | QR landing |
| `/group`, `/group/activity`, `/group/challenges`, `/group/portal` | Group tab, Leadership Portal |
| `/me`, `/members`, `/members/:id` | Me, directory, a profile |
| `/more`, `/more/bulletin`, `/more/polls`, `/more/docs`, `/notifications` | More |
| `/officer/<screen>`, `/officer/events/:id`, `/officer/members/:id` | Officer Portal |
| `/join/:token` | Invitation |

**Adding a screen with a new first segment:** add it in `App.tsx`, and add the segment to `AppRoutes.SECTIONS` and
the mapping list in `PortalController.java`. A test (`SignInDestinationTest.shellMappingsMatchTheRouteList`) fails
if the two server lists disagree. The server returns the app shell for these paths only, never for `/api`.

## Loading data

`useLiveQuery<T>(path, interval)` loads, refreshes while the page is visible, and refreshes when the member returns
to the app. Intervals: `LIVE` (5 s, officer live views), `STANDARD` (15 s, member pages), `ONCE`.
Screens must tolerate a missing or oddly shaped response without crashing (`Array.isArray(...)`, optional
chaining); one bad response should cost one section, not the whole app.

Writes go through `api.post` (it fetches the CSRF token first) and then `refresh()`.

## Adding things

- **A setting:** one `Definition` in `Settings.java`. It appears on the Settings screen by itself.
- **An officer screen:** a component in `features/officer/`, one entry in `SECTIONS` in `OfficerPortal.tsx`.
- **A new kind of status:** add it to the status map of that feature with a tone from the design system.
- **A table:** `DataTable` with a `primary` column and an `actions` column; it becomes cards on phones by itself.
- **Anything destructive:** `useConfirm()`, the danger button, and an audit entry on the server.

## Running the app locally

`powershell -ExecutionPolicy Bypass -File scripts/restart.ps1` (run from the project folder) starts the database if it stopped, stops the old app
on port 8080, builds the screens, packages the server with the portable Java and Maven, and starts it at
http://localhost:8080. The running app is a packaged copy: changes appear only after this is run.

## Tests

- `npx vitest run`: the request layer.
- `npx playwright test`: browser tests on desktop and an iPhone-sized screen. The API is mocked.
  New specs should use `e2e/support/demo.ts` (`mockApi`) and `e2e/support/layout.ts` (`expectNoSidewaysScroll`).
- `TOUR=1 TOUR_OUT=<folder> npx playwright test e2e/tour.spec.ts`: screenshots of every screen.
- Browser tests prove the screens against a mocked server. The server rules are proven separately by the
  database tests in `backend/src/test`. Neither replaces trying a flow while signed in with a real account.
