# Deploying to Heroku (prepared, not in use)

> **Status: prepared, not in use.** The live app runs on Render and Supabase ([deploy-render.md](deploy-render.md)).
> Everything here is ready for the day the GitHub Student credit is used: the code needs no changes. The original
> plan, with its price research, is archived in [hosting-plan.md](../archive/hosting-plan.md).

The setup: one Heroku app on the container stack, one Basic web dyno and one Heroku Postgres Essential-0 database,
$12 a month, paid by the GitHub Student credit of $13 a month for 24 months.

## The budget, and the only allowed setup

| Item | Plan | Price | Why |
|---|---|---|---|
| Web dyno (the app) | **Basic**, exactly 1 | $7/month (billed per second, never more than $7) | Always on: no wake-up wait when the first member scans a QR code. Eco ($5) sleeps after 30 idle minutes |
| Database | **Heroku Postgres Essential-0** | $5/month | 1 GB storage, 20 connections |
| **Total** | | **$12/month** | **$1 under the $13 credit. Nothing else is allowed.** |

Never allowed, because each one pushes the bill over $13: a second app of any kind, more than one dyno or a worker,
any dyno size other than Basic, any database plan other than Essential-0, any add-on, pipelines with Review Apps,
Heroku CI, or any "Upgrade" or "Scale" prompt in the dashboard. Heroku has no spending cap, so the guardrails are:
`heroku.yml` defines only `web`; `scripts/heroku-cost-check.ps1` fails if the monthly total is over $12 or it sees
anything it doesn't recognize; and a monthly check of the billing page. Prices were checked on 12 November 2026;
confirm them at signup.

This page is what to type.

Replace `<app>` with the app name you choose; it becomes `https://<app>.herokuapp.com`. Never paste a password, client secret or database address into this file, a chat or a commit.

## What the code already does

| Need on Heroku | How it's handled |
|---|---|
| One image with the screens and the server | `Dockerfile`: builds the screens, packages the server, runs Java as a non-root user |
| Only a web process | `heroku.yml` defines `web` and nothing else |
| Heroku picks the port | the server listens on `$PORT`, on every interface (`SERVER_ADDRESS=0.0.0.0` is set in the image) |
| HTTPS sits in Heroku's router | the image sets `FORWARD_HEADERS_STRATEGY=framework` and `COOKIE_SECURE=true` |
| Heroku gives `DATABASE_URL=postgres://…` | converted to JDBC at startup with SSL required and a 5-connection pool (`HostedDatabase.java`) |
| Heroku restarts the dyno daily and on every deploy | sign-ins are stored in Postgres (Spring Session, table from migration V28), so nobody is signed out |
| A new database has no roster | `INITIAL_OFFICER_EMAIL` adds that Google account as the first officer, once (`InitialOfficer.java`) |
| 512 MB of memory | about 300 MB of heap, a small collector, capped caches; it exits cleanly if it ever runs out, and Heroku restarts it |

**Checked locally on 23 Nov 2026** (the migrations then went up to V28; today a new database gets V1 to V43). The image was built from this Dockerfile and run as Heroku runs it: a `postgres://` address to a throwaway Postgres, `PORT=9090`, a 512 MB memory cap and `INITIAL_OFFICER_EMAIL` set.

- **Startup:** it started in 7.4 seconds, applied V1–V28, added the first officer once, and used about 207 MB.
- **Pages and sign-in:** pages loaded, `/api/me` asked for sign-in, and the Google redirect set a `Secure`, `HttpOnly` session cookie.
- **Behind a proxy:** with Heroku-style forwarded headers, Google's return address came out as `https://<host>/login/oauth2/code/google`.
- **Restart:** an existing sign-in was kept.

A real Google sign-in on Heroku remains to be checked at the first deploy.

## 1. One-time account setup

1. Claim the Heroku offer in the GitHub Student Developer Pack and add a card when asked.
2. Install the CLI and sign in:
   ```powershell
   winget install Heroku.HerokuCLI
   ```
   ```powershell
   heroku login
   ```
3. Create exactly one app and its database:
   ```powershell
   heroku create <app> --stack container
   ```
   ```powershell
   heroku addons:create heroku-postgresql:essential-0 -a <app>
   ```
   Heroku sets `DATABASE_URL` on the app by itself. Don't copy it anywhere.

## 2. Google sign-in

In the Google Cloud console, same project as local sign-in (Google Auth Platform):

1. **Clients** → the web client → **Authorized redirect URIs** → add `https://<app>.herokuapp.com/login/oauth2/code/google`.
2. **Branding:** add a support email and a privacy policy link.
3. **Audience:** while piloting, keep **Testing** and add each pilot's Gmail under **Test users** (up to 100). At launch, **Publish app**.

## 3. App settings

Set these from your own terminal. Type the client ID and secret yourself; they are not stored anywhere in the repository.

```powershell
heroku config:set -a <app> PUBLIC_URL=https://<app>.herokuapp.com INITIAL_OFFICER_EMAIL=<your Google address>
```
```powershell
heroku config:set -a <app> GOOGLE_CLIENT_ID=<client id> GOOGLE_CLIENT_SECRET=<client secret>
```

Check with `heroku config -a <app>`: it should list `DATABASE_URL`, `PUBLIC_URL`, `INITIAL_OFFICER_EMAIL`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Nothing else is needed. The port, address, forwarded headers, secure cookies and memory are built into the image.

## 4. First deploy

1. Connect GitHub: dashboard → app → **Deploy** → GitHub → `MikeDoesDev/OAPP` → enable **automatic deploys** from `main`. Don't create a pipeline or turn on Review Apps.
2. Deploy `main` once with **Deploy Branch** on the same page. The first build takes several minutes. Flyway creates every table on first start.
3. Lock the dyno to the budget:
   ```powershell
   heroku ps:type web=basic -a <app>
   ```
   ```powershell
   heroku ps:scale web=1 -a <app>
   ```
4. Run the cost check. It must print a $12 total and PASS:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\heroku-cost-check.ps1
   ```
5. Watch the start: `heroku logs --tail -a <app>`. Look for `Added the first officer from INITIAL_OFFICER_EMAIL.` and `Started OrgPointsApplication`.

## 5. First sign-in and checks

1. Open `https://<app>.herokuapp.com` and sign in with the `INITIAL_OFFICER_EMAIL` account. Use **Make me Admin**, then give officers their positions.
2. Officer Portal → Semester: create the current semester. Roster: import or add members. Settings: connect the calendar sync with the secret iCal address.
3. On a phone: sign in, scan a test event's QR code, add the app to the home screen, upload and crop a profile photo.
4. Deploy again (or run `heroku restart -a <app>`). You should still be signed in afterwards, because sign-ins are stored in Postgres.
5. First backup and restore check. Run it from your terminal so the address stays on your machine:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\backup.ps1 -DatabaseUrl (heroku config:get DATABASE_URL -a <app>)
   ```
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1
   ```

## Ongoing

- Pushing to `main` redeploys automatically. Tick **Wait for CI to pass before deploy** next to automatic deploys, so Heroku, like Render today, deploys only after CI is green. Back up first whenever the change adds a migration.
- Month 23 of the credit: decide to pay about $12 a month, move the app, or shut it down before the credit ends.
- Monthly: billing shows $0 charged, the cost check passes, and `heroku pg:info -a <app>` stays well under 1 GB.
- If a deploy fails to start, `heroku logs --tail -a <app>` shows why. `heroku releases:rollback -a <app>` returns to the previous release; it doesn't undo database migrations, which is why backups come first.
