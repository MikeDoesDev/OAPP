# Hosting plan (saved for later)

Target: Render web service + Render Postgres, deployed from the private GitHub repo MikeDoesDev/dashbOArd (`main`). Roughly $13/month (Starter web service ~$7 + Postgres Basic-256MB ~$6; third-party figures, confirm on render.com/pricing). Avoid the free web tier: it sleeps and takes ~1 minute to wake, which breaks QR check-in at events.

## 1. Code prep (Claude, about one session, no accounts needed)
- Dockerfile: build frontend + backend into one image.
- Hosting config: bind to Render's PORT with SERVER_ADDRESS=0.0.0.0, FORWARD_HEADERS_STRATEGY=framework (https redirects + real client IPs for rate limits), COOKIE_SECURE=true, JVM sized for 512 MB.
- First-officer bootstrap: a setting (e.g. INITIAL_OFFICER_EMAIL) that adds the first officer on first start, since a fresh database has no roster.
- Launch fixes: DONE 2026-11-12 (rate limits, polling, security headers, check-in pool fix, backups, roster import). See docs/launch-readiness.md.
- render.yaml blueprint and a step-by-step deploy guide.

## 2. Accounts (you, 30-45 minutes)
1. Render: sign up with GitHub, add billing, grant access to dashbOArd.
2. Postgres Basic-256MB, region Ohio (closest to Texas).
3. Web service from dashbOArd, Docker, Starter plan. Address like `<name>.onrender.com`.
4. Google Cloud console (same project as local sign-in): add redirect URI `https://<render-address>/login/oauth2/code/google`; on the consent screen add a support email and privacy policy link, then publish (otherwise members see a "testing" warning).
5. Copy settings into Render: Google client ID/secret, database details, first-officer email, public URL. The deploy guide will list each.

## 3. Launch (together, about an hour)
1. Deploy; Flyway creates the schema on first start.
2. Sign in on a phone, set semester dates, create a test event.
3. Test QR check-in, an excuse request, a point request, Add to Home Screen.
4. Pilot with ~10 members for the rest of fall; everyone in spring.

After setup, pushing to `main` redeploys automatically. Optional custom domain ~$12/year.
