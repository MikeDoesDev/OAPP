# Phase 1: release notes and phone pilot (November 2026)

The branch is `feature/phase-0-audit`, based on `feature/hosting-prep`. It holds Phase 0 and Phase 1 of
`docs/product-plan.md`. Nothing is pushed or deployed yet.

## What changed

| Area | Members see | Officers see |
|---|---|---|
| Event check-in links | Nothing new | **Show link and QR** shows the same link every time, and when check-in is open. **Download QR** is named after the event. **Replace link** turns off the old link and every printed QR code (D11). The QR image is fetched by event id, and only by officers who can run that event. |
| Invitations | Invitation links survive Google sign-in | Each invitation shows its state (active, expired, revoked, used or full), who's joined and who's waiting. Roster officers can **Copy link** any time and **Replace link**. Personal invitations last 14 days. Group links run to an end date and count approved members only, with at most 50 requests waiting (D3). Links made before this release still work but can only be replaced, not copied. |
| Event time | The calendar, the event page, Add to calendar and the calendar subscription show when the event happens. The event page adds a check-in line when that differs. | Create and Edit event: "The event itself runs at a different time than check-in" (D2). |
| Calendar | Desktop: each day's first two events open directly, then "+N more". Phone: tapping a day opens its events in a sheet. The chosen day stays in the address, so Back and refresh return to it. Multi-day events show on each day, labeled "Day 2 of 3". | Same |
| Points | Cards show pending points. **Where these came from** lists every check-in, removed credit and adjustment, adding up to the total. **Needs your attention** at the top of Progress. | Existing at-risk list (D14) |
| Amendment votes | "Reached 67%", plus "takes effect only once it is ratified", instead of "Passed" | Same |
| Closed semesters | Excused-absence requests can't be made or decided once results are final | Same |

## Database changes: back up first

Four additive migrations. Flyway applies them when the server starts, on your computer and on Render.

| Version | What it adds |
|---|---|
| V29 | Invitation link versions, plus `app_secrets` (holds the invitation key unless `INVITE_LINK_KEY` is set). Group links' use counts are recalculated as approved members. |
| V30 | Goal history (`goal_updates.logged_for`, `goal_targets`). Data only. |
| V31 | Event time (`events.starts_at`, `ends_at`). Empty means "same as check-in". |

Before the local app or Render runs this branch:
1. **Local:** `scripts\backup.ps1`, then `scripts\restore-check.ps1`, then `scripts\restart.ps1`.
2. **Supabase:** download a backup from the Supabase dashboard (Database → Backups) before Render deploys this branch.

## New environment variables (optional)

| Name | Purpose | If unset |
|---|---|---|
| `INVITE_LINK_KEY` | Signs invitation links | The server generates a key once and keeps it in the database. Setting it later turns off every link signed with the old key, so replace them. |
| `INVITE_LINK_KEY_PREVIOUS` | Accepts links signed with the old key during a key change | — |

## Real-phone check-in pilot (decision D16: about 10 officers at one event)

Use two or more phone models, at least one iPhone and one Android. Write down the model, the OS version and the
times. The pilot is the only real-device evidence: browser tests use simulated phones and a mocked server.

| # | Who and what | Expected | Result |
|---|---|---|---|
| 1 | An officer who can run the event: open it, Show link and QR, copy the link, download the QR | All work; the file is named after the event | |
| 2 | An officer from another category opens the same event | No link, QR or Replace link | |
| 3 | A member, signed in, scans the QR shown on a screen | Checked in; confetti once | |
| 4 | A member, signed out, scans the downloaded or printed QR | Google sign-in, then back to check-in, then checked in | |
| 5 | Scan before check-in opens | "Check-in opens at …" | |
| 6 | Scan after it closes | "Check-in closed …" | |
| 7 | Double tap, refresh, reopen the receipt | One credit, no second confetti | |
| 8 | Airplane mode at the moment of tapping | "You're not checked in yet" | |
| 9 | Weak signal (one bar, or a throttled hotspot) | It succeeds or says it didn't | |
| 10 | Open the event again the next day | The receipt shows | |
| 11 | **Cold start:** first scan after 20+ minutes with no one using the site | Write down how long it took. This settles D9 (free plan or always-on) | |
| 12 | Replace link during the pilot, then scan the old QR | The old QR says the link is unavailable; the new one works | |
| 13 | Copy a group invitation link, open it on a phone that's signed out, sign in | It lands on the join screen and the request reaches the roster | |

## Tests run for this release

| Kind | Result |
|---|---|
| Backend, full suite (photo suites skipped as usual) | 185 tests in 25 classes: 0 failures, 2 skipped (the real-data checks, by design). An earlier count of 209 wrongly included 24 old photo-suite results. |
| Browser tests (mocked server, desktop and simulated iPhone) | Full suite: 294 passed and 2 failed. The 2 were one older test that listed the exact server calls, and creating an event now also fetches its lasting link. Fixed; that spec now passes 10/10. 14 skipped (desktop-only or phone-only cases). |
| Frontend typecheck and build | Passed |
| Visual check of the new calendar (desktop and phone, light and dark) | Screenshots looked right |
| Packaged app, hosted site, real phones | **Not run.** That's the pilot above. |

## Not in Phase 1 (from the plan)

- Hover preview cards on calendar chips. The chips open the event directly, so nothing depends on hover.
- A single officer "Needs attention" queue (B4). The officer overview and request queues are unchanged.
