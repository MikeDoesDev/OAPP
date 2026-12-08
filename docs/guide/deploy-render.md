# Deploying free: Render + Supabase

**This is how the app runs today.** The live app is on **Render's free web service** and the data lives in a **Supabase free database**. Render deploys `main` automatically **after CI passes**: once the five GitHub checks on a push to `main` are green, it goes live in about 10 minutes (`autoDeployTrigger: checksPass` in `render.yaml`, and Render → Settings → Auto-Deploy: "After CI checks pass"). A red build never deploys. Every merge is still a deploy (see the deploy checklist in `docs/delivery-plan.md`). This page is how it was set up and how to live with it. It costs $0. It uses the same Docker image as the Heroku setup ([`deploy-heroku.md`](deploy-heroku.md), prepared but not in use), so moving to a paid plan or to Heroku later only means pointing at the same image somewhere else.

Never paste a password, client secret or database address into this file, a chat or a commit. Type them only into Render's and Supabase's own pages.

## What free means here

| | Limit | What it means for One Army |
|---|---|---|
| Render free web service | **Sleeps after 15 minutes without visitors**; the next visit waits about a minute (longer for Java on the free plan's small CPU). 512 MB of memory. 750 free hours a month. | Open the app **2–3 minutes before an event** so the first person scanning the QR code doesn't wait. Sign-ins survive sleep and redeploys (they're stored in the database). |
| Supabase free database | **500 MB.** **Pauses after a week without activity.** No automatic backups. | Plenty for a pilot (photos are about 200–300 KB each). After a long break, an officer may need to press **Restore** (below). Back up with our script. |

The app makes up for the sleep: two minutes after it wakes, it runs a missed Google Calendar sync (if the last one is over 6 hours old) and the optional photo clean-up.

When the pilot is over, switching the same Render service to **Starter ($7/month)** removes the sleep. Nothing else changes.

## 1. Supabase: the database (about 10 minutes)

1. Sign up at supabase.com and create a **New project**. Choose region **East US (Ohio)**, close to Render's Ohio region. Let Supabase generate the database password and save it in your password manager.
2. **Turn off the Data API.** The app talks to the database directly and doesn't use Supabase's automatic web API. Turned on, that API would expose the app's tables to anyone holding the project's public key. In **Project Settings → Data API**, turn off **Enable Data API**. The security advisor should then stop warning about tables without row-level security.
3. Get the connection address: **Connect** (top of the project) → **Session pooler** → copy the URI. It looks like `postgresql://postgres.<project>:[YOUR-PASSWORD]@aws-0-us-east-2.pooler.supabase.com:5432/postgres`.
   - Use the **Session pooler** (port 5432), not the direct connection (which Render can't reach) or the transaction pooler (port 6543).
   - Replace `[YOUR-PASSWORD]` with the password. If it contains characters such as `@`, `:` or `/`, they must be URL-encoded (`%40`, `%3A`, `%2F`). The app decodes them.
   - Keep this address only in your password manager and in Render.

The app creates every table itself on first start (Flyway). Don't create tables in Supabase by hand.

## 2. Google sign-in

In the Google Cloud console (Google Auth Platform), in the same project as local sign-in:

1. **Clients** → web client → **Authorized redirect URIs**: add `https://<service>.onrender.com/login/oauth2/code/google`. `<service>` is the name Render shows after step 3. The blueprint asks for `one-army-points`; Render adds a suffix if that name is taken.
2. While piloting, keep **Testing** and add each pilot's Gmail under **Audience → Test users**.

## 3. Render: the app (about 15 minutes, plus a first build of about 10)

1. Sign up at render.com with your GitHub account and give it access to `MikeDoesDev/OAPP`.
2. **New → Blueprint** → choose the repository and the **branch** to deploy: **`main`**. (The pilot deployed
   `feature/hosting-prep` until 3 December 2026; the live service now deploys `main` once CI passes. Do new work on a branch and merge it only when it's ready to
   ship.) Render reads [`render.yaml`](../../render.yaml): one free web service called `one-army-points`, built from the Dockerfile, which redeploys automatically when that branch changes and its CI checks pass. In the service's **Settings → Auto-Deploy**, choose **After CI checks pass**.
3. Render asks for the five settings the file leaves blank (every setting the server reads is listed in [architecture.md](architecture.md#environment-variables-names-only)):
   | Setting | Value |
   |---|---|
   | `DATABASE_URL` | the Supabase Session pooler URI from step 1 |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from the Google Cloud console |
   | `INITIAL_OFFICER_EMAIL` | your Google address: you become the first officer |
   | `PUBLIC_URL` | `https://<service>.onrender.com` (correct it after the first deploy if Render picked a different name) |
4. **Apply.** The first build takes about 10 minutes. In **Logs**, look for these lines:
   - `Successfully applied 42 migrations` on a new, empty database (V1 to V43; there is no V14). Later deploys that add a migration show `Successfully applied 1 migration`.
   - `Added the first officer from INITIAL_OFFICER_EMAIL.`
   - `Started OrgPointsApplication`
5. If Render changed the name, fix `PUBLIC_URL` and the Google redirect URI to match. Saving the setting redeploys.

## 4. First sign-in

1. Open `https://<service>.onrender.com` and sign in with the `INITIAL_OFFICER_EMAIL` account. Use **Make me Admin**, then give officers their positions.
2. **Officer Portal → Settings → Storage: set the database size limit to 500 MB** (the Supabase free size), so the storage meter warns in time.
3. Create the semester, add or import the roster, connect the calendar sync, and add pilots' emails to the roster and to Google's test users.
4. On a phone: open the link in Safari → **Share → Add to Home Screen**. It opens full screen like an app. Try a QR check-in and a profile photo.

## Living with the free plan

- **Keep it awake with a free uptime monitor (set up 7 Dec 2026):** an UptimeRobot (free) HTTP(s) monitor on
  `https://<your-app>.onrender.com/api/health/database`, every 5 minutes, alerts to your email. Render never sleeps
  (one service running all month uses about 720–744 of the 750 free hours, so keep it the only free service on the
  account), and the one-query check counts as database activity, so Supabase doesn't pause over a quiet week. A
  **Down** alert means the app or the database is unreachable; the first check after setting it up may say Down while
  the app wakes. Keep Render's own health check on `/api/health`, which never touches the database, so a paused
  database can't make Render restart the app in a loop.
- **Before every event (without a monitor):** an officer opens the app 2–3 minutes early. Once it has loaded, everyone's scans are instant.
- **"Database" errors after a long break** mean Supabase paused the project. In the Supabase dashboard, open the project and press **Restore** (or **Resume**). It takes a few minutes and keeps all data. Supabase only allows restoring a paused free project for a limited time, so don't leave it paused for months.
- **Backups (weekly, and before any deploy with a new migration). Supabase free makes none for you.** From your own terminal, with Docker Desktop running:
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\backup.ps1 -DatabaseUrl "<Supabase URI>"
  ```
  Type the address into your own terminal; don't save it in a file. Check that the backup's header says
  `dbname: postgres` (a local backup says `orgpoints`). `scripts\restore-check.ps1` is for local backups only: it
  compares row counts with the local database, and Supabase dumps carry a `pg_attver` column option plain Postgres
  refuses. To check a Supabase dump, turn it into SQL with `pg_restore -n public -f`, drop the lines containing
  `SET (pg_attver=`, and load that into a throwaway database.
- **Deploys:** a push or merge to `main` redeploys automatically once CI passes (about 10 minutes on the free plan after the checks). If CI fails, nothing deploys. Nobody is signed out.

## When to leave the free plan

| Sign | Change | Cost |
|---|---|---|
| Waiting at check-in bothers people | Render service → **Starter** | $7/month |
| The storage meter passes ~80% | Turn on photo clean-up in Settings, or move the database (Supabase Pro, or Heroku Postgres) | $0 / $25 / $5 |
| The GitHub Student credit is back | Move to Heroku with [`deploy-heroku.md`](deploy-heroku.md); same image, and the data comes over with a backup and restore | $0 for 24 months |
