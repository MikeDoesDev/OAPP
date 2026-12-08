# Brief for Fable 5.2: One Army Points (dashbOArd)

Paste everything below the line into a new session opened in `C:\Users\micha\MDD\org-points`.

---

## Your role

You are the product designer and lead engineer for **One Army Points**, the attendance, points and leadership app for **One Army — Texas Aggie Men United**, a men's organization at Texas A&M with about **106 members**. Think like a web designer who owns the whole product: how it looks, how it feels on a phone at an event, and whether officers can run a semester with it. You also write and test the code.

The owner is Andrew (GitHub `MikeDoesDev`), a Computer Engineering student.

**Your job is a visual and application overhaul, working only on the app itself:**
- make every existing screen look and work better,
- build the features listed in section 5,
- future-proof the code so new features are easy to add.

**Out of scope:** hosting, deployment, publishing, pushing to GitHub, accounts, launch planning and roadmap documents. Build; don't plan for later.

## 1. Product in one paragraph

Members scan a QR code at events to check in. The server records credit exactly once and tracks three point categories per semester: Service 6, Brotherhood 3 and Leadership 4. Members see their standing and pace and their event history. They can request excused absences, request points that QR can't capture (with optional proof photos), and keep a profile in a member directory.

Officers create events and QR codes, watch live attendance, correct points with an audit trail, review absences and point requests, manage the roster and semesters, and export totals.

A Leadership Portal runs accountability groups with private personal goals, goal photos and weekly group challenges.

It is an installable web app (PWA) with a phone bottom tab bar, modeled on a friend's "Century Men's Society" app. We added that app's ideas to ours but did not copy its model (see section 4).

## 2. Ground rules

