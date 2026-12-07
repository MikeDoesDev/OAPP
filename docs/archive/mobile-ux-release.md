# Mobile UX: easy to open, easy to use (November 2026)

These are items 1–15 of `docs/mobile-ux-plan.md`, on branch `feature/phase-0-audit` after Phases 2–5. They follow
decisions U1–U8 in that plan. Pushed to GitHub on `feature/phase-0-audit`; not deployed yet (see "Deploying").

## What changed

| Item | What members see | How to check it locally |
|---|---|---|
| **1. Stay signed in** | "Keep me signed in on this device" on the sign-in screen, ticked by default. A kept sign-in lasts 30 days and renews each day it's used, so closing the phone app no longer signs you out. Unticked, it's the old short session for shared computers. | Sign in with the box ticked, close the browser fully, reopen: still signed in. Officers change the length under **Officer Portal → Admin → Settings → Sign-in** (7, 30 or 90 days). |
| **2. Progress cards and green for done** | "Where these came from" is gone. **Each category card is the button** and opens its breakdown. Done is green everywhere (bars, requirement bars, Gladiator Dash, Complete badges), always with the word too. | Tap any category card on Progress. |
| **3. Events views** | **Day, 3 Days, Week and Month**, plus the list. **Week is the default**, and the app remembers your last choice. Hours run down the side, the current time is a red line, all-day events sit at the top, and you can swipe or use the arrows. | Open Events. Try each view, swipe, tap an event block. |
| **4. Group feed** | **My Group → Activity** has a "Say something to your group" box. Posts sit alongside goal activity, newest first, and appear for the rest of the group within about 15 seconds. Five reactions (👍 ❤️ 🔥 💪 😂); tap one to add or remove yours. A short line under the post says who reacted. Authors edit or delete their own posts. **New posts put a small yellow dot on the Group tab** (and in the sidebar), with a count on Activity; opening Activity clears it on every device. | Post, react, edit and delete on Activity. A second signed-in member of the same group sees the post, and a dot on their Group tab until they open Activity. |
| **5. Tappable means tappable** | Leadership Portal groups open a sheet with each member's profile and "Move to…". Challenge standings are a plain ranked list (they no longer look like buttons). The Gladiator Dash card opens what each part means; its pending marks no longer look like checkboxes. Names in group activity open profiles. | Leadership Portal → Groups; Progress → Gladiator Dash. |
| **7. Group tabs fit** | Goals · Activity · Challenges fit one row on a phone. **My month** moved into the "My goals" header. | Open My Group on a phone-sized window. |
| **8. Pressed states** | Every button, tab, chip, row and card presses in slightly and darkens when tapped (darkens only, with Reduce Motion on). | Tap things on a phone. |
| **9. 44 px tap targets** | Everything you tap on the main screens is at least 44 × 44 px on a phone. Names in a sentence and your phone number keep their look but get a bigger invisible hit area. | Automatic: `e2e/tap-targets.spec.ts` checks 16 screens at 375 px. |
| **10. Shorter Progress** | Scoreboard and "Needs your attention" first. **Requirements** and **Next chances** are one line each ("1 of 2 met · next: Semi Formal, Dec 5"; "+2 Leadership Workshop II, Dec 9") and open on tap. **Gladiator Dash** is one line; the card opens the details. "Missing points?" is one **My attendance** row. | Open Progress on a phone. |
| **11. Shorter Me** | Profile · Work · Settings · Account. **Work** folds for current members (open for alumni, for whom it's the main thing). **Settings** holds notifications, calendar sync, install and appearance. Sign out stays visible. | Open Me. |
| **6. Sunset palette** | Warm neutrals instead of blue everywhere: a cream page and licorice text (licorice-brown in dark mode). **Delft Blue** for the scoreboard, selected tabs and links; **Earth Yellow** for the main button and the "on pace" tick; **Persian Orange** for "needs attention" edges; **Taupe Gray** for lines and icons. Done stays sage green, never yellow. Brass is gone. | Open `docs/design/sunset-demo/index.html`, then compare `docs/design/palette-review/` (blue above, sunset below; light and dark; phone and desktop). |

## Items 12–15 (added 1 Dec)

| Item | What members see | How to check it locally |
|---|---|---|
| **12. Never a blank screen** | The app's outline appears before anything loads. If the server is asleep (free host), after 4 seconds: "Waking up the server. After a quiet stretch this can take up to a minute." Once the app has been opened, reopening it draws the app straight away even with no signal; a small service worker keeps the app's own files (never member data, never anything from `/api`). | After `scripts\restart.ps1`, open the app, stop the server with Ctrl+C, reload: the app still draws itself. |
| **13. Search** | **Events → List** has a search box (name, category or place) that shows every match. **People** remembers your filters on this device (not the search text). | Search on Events; set a People filter and reload. |
| **14. Install and permissions** | The "Add to Home Screen" suggestion waits until someone comes back on a later day. The app never asks for the camera, location or notifications. | First visit: no suggestion. |
| **15. 200% text** | Phones enlarge text by zooming, so 200% on a phone lays out at about 188 px. Progress, Events, Group, People and Me fit with no sideways scroll; rows stack, and the tab bar shows icons only (names stay for screen readers). | Phone view in the browser, then Ctrl and + a few times. |

## Decisions made while building

- **Palette, U7 (changed 30 Nov):** you first chose a six-step blue, which went in. After seeing it you chose a
  warmer, more neutral sunset palette (Delft Blue `#353b56`, Taupe Gray `#7d7585`, Earth Yellow `#fbb45e`, Persian
  Orange `#c99379`, Licorice `#251211`), which replaced it. U8 (the blue's missing fifth swatch) no longer applies.
- **Contrast adjustments:** Taupe Gray is 4.4:1 on white, just under the 4.5:1 minimum, so small grey text uses a
  deeper taupe `#5f5868` (6.5:1) and Taupe stays for lines and icons. Persian Orange (2.7:1) is only ever an edge
  or shape; its text uses `#8a5236` (5.4:1). Earth Yellow buttons always carry licorice text (10:1).
- **Reactions are on posts only.** Goal updates and comments keep their existing ❤️ cheer, so nothing about them
  changes. The plan had all three sharing the five reactions; that can follow if people want it.
- **My month** became a button rather than a fourth tab (the plan offered either).
- **Brass is gone completely.** "On pace" is an Earth Yellow tick on the scoreboard; "waiting" and "needs attention"
  edges are Persian Orange; your avatar ring, pinned documents and the current getting-started step use Earth Yellow.

## Database changes: back up first

| Version | What it adds |
|---|---|
| V36 | `group_posts` and `group_post_reactions` (the five reactions are enforced by the database) |
| V37 | `group_post_reads`: when each member last opened Activity, for the unread dot |

Item 1 adds no tables: kept sign-ins use the session table that already exists. One new setting,
`session.kept_days`, uses its default (30 days) until an officer changes it.

V36 and V37 are additive. Before deploying, back up **Supabase** (the backup header must say `dbname: postgres`), and note
that V32–V35 from Phases 2–5 go out at the same time.

## Deploying (when you're ready)

Render deploys `feature/hosting-prep`; this work is on `feature/phase-0-audit`, which is a straight continuation of it
(nothing to merge). Six database changes (V32–V37) run on Supabase when the new version starts, so back up first.

1. **Back up Supabase.** Docker Desktop must be running. Use the Session pooler address from Supabase and type it
   yourself:
   `powershell -ExecutionPolicy Bypass -File scripts\backup.ps1 -DatabaseUrl "<your Supabase address>"`
   Check the backup's header says `dbname: postgres`.
2. **Check the backup reads back:** `powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1`
3. **Deploy:** tell Claude "deploy it" (it fast-forwards `feature/hosting-prep` to this branch and pushes; Render
   builds automatically), or run `git push origin feature/phase-0-audit:feature/hosting-prep` yourself.
4. **After it's live:** open https://one-army-points.onrender.com/api/health (should say UP), sign in, and try the
   phone pilot checklist in `docs/phase-1-release.md`.

No new Render environment variables are needed.

## Not in this release

- **Photos in posts** (U3: not at first).
- **VoiceOver** on a real iPhone (item 15): not run; it needs a phone. Try the five main screens with VoiceOver on.
- **Events at 200% text** still has a 2 px sideways wobble (no content is cut off).
- **Officer screens** weren't part of the 44 px sweep; most officer work happens on a laptop.
- **Real phones on the hosted site:** not run. The phone pilot checklist in `docs/phase-1-release.md` covers it.

## Tests run

| Kind | Result |
|---|---|
| Backend: `KeepSignedInTest`, `GroupPostsTest` (3, including unread) new | Passed |
| Backend full suite (photo suites skipped as usual), 1 Dec, all items 1–15 | 205 tests in 30 classes: 0 failures, 2 skipped (by design) |
| Browser new: keep-signed-in, points-ledger, tappable, calendar-views, group-feed (5, including the unread dot), tap-targets, short-screens (2), events-search, text-200, slow-start note | Passed |
| Accessibility sweeps (every screen, light and dark, desktop and phone, including folded sections opened) | Passed: 0 violations, including colour contrast |
| Browser full suite (desktop and simulated iPhone), 1 Dec, all items 1–15 | 374 passed, 0 failed, 18 skipped (desktop-only or phone-only cases) |
| Service worker against a real production build (`e2e/offline-shell.config.ts`) | Passed: the app draws itself offline, and nothing from `/api` is kept |
| Two test fixtures had dates that ran out on 1 Dec (a check-in window that closed today; a check-in token the demo data doesn't have) | Fixed in the tests; the app was right |
| Palette screenshots (blue vs sunset; light and dark, phone and desktop) | Checked, in `docs/design/palette-review/` |
| Real phones, hosted site | Not run |
