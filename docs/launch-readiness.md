# Launch readiness review — November 12, 2026

Scope: a full pre-production pass on One Army Points (dashbOArd) as a product about to be used by ~106 members and their officers. Nothing was deployed. All checks ran locally against the real server build and a realistic synthetic dataset.

**Verdict: ready for a hosted pilot once the hosting steps in `docs/hosting-plan.md` are done.** No open security or data-integrity issues were found after the fixes below. The remaining items are hosting configuration, a real-device pilot and officer policy decisions.

## Fixed in this pass

| Area | Problem found | Fix |
|---|---|---|
| Reliability (critical) | Every check-in held one DB connection and opened a second for the password check. More than ~10 simultaneous scans (an event start) starved the pool: check-ins froze 30 s and failed. | Password check joins the check-in transaction (one connection); events without a password skip it. Wrong-password counts still persist. 110 simultaneous members x2: 30 s failure -> 53-76 ms. |
| Data correctness | A mandatory event an officer cancelled turned into "Missed" once its date passed, hurting streaks and counts. | Events now record `closed_at`; closed before check-in opened = cancelled forever (not missed, not excusable, not counted). |
| Security | No Content-Security-Policy, Referrer-Policy or Permissions-Policy. | Strict CSP (own scripts only, no framing, no plugins), referrer and permissions policies. Verified live: page renders, nothing blocked. |
| Abuse | No rate limits. | Per account (or IP before sign-in), per minute: sign-in 20, check-in 30, uploads 10, other writes 120, reads 600. Friendly 429 with Retry-After. Verified live. |
| Errors | Unexpected/database errors fell through to framework defaults. | Consistent JSON errors; conflicts -> 409; anything unexpected -> generic 500, logged server-side, details never shown. |
| Front-end resilience | One rendering error blanked the whole app. | Error boundary: "Something went wrong — Reload", records reassured safe. |
| Load | Every list re-fetched every 5 s; collapsed past challenges kept fetching. | Live officer views 5 s, member pages 15 s, static data once + on return to the app; collapsed sections fetch nothing. |
| Accessibility | Scrollable tables unreachable by keyboard on phones; heading levels skipped; member profile lacked a page heading. | Focusable labelled table regions; heading order fixed; profile name is the page heading. |
| Dependencies | 2 critical + 1 moderate advisories in Vitest (dev-only test runner). | Upgraded Vitest 3 -> 5. `npm audit`: 0 vulnerabilities. Shipped dependencies had none. |
| Performance | Officer views filtered by event/semester without indexes. | 7 indexes (V12). Officer event list 47 ms -> 2-3 ms. |
| Operations | Old backup tool copied only 4 tables; no restore test. | `scripts/backup.ps1` (full pg_dump, verified, pruned; local or hosted) and `scripts/restore-check.ps1`. Both verified: 28 tables, restore matches live. See `docs/backup-restore.md`. |
| Officer workflow | 106 members had to be added one at a time; unexcused absences not visible. | Roster import from a pasted spreadsheet with preview (max 500/run, audited, never officers, no silent reactivation). Unexcused column + filter in Member points. |

## Security review (no issues remaining)
- Every `/api` endpoint checked for the right role: member-only, officer-only, Leadership-Officer-only and group-only paths all enforce on the server (79 endpoints audited). Only `/sign-in` and the invitation join flow are open by design.
- No SQL built from user input (parameterized everywhere; dynamic `IN (?, ?...)` lists use placeholders only).
- Sign-in redirect accepts only the app's own check-in/join paths. Event passwords are bcrypt-hashed with a 5-tries/5-minutes lock. Check-in and invite links are 256-bit random tokens, stored hashed.
- CSRF protection on all writes (including multipart uploads). Session cookie HttpOnly + SameSite=Lax; `Secure` in production (local `.env` disables it for plain HTTP only).
- Uploads: 20 MB / 60 MP limits checked before decoding; re-encoded JPEG with metadata (GPS) removed; served with `nosniff`, group/officer/owner access rules enforced.
- Privacy: email shown only to its owner; phone only if opted in; proof photos only to the requester and officers; goal photos only to the group.

## Accessibility
Automated axe-core scan of every screen (sign-in, progress + request form, events + excuse form, attendance, group, Leadership Portal, Me, profile editor, directory, member profile, all officer tabs) on desktop and phone, light and dark: **0 WCAG 2.1 A/AA violations**. Best-practice heading issues fixed. Existing measured contrast for all status colors is 6.4:1 or better. 44 px touch targets, visible focus, reduced-motion support.

## Performance (110 members, 60 events, ~4,500 attendance rows; p95)
Member progress 1 ms · events page 2 ms · attendance history 1 ms · officer member list with pace 7-18 ms · officer event list 2 ms · event attendance 1 ms · directory 1 ms · absence queue 3 ms · request queue 2 ms. Check-in burst: 110 members x 2 in 53-76 ms; password-protected burst (a third mistyping first) 1.6-2.4 s, bounded by deliberate bcrypt cost. Frontend bundle 373 KB (111 KB gzipped).

## Test totals at sign-off
Backend 73 (incl. performance and burst tests) · API client 4 · browser 82 on desktop + phone (2 skipped by design), including the accessibility scans · TypeScript clean · npm audit 0.

## Before go-live (not done here, by design)
1. Hosting config: `SERVER_ADDRESS=0.0.0.0`, `FORWARD_HEADERS_STRATEGY=framework` (real client IPs for rate limits and https redirects), `COOKIE_SECURE=true` (default), HTTPS only. Added to `docs/hosting-plan.md`.
2. Google sign-in: production redirect URI, consent screen support email + privacy policy link, publish.
3. A short privacy notice (what is stored: emails, attendance, photos, profiles; who sees what; retention). **Done (T4):** public at `/privacy`; see `docs/privacy-notice.md`.
4. Real-device pilot (~10 members): sign-in, QR check-in at an actual event, add-to-home-screen, photo upload from a phone.
5. Monitoring: an uptime check on the hosted URL and someone who reads the server error log.
6. Officer decisions still open: GD requirements and Semi eligibility, late check-ins, group visibility of attendance, the pace/excuse/request thresholds.

## Known, accepted limits
- Rate limiter is in memory: correct for a single server instance (the launch setup); move to shared storage if ever scaled out.
- CSP allows inline styles (`'unsafe-inline'` for style only) for compatibility; scripts are strictly own-origin.
- Sessions expire after 30 minutes of inactivity; members sign in with Google again. Revisit after the pilot.
- Photos live in the database, so backups grow with photo use (~200-300 KB each).
- Signed-in screens were verified under the new CSP through automated tests and the sign-in page live; click through once signed in to confirm on the real server.
