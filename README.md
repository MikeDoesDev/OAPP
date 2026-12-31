# One Army Points

[![CI](https://github.com/MikeDoesDev/OAPP/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MikeDoesDev/OAPP/actions/workflows/ci.yml)

The points and attendance app for One Army. Members check in to events with a QR code, see their Service,
Brotherhood and Leadership points and pace, request points they missed, work on goals with their group, and find each
other in People. Officers run events, decide requests, correct points and manage the roster from the Officer Portal.
Alumni keep People and their own profile.

Java 21 and Spring Boot 4 on the server (plain JDBC, Flyway, PostgreSQL), React 19 and TypeScript on the screens.
One Docker image serves both.

## Live

The app is **live** on Render's free web service with a Supabase free database. **`main` deploys to production
automatically once CI passes**, so work happens on a branch and reaches `main` through a reviewed pull request
(see [docs/delivery-plan.md](docs/delivery-plan.md)). Hosting, limits and backups:
[docs/guide/deploy-render.md](docs/guide/deploy-render.md). A Heroku setup is prepared but not in use.

The repository is public. Never commit secrets, `.env`, backups or member data.

## Docs

Start at [docs/README.md](docs/README.md). Decisions are in [docs/decisions.md](docs/decisions.md); changes are in
[CHANGELOG.md](CHANGELOG.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md): running the app, how branches and pull requests work, the Definition of
Done and the privacy rules. Mike reviews and merges every pull request.

## Run it locally

You need JDK 21, Maven, Node 22.12 or newer, and Docker (for PostgreSQL 17).

1. Copy `.env.example` to `.env`; set a database password and Google OAuth client credentials. Never commit `.env`.
2. In the Google Cloud console, add `http://localhost:8080/login/oauth2/code/google` as a redirect URI on the web
   client.
3. `docker compose up -d db`, or point `.env` at another PostgreSQL.
4. `powershell -ExecutionPolicy Bypass -File scripts/run.ps1` from the project folder. It loads `.env`, builds the
   screens and starts the server; Flyway creates the tables. (`scripts/restart.ps1` rebuilds and restarts.)
5. Add yourself: put your Google email in `INITIAL_OFFICER_EMAIL` in `.env` before the first start, or use
   `scripts/add-member.ps1` ([docs/guide/roster.md](docs/guide/roster.md)). Visitors can't give themselves access.
6. Open `http://localhost:8080` and sign in.

Without the scripts: `cd frontend && npm ci && npm run build`, then `cd backend && mvn package` (Maven copies
`frontend/dist` into the jar), and run the jar with the variables from `.env` (Spring doesn't read `.env` itself).

For screen work, `npm run dev` in `frontend` serves the screens on `http://127.0.0.1:5173` and passes `/api` and
sign-in to the server on port 8080. Use one origin for real Google sign-in; don't mix `localhost` and `127.0.0.1`.

## Tests

GitHub Actions runs every check on each pull request into `main` and each push to `main`
(`.github/workflows/ci.yml`): `backend` (Maven tests), `frontend` (unit tests, type check, build), `e2e` (the browser
tests, split into 4 shards that run side by side; see `docs/guide/testing.md`), `docker` (the image Render builds)
and `migrations` (no duplicate version numbers, no edits to migrations already on `main`). Each check shows on the pull request; open **Details** for the log, and a failed run
attaches test reports under **Artifacts**. Render deploys `main` only after all of them pass.

To run them yourself:

- Backend: `cd backend && mvn -B test`. Uses an embedded PostgreSQL 17; Docker isn't needed.
- Frontend: `cd frontend && npm ci && npm test && npm run build`.
- Browser: `cd frontend && npx playwright test`, desktop and phone, against a mocked API.

What each suite covers, and what none of them cover: [docs/guide/testing.md](docs/guide/testing.md).