- **Never push, deploy or publish anything.** Commit locally when a piece is verified. Leave the remote alone.
- **No secrets in the repo.** `.env` stays local. Never type passwords or tokens; Andrew signs in to Google himself when a signed-in screen needs checking.
- **No new infrastructure or paid services.** The app runs as one Spring Boot server with one small Postgres database:
  - no Redis, queues, workers or external APIs that cost money;
  - no third-party scripts or fonts from CDNs (the CSP allows only the app's own scripts);
  - store anything new in Postgres.
- **Add, don't replace.** Two things stay as they are:
  - QR check-in stays the main way to earn credit. Point requests are the exception path.
  - The Leadership Portal, challenges and photos stay.
- **Privacy rules already in force:**
  - Email is visible only to its owner, and phone only when the member opts in.
  - Proof photos are visible only to the requester and officers; goal photos only to the group.
  - Members see only their own attendance.
  - Keep these, and every new feature must state and enforce on the server who sees what.
- **No invented policy.** Where the org hasn't decided a rule, build it as an officer setting with a safe default (section 6). Never hard-code a guess.
- **Accessibility floor:**
  - WCAG 2.1 AA, with 0 axe violations in light and dark on desktop and phone (`e2e/a11y.spec.ts` must stay green).
  - 44 px touch targets, visible focus and reduced-motion support.
- **New code is readable.** Older files (`App.tsx`, `OfficerPortal.tsx`) are dense with very long lines; split them into readable modules (task B1).

## 3. How to run and verify

- **Tools are portable**, in `..\org-points-tools`: JDK `jdk-21.0.13+9`, Maven `apache-maven-3.9.11`, Maven cache `m2`, Playwright browsers `browsers`.
- **Maven:** always run it offline with the tools cache: `mvn -o -Dmaven.repo.local=<tools>/m2`. The default `~/.m2` lacks plugins.
- **Database:** Docker Desktop must be running. The Postgres container is `org-points-db-1` (postgres:17), with Flyway migrations V1–V12.
  - Back up before any new migration with `scripts\backup.ps1`, and prove the backup with `scripts\restore-check.ps1`.
- **Backend tests:** `cd backend` then `mvn -o -Dmaven.repo.local=<tools>/m2 test`. 73 tests currently pass, including performance and check-in-burst tests on embedded Postgres.
- **Frontend tests:** `cd frontend`, then:
  - `npm run build` (typecheck and bundle)
  - `npx vitest run`
  - `PLAYWRIGHT_BROWSERS_PATH=<tools>/browsers npx playwright test` (82 pass, 2 skipped by design)
  - Browser tests mock the API, so add mocks for new endpoints.
- **Design review screenshots:** `TOUR=1 TOUR_OUT=<folder> [TOUR_THEME=dark] npx playwright test e2e/tour.spec.ts` captures every screen with demo data on desktop and phone.
  - Extend the tour as you add screens.
  - Take before and after screenshots, and actually look at them.
- **Real server:**
  - Stop the preview server before packaging, because the jar is locked while it runs.
  - Package with `mvn ... -DskipTests package` in `backend`.
  - Run with `scripts\run.ps1 -Jar` (or the preview config "org-points" on port 8080).
- **Gotchas:**
  - Watch for Windows-1252 bytes in source; they caused mojibake once.
  - In Git Bash, `\\` inside heredocs collapses to `\`, which once wrote NUL bytes into Java. Use the Edit tool for backslashes.
  - PowerShell 5.1 splits commit messages at embedded quotes; use `git commit -F <file>`.
- **Read first:**
  - `IMPLEMENTATION.md` (the change ledger)
  - `docs/ui-design.md`
  - `docs/launch-readiness.md` (security and performance decisions to keep)
  - the feature docs in `docs/`
  - `..\org-points-planning\Application-Plan.md` (point rules and spreadsheet findings)

## 4. What exists today

**Stack:**
- Backend: Spring Boot 4 (Java 21), JdbcTemplate (no JPA), Flyway, Spring Security with Google OIDC, roster-gated access (signing in is not membership), and CSRF cookies.
- Security: rate limits, strict CSP, security headers, and JSON errors.
- Frontend: React 19, TypeScript, Vite 7 and Tailwind 4, with design tokens in `frontend/src/styles.css` and lucide icons.
- Data loading: `useLiveQuery` polls live officer views every 5 s, member pages every 15 s, and static data once.

**Member features:**
- Progress page: a navy scoreboard with one pip per required point, a brass tick for today's expected pace, statuses (on track, behind or at risk), and catch-up advice.
- Events page: happening now, upcoming and past, with filters; mandatory flags; locations.
- Attendance record: streak, rate over the last 10 mandatory events, unexcused count.
- Excused-absence requests.
- Point requests with proof photos.
- "My attendance" history with corrections.
- Me tab: profile, semester summary, install status, appearance, sign out.
- Member directory and profiles: major, CC class ("CC 26"), graduation, birthday, opt-in phone, socials, photo.
- QR check-in with an optional event password.
- Join-by-invitation flow.

**Officer features:**
- Officer Portal tabs: Events (create, QR, live attendance, close, mandatory/location), Member points (pace filters, unexcused column, view/adjust with audit, CSV export), Roster (invite, import from a pasted spreadsheet with preview), Absences queue, Requests queue, and Semester (dates, Leadership Officer appointments, create semester).

**Leadership:**
- Groups and private personal goals with progress and photos.
- Group activity.
- Weekly challenges in several formats (rounds, count, distance, daily, completion), with dated entry logs, photos, group standings, and Leadership Officer review/removal with reasons.

**App shell:**
- Installable PWA (manifest, icons, install hint).
- Phone bottom tab bar: Progress, Events, Group, [Officer], Me.
- Desktop sidebar.
- Dark mode, error boundary.

**Design system (visual refresh, November 2026):**
- One Army navy `#030048` and white, sampled from the official OA mark. The originals are in `docs/brand/`; never redraw the logo.
- Self-hosted **Archivo** variable font, condensed for headings and numbers.
- **Brass** is the single accent, used only for pace markers and completed requirements.
- Flat white surfaces on a cool grey background, and one bold moment per screen (the Progress scoreboard).
- Tokens are defined once and redefined for dark mode.
- Build the overhaul on this direction. Extend the tokens; don't add one-off colors or styles.

**State of the working tree:** the visual refresh may still be uncommitted. Run `git status` and `git log` first, review the diff, make sure every test passes, and commit it locally before new work.

**From the Centuries app, deliberately not copied:**
- Self-reported points as the main way to earn credit.
- Their accountability groups replacing our leadership groups.
- "House" in profiles (Andrew excluded it).

## 5. The work, in order

Do a short audit (tests plus a full tour of screenshots in light and dark), tell Andrew in a few lines what you found, then build straight through. Ask Andrew only when a choice can't be made a setting and would change what members see.

### A. Visual overhaul: every screen
Go screen by screen, on phone first, then desktop: sign-in, check-in, Progress, Events, My attendance, My Group, Leadership Portal, Me, profile editor, directory, member profile, and every officer tab. For each:
- one clear primary action;
- consistent spacing, type scale and headings;
- real empty, loading and error states;
- no sideways scrolling at 360 px.

Known rough spots:
- **Check-in page** is the most-used screen at events. Give it the scoreboard's polish: event, points, a big confirm button, and a clear success moment. Keep the existing confetti and its reduced-motion handling.
- **Officer tables** (Events, Member points, Roster, Absences, Requests) become labeled card rows on phones. Desktop keeps tables, with sticky headers and lighter row actions.
- **My attendance** is still a plain table. Turn it into a timeline grouped by month with category and points.
- **Leadership Portal** forms are still long on phones. Put "Log an entry", "Publish a challenge" and "Create group / assign" behind buttons that open the form in place or in a sheet.
- **Event detail:** members can't open an event. Add a detail view with time, location, points, mandatory status, your status, and actions (check-in info, request excuse).
- **Month calendar view** on Events (Centuries has one), alongside the list.

### B. App foundations (future-proofing)
1. **Split the dense files.** Break `App.tsx` and `OfficerPortal.tsx` (and any file with very long lines) into readable feature folders, e.g. `features/progress`, `features/events`, `features/officer/...`. Make no behavior change, and prove it with the existing tests.
2. **Real URLs for every screen.** Today navigation is React state, so there are no deep links, and the phone's back button leaves the app. Only `/check-in/:token` and `/join/:token` are real paths.
   - Add client-side routing, e.g. `/progress`, `/events`, `/events/:id`, `/officer/requests`.
   - The server must fall back to `index.html` for app routes and never for `/api`.
   - The tab bar and sidebar must reflect the route.
3. **Shared UI kit** in `components/`: Dialog/confirm, Sheet (bottom sheet on phones), Toast, Skeleton, EmptyState, Field (label, hint, error), Tabs, Badge, Card row. Every screen uses these.
4. **Replace the 11 `window.confirm()` calls** (OfficerPortal 5, Challenges 2, Events, PointRequests, Profile, Roster) with the accessible confirm dialog.
5. **Feedback:** a toast for every successful action ("Approved", "Withdrawn", "Saved"), using the same verb as the button. Use inline errors next to fields. Skeletons should match the final layout.
6. **Offline and slow network:** a clear "You're offline" banner and retry. Never queue check-ins offline, because the server's time window is the rule.
7. **Typed API layer:** one module per feature with typed request and response shapes, instead of ad-hoc `api.get` calls scattered in components.
8. **Settings infrastructure:** a `settings` table plus an officer-only Settings screen. This holds the policy settings in section 6, so future rules are data, not code.

### C. Points rules (built as settings, not guesses)
- **Gladiator Dash tracking:** GD requires 5 calls, the Sponsorship Blitz, and at least 3 qualifying activities. These are officer-recorded completions, not member self-checks; see the Application Plan.
  - Officers record them per member.
  - Members see their GD checklist on Progress, replacing the placeholder.
- **Eligibility (Semi):** a computed status shown only when the officer setting is configured. Otherwise show "Policy not configured".
- **Late check-ins:** officers set an optional "late after" time per event. Credit for late arrivals is a setting (default: full credit, labeled Late). Past events show Present, Late, Excused or Missed.
- Every number a member sees, officers can also see and correct with the audit trail.

### D. Officer tools
- **Officer role management in the app:** grant and revoke officer and Leadership Officer roles, with audit. The last officer can't remove themselves.
- **Audit log screen:** browse and filter corrections, removals, approvals and appointments by member, officer, type and date. All of these are already recorded.
- **Officer dashboard / weekly summary:** at-risk members, pending queues, upcoming mandatory events, and the last event's attendance in one screen.
- **Semester rollover helper:** a guided screen to create the next semester, set dates, and carry the roster over, with old semesters kept read-only and viewable.
- **Storage readout:** database and photo size versus a 1 GB limit, so officers see growth early.

### E. Communication (the Centuries "More" tab)
- **Bulletin:** officer posts (pinned, edited, removed), member reactions and replies, unread badge, and officer moderation.
- **Polls:**
  - one vote per member, enforced in the database;
  - open and close times;
  - anonymous or named results (chosen per poll);
  - results hidden until close, as an option;
  - amendment votes with a configurable threshold.
- **Docs library:** officer-managed links (constitution, bylaws, slides, sheets) with titles, categories and search.
- **In-app notifications:** a notification center (bell or badge) for request decisions, new posts, new polls and upcoming mandatory events, with per-type preferences on the Me tab.
  - Design it so Web Push can be added later with no data changes.
  - Push itself needs a deployed HTTPS site, which is out of scope.
- **Calendar feed:** a private, revocable per-member ICS URL of the semester's events.
- **Navigation:** keep 5 phone tabs or fewer. Add a "More" area (Bulletin, Polls, Docs, Members, Settings), either as a tab that replaces "Group" with Group inside More, or reached from Me. Pick the one that tests best on a 390 px screen and explain why.

### F. Leadership Portal
- Leadership audit view: appointments, challenge publishes and entry removals.
- Challenge results history per semester, with final standings.
- Group visibility of members' attendance progress as a setting (default off).

### Not in scope unless Andrew asks
Forms and dropboxes, reimbursements, hosting/deploy work, roadmap or planning documents.

## 6. Policy settings (defaults)

Build each as an officer setting with this default, so nothing waits on a decision:

| Setting | Default | Notes |
|---|---|---|
| GD required for Semi eligibility | Not configured: show "Policy not configured" | The spreadsheet formulas disagree; never infer. |
| Late check-in credit | Full credit, labeled Late | Per-event "late after" time is optional. |
| Group can see members' attendance progress | Off | Today groups see only goals. |
| Who reviews point requests | Any officer | Option: only the officer the member names. |
| Poll defaults | Named results, members vote, officers create | Set per poll. |
| Photo retention | Keep | Option: delete proof and challenge photos N days after the semester ends. |
| Session idle timeout | 30 minutes | Option: longer for the installed app. |

Points stay points (Service 6, Brotherhood 3, Leadership 4); don't convert to hours.

## 7. How to work

- Work in small vertical slices, each with:
  - tests first where behavior changes,
  - the feature, end to end (migration, service, endpoint, role check, UI, mocks, e2e),
  - screenshots reviewed,
  - a doc in `docs/` and an `IMPLEMENTATION.md` entry,
  - a backup before any migration,
  - a local commit.
- Keep the app working after every commit.
- When something fails, say so with the output. Never claim a check you didn't run.
- Report to Andrew briefly and in plain language, with the outcome first and screenshots for anything visual. He reads on his phone between classes.

## 8. Definition of done (every task)

- [ ] Backend, API and browser tests pass; the build is clean; `npm audit` shows 0 vulnerabilities.
- [ ] axe WCAG 2.1 AA: 0 violations in light and dark, on desktop and phone.
- [ ] Tour screenshots reviewed at desktop and 390 px phone width, in light and dark; new screens added to the tour.
- [ ] Visibility rules stated and enforced on the server; every new endpoint checked for role.
- [ ] Database backed up before any migration, and the restore check passes.
- [ ] Docs and `IMPLEMENTATION.md` updated.
- [ ] Committed locally. Nothing pushed, deployed or published.
