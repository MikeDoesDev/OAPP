# Hosting plan: Heroku on the GitHub Student credit (saved for later)

Target: one Heroku app running the Docker image from the private repo MikeDoesDev/dashbOArd (`main`), plus one Heroku Postgres database, paid entirely by the GitHub Student Developer Pack credit of **$13/month for 24 months**.

Prices below were checked on 2026-11-12 from Heroku's pricing/billing docs and third-party summaries; confirm on heroku.com/pricing at signup and update this file if they changed.

## The budget, and the only allowed setup

| Item | Plan | Price | Why |
|---|---|---|---|
| Web dyno (the app) | **Basic**, exactly 1 | $7/month (billed per second, never more than $7) | Always on: no ~1 minute wake-up when the first member scans a QR code. Eco ($5) sleeps after 30 idle minutes, so it is not used. |
| Database | **Heroku Postgres Essential-0** | $5/month | 1 GB storage, 20 connections, no row limit. |
| **Total** | | **$12/month** | **$1 under the $13 credit. Nothing else is allowed.** |

### Never allowed (each one would push the bill over $13)
- A second app of any kind (staging, test, "just trying something"). The credit covers the whole account, not one app.
- More than one dyno, a `worker` dyno, or any dyno size other than Basic (Standard-1X is ~$25).
- Any database plan other than Essential-0 (Essential-1 is ~$9: $7 + $9 = $16).
- Any add-on at all (logging, email, Redis/Key-Value, monitoring). Third-party add-ons are not covered by the credit; Heroku's own Key-Value Store would also break the budget. The app is built to need none: sessions are stored in Postgres, backups use our own script.
- Pipelines with Review Apps (each review app is another billed app) and Heroku CI.
- Clicking any "Upgrade" or "Scale" prompt in the dashboard.

## Guardrails that keep it under the limit

Heroku has no spending cap or billing alert (none found in its billing docs), so these replace one:

1. **The code can only run one kind of process.** `heroku.yml` defines only `web`. There is no worker to accidentally scale.
2. **The cost check refuses anything over budget.** `scripts/heroku-cost-check.ps1` lists every app, dyno and add-on on the account, prices them, and **fails if the monthly total is over $12** or if it sees anything it doesn't recognize. Run it after setup, after any change on Heroku, and on the first of each month.
3. **Limits that are hit cost nothing.** Billing is per second and capped at each plan's monthly price, so restarts and redeploys never add charges. If the database ever passes 1 GB, Heroku emails a warning and gives 7 days, then blocks new writes; it does not bill more. (Photos are ~200-300 KB each, so this is thousands of photos away. `heroku pg:info` shows the size.)
4. **Monthly two-minute check.** Billing page (dashboard.heroku.com/account/billing): confirm "Platform credits" covered everything and $0 was charged. Then run the cost check.
5. **The end date.** Credit runs 24 months from when it was claimed. Calendar reminder at **month 23**: decide to pay ~$12/month, move the app, or shut it down (`heroku apps:destroy`) before the credit ends. Unused credit does not roll over, so there is nothing to save up.

## 1. Code prep (Claude, about one session, no accounts needed): done 23 Nov 2026 on `feature/hosting-prep`; commands in [`deploy-heroku.md`](../guide/deploy-heroku.md)
- **Dockerfile + `heroku.yml`** (container stack): builds frontend + backend into one image; only a `web` process.
- **Heroku runtime config:** listen on `$PORT` at `0.0.0.0`; `FORWARD_HEADERS_STRATEGY=framework` (Heroku's router sends HTTPS info in headers; needed for Google sign-in redirects and real client IPs in rate limits); `COOKIE_SECURE=true`; JVM sized for the Basic dyno's 512 MB.
- **Database URL:** Heroku provides `DATABASE_URL` as `postgres://user:pass@host:port/db`; convert it to JDBC at startup with SSL required. Connection pool capped at **5** (Essential-0 allows 20; leaves room for backups, `heroku pg:psql` and restarts overlapping).
- **Sessions in Postgres (Spring Session JDBC):** Heroku restarts every dyno at least once every 24 hours and on every deploy; in-memory sign-ins would sign everyone out daily. Storing sessions in the existing database costs nothing (a Redis add-on would break the budget).
- **First-officer bootstrap:** `INITIAL_OFFICER_EMAIL` adds the first officer on first start (a new database has no roster), then does nothing on later starts.
- **`scripts/heroku-cost-check.ps1`** (already written and tested with sample data) and a deploy guide.
- Already done (launch-readiness pass, 2026-11-12): rate limits, security headers, polling, check-in pool fix, backups, roster import. See `docs/launch-readiness.md`.

## 2. Your account steps (30-45 minutes)
1. **Claim the credit:** GitHub Student Developer Pack -> Heroku offer. Add a card when asked (required; it is only charged for usage above $13, which the guardrails prevent).
2. **Install the Heroku CLI** (`winget install Heroku.HerokuCLI`), then `heroku login`.
3. **Create exactly one app** (pick the name; it becomes `<name>.herokuapp.com` unless a custom domain is added later):
   ```
   heroku create <name> --stack container
   heroku addons:create heroku-postgresql:essential-0 -a <name>
   ```
4. **Google Cloud console** (same project as local sign-in): add redirect URI `https://<name>.herokuapp.com/login/oauth2/code/google`. On the consent screen add a support email and a privacy policy link, then publish (otherwise members see a "testing" warning).
5. **Settings** (Claude's deploy guide gives the exact command): Google client ID/secret, `PUBLIC_URL`, `INITIAL_OFFICER_EMAIL`, `FORWARD_HEADERS_STRATEGY=framework`, `COOKIE_SECURE=true`, `SERVER_ADDRESS=0.0.0.0`.
6. **Connect GitHub** (Deploy tab -> GitHub -> dashbOArd -> enable automatic deploys from `main`). Do **not** create a pipeline or enable Review Apps.

## 3. First deploy and launch (together, about an hour)
1. Deploy; Flyway creates the schema on first start.
2. **Lock the dyno:** `heroku ps:type web=basic -a <name>` and `heroku ps:scale web=1 -a <name>`.
3. **Run the cost check**: it must print the $12 total and PASS.
4. Sign in on a phone; set semester dates; create a test event; QR check-in; excuse request; point request; Add to Home Screen.
5. First backup + restore check: `scripts\backup.ps1 -DatabaseUrl <URL from heroku config:get DATABASE_URL>` then `scripts\restore-check.ps1`.
6. Pilot with ~10 members for the rest of fall; everyone in spring.

After setup, pushing to `main` redeploys automatically. Releases also restart the dyno; with sessions in Postgres nobody is signed out.

## Ongoing
- **Monthly (1st):** billing page shows $0 charged; `scripts\heroku-cost-check.ps1` passes; `heroku pg:info` storage well under 1 GB.
- **Before any deploy with a new migration, and weekly once members use it:** `scripts\backup.ps1 -DatabaseUrl ...` (see `docs/backup-restore.md`).
- **Month 23:** the decision in guardrail 5.
