# Front-end guide

Where things live and how to add to them. The look and the shared parts are in [design-system.md](design-system.md); how the screens talk to the server is in [architecture.md](architecture.md#how-the-screens-talk-to-the-server).

## Folders (`frontend/src/`)

```
app/         the shell: App.tsx (routes), session, launch screen, tab bar, theme toggle, install hint, offline banner, error boundary
components/  shared parts: Dialog and Sheet, feedback (confirm, toast), kit (PageHeader, Field, DataTable ...),
              DownloadCsv (the officer screens' one CSV button)
lib/         api.ts (requests), router.tsx (addresses), useLiveQuery.ts (loading and refresh), format.ts (dates)
features/
  auth/           sign-in, invitation landing
  progress/       Progress: scoreboard, ledger, pace, attendance strip, requirements, My record
  events/         Events list and calendar views, event page, check-in, past event cards, history,
                  point requests, absence requests, officer tools on the event page
  gd/             Gladiator Dash requests (member rows, request sheet, reviewer queue)
  group/          Group tab (goals, activity and posts, challenges, the goal tracker, joining) and the Leadership Portal
  me/             Me, profile and photo cropper, work profile, People and the alumni map, More, responsibilities
  onboarding/     Getting started
  community/      bulletin, polls, documents, Slack links
  notifications/  bell, update list, preferences, calendar link
  finance/        reimbursements (member page, home card, reviewer queue)
  officer/        Officer Portal and every officer screen
styles.css, styles/kit.css, styles/screens.css, styles/cards.css
```

Each feature folder has an `api.ts` with its request and response types and its calls. Screens import from there
instead of writing request paths inline. Keep lines short; one component per job.

## Addresses

Every screen has a real path, handled in `app/App.tsx` (`Screen`). `lib/router.tsx` is a small History-API router:
`<Link to>`, `navigate()`, `usePath()`, `matchPath('/events/:id', path)`.

| Path | Screen |
|---|---|
| `/progress` | Progress (My record is at the bottom) |
| `/events`, `/events/calendar`, `/events/:id` | Events list, calendar views (`?mode=day\|3day\|week&day=…`; month without a mode), one event |
| `/attendance` | Old address: lands on My record on Progress |
| `/check-in/:token` | QR landing |
| `/group`, `/group/activity`, `/group/challenges`, `/group/portal` | Group tab, Leadership Portal |
| `/me`, `/members`, `/members/:id` | Me, directory, a profile |
| `/more`, `/more/docs`, `/more/bulletin`, `/more/polls`, `/more/reimbursements`, `/notifications` | More and what it lists |
| `/officer/<screen>`, `/officer/events/:id`, `/officer/members/:id` | Officer Portal |
| `/join/:token` | Invitation |

**Adding a screen with a new first segment:** add it in `App.tsx`, and add the segment to `AppRoutes.SECTIONS` and
the mapping list in `PortalController.java`. A test (`SignInDestinationTest.shellMappingsMatchTheRouteList`) fails
if the two server lists disagree. The server returns the app shell for these paths only, never for `/api`.

## Loading data

`useLiveQuery<T>(path, tier)` loads, refreshes while the page is visible, and refreshes when the member returns to
the app or comes back online. Pick the tier on purpose: `LIVE` (5 s: only officer views of an event whose check-in
window is open, via `checkInTier`), `ACTIVE` (30 s: officer request queues and the notification bell), `CALM`
(2 min: member pages and most officer lists), `ONCE` (load once, refresh on return or after a save). Two components
asking for the same path share one request. Failed refreshes back off (2×, 4× …, at most 2 minutes).

**New screens load on demand.** Add them to `Screen.tsx` with `onDemand(() => import(...), (m) => m.Screen)`; only
My progress and check-in belong in the first download. The build warns if the main script passes 500 KB.
Screens must tolerate a missing or oddly shaped response without crashing (`Array.isArray(...)`, optional
chaining); one bad response should cost one section, not the whole app.

Writes go through `api.post` (it fetches the CSRF token first) and then `refresh()`. For a small, safe action
(a cheer, a reaction, mark as read) use `optimistic(update, save)`: the screen changes first, and goes back if the
save fails.

## Launch screen

`index.html` draws the One Army launch screen (`#launch`) from the first paint, before any script runs: the logo,
traced from [`docs/brand/one-army-wordmark-original.png`](../brand/one-army-wordmark-original.png) with potrace
(never redrawn or set in a font), white on OA Navy (`#070552`, the `theme-color`), filling left to right with gold
on a loop. The app renders behind it, `inert`. `app/launch.ts` does the rest:

- **Ready** (`launchReady()`, first call wins): `App.tsx` calls it once the session check has answered and the
  first screen's data has loaded or failed (`liveQueriesSettled()`), at once for `/privacy` and `/join/…`, and the
  error boundary calls it too. The fill completes and the screen fades out (300 ms) without blocking a tap. Lazy
  screens load afterwards, behind their own skeleton. Reduced motion: no fill, only the fade.
- **Slow start** (`watchLaunch()`, from `main.tsx`): after 4 s "Waking up the server…", after 60 s "Still waking
  up…" with **Try again** (reloads).
- **iPhone Home Screen app:** `public/startup/` holds plain OA Navy startup images, one per iPhone screen size, so
  there's no white flash before the page draws. A new iPhone size needs one more image and `<link>`. The manifest's
  `background_color` is OA Navy too (Android's splash).

`src/app/launch.test.ts` keeps `index.html` under 10 KB compressed and the logo as traced paths.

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

How to run every suite, and what each one proves, is in [testing.md](testing.md). In short: `npm test` (unit tests
with Vitest), `npx playwright test` (browser tests against a mocked API, desktop and phone). New specs use
`e2e/support/demo.ts` (`mockApi`) and `e2e/support/layout.ts` (`expectNoSidewaysScroll`).
