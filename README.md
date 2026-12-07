# Organization Points

[![CI](https://github.com/MikeDoesDev/OAPP/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MikeDoesDev/OAPP/actions/workflows/ci.yml)

Java 21 / Spring Boot + React/TypeScript attendance portal. PostgreSQL owns new attendance records; Google Sheets reporting is planned and the existing workbook remains unchanged.

## Implemented

- Google OIDC sign-in matched to an approved roster, with member/officer permissions.
- Member category progress and attendance history.
- Officer Portal near the profile: event creation, QR download, live attendance and past events.
- Optional event passwords with protected storage, replacement and per-member guessing limits.
- Officer member totals, missed attendance, reversible revocations and reasoned point adjustments.
- Five-second visible-page refresh for officer views and each member’s own progress/history.
- Event-specific check-in with CSRF-protected submission, server validation and PostgreSQL duplicate protection.
- QR destination retained across Google sign-in; external redirect destinations rejected.
- Responsive React UI with Tailwind and a shadcn-style Radix-based Button.

Branding uses the official One Army OA mark and navy (#030048); see docs/ui-design.md. GD completion, official eligibility, web-based roster administration and Sheets sync are not implemented. Category thresholds currently reflect the inspected sheet: Service 6, Brotherhood 3, Leadership 4.

## Start locally

Prerequisites: JDK 21, Maven 3.6.3+, Node 22.12+ and PostgreSQL 17 (or Docker Desktop). Portable Java/Maven are also detected by scripts/run.ps1 when present in the sibling org-points-tools directory.

1. Copy `.env.example` to `.env`; set a database password and Google OAuth client credentials. Never commit `.env`.
2. Configure the Google OAuth web-client callback as `http://localhost:8080/login/oauth2/code/google`.
3. Run `docker compose up -d db`, or provide a PostgreSQL connection in `.env`.
4. Run `powershell -ExecutionPolicy Bypass -File scripts/run.ps1` from the project root. This loads `.env`, builds the frontend and starts Spring Boot. Flyway creates the schema.
5. Add a semester and approved officer email using `backend/dev/seed-example.sql`, replacing the synthetic email. The application does not let visitors grant themselves membership or officer permissions.
6. Open `http://localhost:8080` and sign in with the roster account.

The first launch requires network access for frontend and Maven dependencies. The project intentionally includes no Google credentials, real member records or automatic edits to the live workbook.

Build frontend before packaging backend: `cd frontend`, `npm ci`, `npm run build`; then in `backend`, `mvn package`. Maven copies frontend/dist into the application's static resources. Run the resulting JAR with the configured environment variables. For manual Java commands, Spring does not load `.env` itself; use the provided script or an IDE environment configuration.

Vite (`npm run dev` in frontend) is useful for UI development and browser fixture tests. Use the integrated Spring Boot origin for real OAuth testing; do not mix localhost and 127.0.0.1 cookies/callbacks.

## Tests

GitHub Actions runs all of these on every pull request into `main` and every push to `main` (`.github/workflows/ci.yml`): `backend` (Maven tests), `frontend` (unit tests, type check, build), `e2e` (the browser tests, split into 4 shards that run side by side as `e2e-shard (1)` to `e2e-shard (4)`; the `e2e` check passes only when every shard passed, and on failure it merges the shards' results into one HTML report under **Artifacts** as `playwright-report`; shard 1 also runs the offline shell check), `docker` (the image Render builds) and `migrations` (no duplicate version numbers, no edits to migrations already on `main`). Each check shows on the pull request; open **Details** for the log, and a failed run attaches test reports under **Artifacts**. A whole run takes about 3 minutes. To run one shard locally: `npx playwright test --shard=2/4` in frontend. Render deploys `main` only after all of them pass.

- Backend: `mvn test` in backend. Includes Java policy tests and real temporary PostgreSQL 17 tests; Docker is not required for these tests. Test data and extracted binaries stay under backend/target.
- Frontend: `npm test` and `npm run build` in frontend.
- Browser: `npx playwright install chromium --only-shell`, then `npx playwright test --workers=2` in frontend. For consistent storage across isolated shells set PLAYWRIGHT_BROWSERS_PATH to a persistent local tools directory for both commands.

Browser tests use synthetic intercepted API responses and cover desktop/mobile progress, event creation, check-in confirmation and sign-in destination. They do not establish live Google OAuth or end-to-end frontend-to-database correctness. Backend database tests cover concurrent credit, snapshots, semester/member isolation, closed events, inactive members and roster role enforcement.

## API notes

### Add roster emails

Use `scripts/add-member.ps1` to add approved accounts. See `docs/roster.md` for member/officer examples. These records live in the PostgreSQL `members` table; changing a source-code example alone does not update the roster.

After authentication GET `/api/csrf`; use its token and header name on mutations. Member identity comes from the session. `/api/semesters` supplies semester IDs. `/api/me/progress?semesterId=...` and `/api/me/attendance?semesterId=...` supply personal data. Officers POST `/api/officer/events` with title, semesterId, category, points, opensAt and closesAt. GET `/api/officer/events?semesterId=...` lists that semester's events. A new event returns an opaque token; save its link/QR when created. GET `/api/officer/qr/{token}` returns a PNG; POST `/api/check-ins/{token}` records attendance. Duplicate submissions return the existing record. Tokens are hashed in the database and not recoverable from the event list. Token rotation is pending.

Points and categories are snapshotted into attendance; later event changes cannot silently rewrite that credit. QR possession is not proof of physical presence. Member UI timestamps display America/Chicago; event-form input uses the device timezone.

## Remaining before a real pilot

- Configure organization-owned Google credentials, roster and database backups.
- Verify live OAuth, CSRF and full frontend-to-database flow.
- Implement GD tasks and the confirmed official eligibility policy.
- Add Sheets export/synchronization with retries and historical import reconciliation.
- Confirm the unresolved GD-to-Semi eligibility rule with officers.

Production requires HTTPS, COOKIE_SECURE=true, private database access, organization-controlled ownership and a tested backup/restore procedure. No production deployment has been made.

## Officer Portal update

Open **Officer Portal** above your profile. Events contains the existing creation tools plus optional passwords, past-event filters, live attendance and missed-attendance corrections. Member points shows the selected semester’s totals and correction histories. See `docs/officer-portal.md`.
