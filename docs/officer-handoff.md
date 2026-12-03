# Officer handoff and running the app year to year

This page is for whoever runs dashbOArd after the current officers. It covers what to do each semester and each May,
who owns which account, and how to recover when something breaks. Part of `docs/product-plan.md` §10 (Phase 5).

## Accounts (decision D8)

One Army has a shared Google account. These services should be owned by it, with the current Admin and President as
members and the original developer as a collaborator:

| Service | What it does | Who should own it |
|---|---|---|
| GitHub (`MikeDoesDev/dashbOArd`) | The code | One Army account as owner; officers as collaborators |
| Render (`one-army-points`) | Runs the app | One Army account |
| Supabase (project "Dash") | The database | One Army account |
| Google Cloud (`point-tracker-514321`) | Google sign-in | One Army account as owner |
| Slack | "Discuss in Slack" links only; nothing is posted | The org's workspace admins |

Write down who holds each account role in a private officer document, never in this repository. **Never put
passwords or keys in this repository or in Slack.**

## Settings the server reads (names only)

| Name | What it's for |
|---|---|
| `DATABASE_URL` (or `DATABASE_USER` and `DATABASE_PASSWORD`), `DATABASE_POOL_SIZE` | The database |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `PUBLIC_URL` | The address used in links and QR codes |
| `INITIAL_OFFICER_EMAIL` | Makes this person the first officer on an empty database; also the way back in if no Admin is left |
| `PORT`, `SERVER_ADDRESS`, `FORWARD_HEADERS_STRATEGY`, `COOKIE_SECURE`, `JAVA_TOOL_OPTIONS` | Server plumbing (already set in `render.yaml`) |
| `INVITE_LINK_KEY`, `INVITE_LINK_KEY_PREVIOUS` | Optional. Signs invitation links; without them the server keeps its own key in the database |

## Every semester

**Setting it up** (Officer Portal → Semester):
1. Start the semester with its first and last day. Copy the Gladiator Dash activities if they carry over.
2. Check Admin → Settings, especially late check-in credit and point requirements.
3. Connect or check the Google Calendar sync in Officer Portal, using the calendar's *secret* address (the public one
   leaves private events out).
4. Give points to the events that earn them (Events → "Calendar only" → Assign points).
5. Make group invitation links for recruitment, with an end date (Roster → Invitations).
6. Make sure each Leadership group has its members (My Group → Leadership Portal).

**Closing it** (after the last event):
1. Decide any waiting point requests and excused absences. After closing, they can't change.
2. Export member points if you keep records outside the app (Members → Export).
3. Close the semester (Admin only). Closing locks its results; an Admin can reopen it to correct a mistake.

## Every May (elections)

1. **Hand over positions** (Admin → Roles): give the new officers their positions first, then remove the outgoing
   officers'. Hand over Admin last; the app won't let the last Admin leave until someone else is Admin.
2. **Responsibilities end on May 31.** Head CCA, Class Candidate Advisors and the GD role stop working that day. Give
   them again to the new people (Roles → Responsibilities). The new Head CCA appoints advisors and assigns members.
3. **Graduates** (Roster → Graduates): confirm everyone whose graduation month has passed. They become alumni: off
   the active roster, history kept, and still able to sign in to People and their own profile. Officers with
   positions are refused until step 1 is done.
4. **Account handover:** add the new Admin to the One Army Google account and the services above. Remove people who
   are leaving.
5. Back up the database (below) and check that the backup restores.

## Backups

See `docs/backup-restore.md`. Before any deploy that adds a migration, back up the **hosted** database. The
backup's header must say `dbname: postgres` (Supabase), not `orgpoints` (a local copy):

```
powershell -ExecutionPolicy Bypass -File scripts\backup.ps1 -DatabaseUrl "<Supabase Session pooler URI>"
```

Supabase's free plan pauses a project after a week with no use. If the site stops loading after a break, open the
Supabase dashboard and restore the project.

## When something goes wrong

| Problem | What to check |
|---|---|
| No Admin left | While nobody is Admin, every officer gets the Admin tools; one of them uses **Make me Admin** (Roles). |
| No officers left at all | Set `INITIAL_OFFICER_EMAIL` on Render to a trusted member's Google email and redeploy. It only acts when there are no active officers; that person then makes themselves Admin. |
| "Check-in isn't open" | The event's check-in window (Edit event). Check-in can open up to a day before the event itself. |
| The first scan at an event takes a minute | The free Render plan sleeps when unused. Open the site a few minutes before check-in opens, or pay for an always-on plan (decision D9). |
| "This check-in link is unavailable" | Someone replaced the event's link. Use Show link and QR again; old printed QR codes stop working on purpose. |
| An invitation link "was replaced" or "reached its member limit" | Roster → Invitations: copy the current link, or make a new one with a higher limit. |
| A leaked invitation link | Replace link (or Revoke) on that invitation. If the signing key itself leaked, set a new `INVITE_LINK_KEY`; every link must then be replaced. |
| A member says their points are wrong | Their Progress page → "Where these came from" lists every record behind the total. Officers correct points from Members. |
| An alumnus wants their details removed | They can clear their own work details and contact email on Me. To remove an account completely, an Admin deactivates it; attendance history stays for the org's records. |

## Where decisions are written down

`docs/decisions.md` lists every organizational decision with its date. Add new ones there. The plan and release notes
(`docs/product-plan.md`, `docs/phase-*-release.md`) explain what was built and why.
