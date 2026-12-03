# One Army: product and engineering plan (November 2026)

*A planning package, not an implementation. Written 26 November 2026 against the brief "One Army: full product,
engineering, and UI/UX planning prompt". Nothing in this document has been built yet.*

**Evidence basis.** Code and migrations on `feature/hosting-prep` at `1b71d74` (clean working tree when read), plus
the docs in `docs/`. I read source and schema; **I ran no new tests for this plan**. Earlier test counts quoted in
other docs are history, not evidence for anything proposed here. "Verified" below means "read in the code at the
file and line given", not "tested on a phone".

**Labels used throughout.**
- **Fact:** confirmed in the code.
- **Rec:** my recommendation.
- **Decide:** an organizational decision only Andrew or the officers can make. Each has a provisional default so
  that work isn't blocked, and every one is collected in §9.

**Owner answers (26 Nov 2026).** Andrew answered most open questions. They're recorded in `docs/decisions.md`,
which wins wherever this plan disagrees. The sections below have been updated to match.

**Companion file.** `docs/design/treatments.html` holds the side-by-side screen mockups for the two visual
treatments (§4.6). Open it in a browser.

---

## 1. Executive recommendation

**First release: "trust the basics".** These are the four things members and officers touch every week:

1. **Event check-in links an officer can recopy, with matching QR permissions.** Event links already persist; the QR
   route needs the same event-scoped check, and the token should leave the URL path.
2. **Invitation links an officer can recopy.** This is the one real gap in the brief's list: today the link is shown
   once and only a hash is kept.
3. **A calendar where every event can be opened directly**, including crowded days and multi-day events.
4. **Points a member can trace,** with a "Needs my attention" view for both members and officers.

Run a **real-phone check-in pilot** before calling any of it ready.

**Why this order:**
- These items are already 70–90% built, so they're the cheapest improvements to make.
- They're where a mistake costs trust: a member who scanned and didn't get credit, or an officer who can't find
  last week's link.
- They need **no organizational decisions** except two small ones: invitation limit semantics and event time versus
  check-in window, both with safe defaults in §9.

**What waits, and why:**
- **CCA and GD roles** wait for the real duty definitions. Adding them as positions today would hand out broad
  officer visibility (§3, Fact F6).
- **Alumni** wait for an audience and consent decision. The map comes after the directory.
- **Monthly goal analytics** wait for the owner's tracker example and two small schema additions that need to start
  collecting data first (§7). Ship those additions early so history exists by the time the charts arrive.
- **Slack automation and binding amendment votes** wait for account ownership and constitutional rules.

**One operational issue comes before any feature.** The live site runs on Render's free plan, which sleeps when idle.
The first request after a sleep took ~53 s on 24 Nov. If the first scan at an event is a cold start, members will
think check-in is broken. §9 gives the choice (D9).

---

## 2. Verified inventory

Status key: **Built**, **Partial** (works but misses part of the brief), **Missing**, **Unverified** (exists but
needs a check before relying on it).

| # | Area | Status | Evidence | What's missing or needs checking |
|---|---|---|---|---|
| F1 | Event time model | Partial | `V1__attendance_core.sql`: events have only `opens_at`/`closes_at`; `all_day` added in V19 | The same two columns mean both "when the event happens" and "when check-in is open". A check-in that opens 15 minutes early moves the event on the calendar. |
| F2 | Calendar | Partial | `EventCalendar.tsx:28` groups by `dayKey(e.opens_at)`; `:85-100` day cells are the only buttons, showing the first title and "+N"; `:120-126` the day's list renders below | Events can't be opened from the grid. Multi-day events appear only on their first day. Need to verify whether the selected day and month are kept in the URL. |
| F3 | Event check-in link | Built | `V3`: `events.share_token` stored in plaintext; `EventService.java:126-130` creates it once and returns the same token after that; `OfficerController.java:13` checks `access.event(user,id)` | An authorized officer can already recopy it. There's no replace (rotate) action yet. The legacy `token_hash` path is still accepted (`AttendanceService.java:36`). |
| F4 | Event QR image | Partial | `ApiController.java:63-66` `GET /api/officer/qr/{token}` checks only `access.officer(user)` | Any officer holding a token can render its QR. This differs from the event-scoped rule in F3. The token also travels in the URL path, so it can land in access logs and browser history. |
| F5 | Roster invitations | Partial | `V4`: `invitations.token_hash` only; `RosterService.java:22` returns the token once; `:19` list has no token; `Roster.tsx:167` "shown only once" | **The link can't be recopied.** `uses` goes up on every submission, including pending and later-rejected ones (`:35`), so a group link's limit counts *requests*, not members. The join row is locked (`FOR UPDATE`), so limits are already enforced atomically. The invitation list is readable by any officer (`RosterController.java:20`). |
| F6 | Positions and access | Built, with a risk | `Positions.java:105` sets `role='officer'` for any position; `docs/positions.md`: "Viewing the Officer Portal stays open to every officer" | **A new "CCA" position would show that person the roster, every member's points and the exports.** Treasurer is the precedent: no switches, but they see member points and exports. Scoped roles need a separate mechanism (§3, B8). |
| F7 | Goals | Built | `GoalService.java:58` scopes goals to `group_members`; `V17`: kinds DONE/COUNT/HABIT, HABIT target is per week, logs are `goal_updates` rows (kind PROGRESS, `delta`, `created_at`) | No "logged for" date, so no backdating. No target history, so editing a target rewrites past expectations. Both matter for monthly analytics (§7). |
| F8 | Profiles | Partial for alumni | `V11`, `V25`: major, CC year, graduation month and year, phone with a visibility flag, birthday, preferred name, bio, status, personal and school/work email; socials limited to instagram, linkedin, snapchat, x, tiktok | No employer, job title, industry, work city, mentoring or "last confirmed" fields. No per-field audiences beyond `phone_visible`. |
| F9 | Membership lifecycle | Missing | `members.role` is member or officer, plus `members.active` | No alumni state. Graduating today means deactivation, which removes sign-in. |
| F10 | Documents | Partial | `V15` `communication_documents`: title, category, url, updated_by/at | No description, pinned flag, owner, audience, review date or broken-link report. |
| F11 | Polls and amendments | Unverified | `V15` `communication_polls.threshold 50–100`; setting "Amendment votes: percent needed" defaults to 67 (`docs/points-rules.md`) | Need to check whether any screen says "passed" or "adopted" on its own. A tally must not become an adopted amendment by itself (B12). |
| F12 | Closed-semester protection | Partial | `Semesters.requireOpen` is called in check-in, event edits, requirements, 4 places in `OfficerService`, 1 in `PointRequestService`; **0 in `AbsenceService`** | Need to verify whether deciding an excused absence can change a closed semester's results. |
| F13 | One credit per event | Built | `V1` `attendance UNIQUE(member_id,event_id)` | The database enforces it. Concurrent duplicate scans still need a load test against hosted infrastructure. |
| F14 | Sign-in return | Built | `SignInDestination.java` | Re-test on real phones from a QR scan while signed out. |
| F15 | Light/dark, confetti, reduced motion, PWA | Built | `styles.css` dark tokens; confetti in `CheckIn.tsx`; `public/manifest.json` and icons; motion rules in `docs/design-system.md` | Regression checks only. Confetti must fire only after server confirmation; re-check retries and reopened receipts on a phone. |
| F16 | Navigation | Built | `App.tsx:149-202`: phone tabs are Progress, Events, Group, Officer (officers only), Me; Members, More (bulletin, polls, documents) and notifications live under Me | Documents and the directory are two taps deep (§4.1). |
| F17 | Slack | Missing | No reference in `backend/src` or `frontend/src` | PROJECT-PLAN item 6 was never started. |
| F18 | CCA, GD Marketing, GD Logistics, alumni map | Missing | No reference | — |
| F19 | Accessibility floor | Built to WCAG 2.1 AA | `docs/design-system.md`, axe sweeps in light and dark | The brief targets **2.2 AA**. The new criteria that bite here: 2.4.11 Focus Not Obscured (the sticky phone header can cover focused items), 2.5.7 Dragging (the photo cropper already has buttons), and 3.3.7 Redundant Entry. |
| F20 | Hosting | Built, on free tiers | Render free (sleeps when idle, ~53 s cold start measured 24 Nov), Supabase free (pauses after a week with no activity), deploys `feature/hosting-prep`, not `main` | Production checklist in §10. Membership is ~106 per the docs and ~120 per the brief; plan for 150 active plus alumni. |

---

## 3. Prioritized backlog

Effort: **S** is about a session, **M** is 2–3 sessions, **L** is a week or more of sessions. Confidence is in
brackets. Every item keeps the existing design system and kit.

### Release 1: core experience (Phase 1)

#### B1. Recopyable invitations, M [medium]
- **Problem:** an officer who closes the dialog loses the link. The only fix is a new invitation, which leaves
  stale ones around.
- **Outcome:** Officer Portal > Roster > Invitations lists every invitation with its state, and active ones have
  **Copy link** and **Show QR**.
- **Design (Rec): a signed identifier, not a stored token.**
  - New links look like `/join/{invitationId}.{version}.{mac}`, where `mac = HMAC-SHA256(INVITE_LINK_KEY, id ‖ version)`.
  - The server can rebuild the link at any time, and the database never holds anything that works as a link.
  - **Revoke** sets `revoked`. **Replace link** bumps `version`, so every older URL stops working.
  - Key rotation: accept `INVITE_LINK_KEY` and `INVITE_LINK_KEY_PREVIOUS` during a changeover.
  - Losing the key invalidates every new-style link. That's recoverable by issuing replacements and documented
    in §10.
  - *Rejected alternative:* storing AES-GCM-encrypted tokens adds key handling with no extra benefit.
- **Legacy invitations:** links already issued keep working through `token_hash`. Their row says "This link was
  shown once and can't be shown again" and offers **Replace link** (creates a new-style version and revokes the old
  one, in one transaction).
- **Limits (Decide D3, default):**
  - Personal invitation: one redemption, bound to the email, expires in 14 days.
  - Group link: counts **approved members**, with a separate cap of 50 pending requests to stop spam. It lasts
    until a chosen end date or until revoked.
  - Rejected requests don't use up the limit.
- **Permissions:**
  - Listing states stays open to officers.
  - Copy, QR, replace and revoke need the `roster` switch.
  - The link is returned only by `POST /api/officer/invitations/{id}/link`, never in the list response, and is
    never written to logs.
- **Edge cases:** expired, revoked, exhausted, or replaced while someone has the old URL; an applicant who already
  has a request; an email that's already a member; two people redeeming the last slot at once (the row lock already
  handles it); a key missing at startup (refuse to start and say why).
- **Acceptance:**
  - Copy works after refresh, after a server restart, and in a later session by a different roster officer.
  - An officer without the roster switch gets 403 from the link endpoint.
  - Replace makes the old URL fail with "This invitation link was replaced".
  - 20 parallel redemptions of a 1-slot group link produce exactly one approval.
  - Legacy links still redeem.

#### B2. Event link and QR consistency, S [high]
- **Fact:** the link is already persistent and recopyable (F3). The QR route is looser (F4).
- **Change:**
  - Replace `GET /api/officer/qr/{token}` with `GET /api/officer/events/{id}/qr`, checked with `access.event`. The
    server looks up the token, so no token travels in a URL except the member-facing `/check-in/{token}` itself.
  - Add **Download QR** (named `<event>-check-in.png`) and an explicit **Replace link** that rotates `share_token`
    after a confirm dialog warning that printed QR codes stop working.
  - Show the check-in window ("Check-in opens 6:15 PM, closes 8:00 PM") next to the link.
- **Must stay true:**
  - Member event and calendar responses never include `share_token`. Add a test that walks every member endpoint's
    JSON for the token.
  - Calendar-only events have no link at all.
- **Acceptance:**
  - An officer outside the event's category gets 403 for both the link and the QR.
  - A member gets 403.
  - The old QR route returns 410.
  - Replace invalidates the previous link.

#### B3. Interactive calendar, M [medium]
- **Change:**
  - Each day cell lists up to **2 event chips** on desktop (1 on phones), then "+N more". The day cell stays a
    button for the date.
  - Chips are links to `/events/{id}`, so a real URL, Back, open in a new tab and refresh all work.
  - On phones, tapping a day opens a **day sheet** with the full agenda, ordered by start time, then title. On
    desktop the agenda stays below the grid as it is today.
  - Hover and focus on a desktop chip shows a **preview card**: title, time, location, category, Mandatory or
    Optional, points, the member's status, and **Open event**. It's never the only path: the chip itself opens the
    event.
  - Selected month and day go in the URL (`/events?view=calendar&day=2026-11-19`).
  - A **List / Calendar** switch stays (`Segmented`), and List is the agenda alternative.
- **Event time versus check-in window (Decide D2, default: separate them).**
  - Add nullable `starts_at`/`ends_at`, backfilled from `opens_at`/`closes_at`.
  - The calendar and feeds use `starts_at`/`ends_at`; check-in uses `opens_at`/`closes_at`.
  - Google import maps DTSTART/DTEND to `starts_at`/`ends_at`, and sets the window to the same values unless an
    officer changed it.
- **Multi-day and all-day events:**
  - A multi-day event appears on every day it covers, labeled "Day 2 of 3".
  - End dates are exclusive for all-day events (iCal convention) and inclusive in what members see.
  - Everything is in Central Time. Daylight-saving days are covered by fixtures (8 Mar 2026, 1 Nov 2026).
- **States to show:** cancelled (struck through and labeled), past, open now, and calendar-only ("No points").
  Calendar-only entries never show check-in or points.
- **No calendar library.** The current grid is 130 lines, accessible and themed. A library would add 40–90 KB,
  bring its own CSS that conflicts with CSP and tokens, and still need adapting to the accessibility rules.
- **Acceptance:**
  - Days with 0, 1, 3 and 12 events are fully reachable by keyboard and touch, without hover.
  - Back from an event returns to the same month and day.
  - A 160-character title doesn't overflow at 360 px.
  - Multi-day and DST fixtures pass.
  - axe reports zero violations in both themes.

#### B4. Points you can trace, M [medium]
- **Member view (My progress and My attendance):**
  - Each category shows **Earned**, **Pending** (requests and absences awaiting a decision), **Required** and
    **Remaining**. Non-point requirements (Gladiator Dash, mandatory events) appear as a separate checklist.
  - Tapping a category opens its ledger: each attended event, approved request, approved exception and officer
    correction with its +/− value, adding up to the total shown.
  - Every row says why: "Counted: checked in 6:42 PM", "Late: full points (setting)", "Not counted: cancelled
    event", "Pending: request sent 3 Nov".
  - **Ask about this** opens the existing point-request sheet with the event filled in.
  - The selected semester stays visible in the header.
  - "Upcoming that count" lists up to 3 future events in categories still short.
- **Officer view:**
  - A single **Needs attention** queue: point requests, absence requests, join requests, and events whose check-in
    closed with no attendance recorded. Filters: category, semester, member, unresolved.
  - Corrections show "Service points: 4 → 6" before saving and require a reason. This already exists for some
    actions; make it uniform.
- **Integrity:**
  - The server is the only calculator: the ledger and the total come from one query, so they can't disagree.
  - A missing policy shows "Not configured", never 0.
  - Closed semesters can't change (verify F12 and add `requireOpen` to absence decisions if missing).
  - No public individual ranking.
- **Acceptance:**
  - Ledger sums equal the totals for every fixture member.
  - An adjustment appears in the ledger with its actor, time and reason.
  - A cancelled event follows the documented policy.
  - Two simultaneous check-ins produce one row.

#### B5. "Needs my attention", S [high]
A card at the top of Progress: one next action, such as "Check in: Firesides is open now", "Your request was
denied: see why", or "You're 2 Service points behind pace". Officers see counts from the B4 queue on their overview.
It uses existing data only.

#### B6. Real-phone check-in pilot, S of engineering plus an event [high]
The script is in §8. Exit criterion: 10 people at a real event, both signed-in and signed-out paths, a displayed QR
and a downloaded one, weak signal, duplicate taps, and boundary times.

### Release 2: roles and resources (Phase 2)

#### B7. Resource hub, S–M [high]
- **New document fields:** description, pinned, audience (members / officers / alumni), steward (a position, not a
  person), source (Drive, website, other), last reviewed date.
- **Screen:** **Report a problem** on each document creates a notification for the steward position. **Pinned
  essentials** appear first and are linked from Getting started, event pages and the position handbook.
- **Navigation:** promote "Resources" (documents, constitution, directory) to a first-level item in the desktop
  sidebar and to the top of the Me page on phones (§4.1).
- **Drive:** One Army stores links only. Google checks access when the link is opened, and the app never fetches
  file contents. Drive search, the Picker and metadata sync are deferred (§3, Later).

#### B8. Scoped responsibilities (Head CCA, CCA, GD Marketing, GD Logistics), M [medium]
**Decided (D1–D1c):**
- **CCA:** sees their assigned members and those members' points and attendance. Nothing else.
- **Head CCA:** everything a CCA can do, plus sees all CCA groups, appoints and removes CCAs, and assigns members to
  each CCA.
- **GD Marketing and GD Logistics:** one GD role with two titles. Both have the `gd` powers (GD records and
  activities), with no other officer access.
- **Term:** all of them end at the May election handover.

**Decided (D1d):** CCA means **Class Candidate Advisor**: the people who onboard new members each fall. In the
app:
- A CCA's assigned members are that fall's incoming candidates.
- The Head CCA builds those assignments when new members join (for example, from the join-request approvals).
- The label is "Class Candidate Advisor", shortened to "CCA" where space is tight.


- **Don't model these as positions** (F6).
- **Add a `responsibilities` table:** member, key, scope, term (semester or dates), granted by, revoked at and by.
  It **doesn't** change `members.role`.
- **"My responsibilities" workspace:** someone with a responsibility gets a Workspace entry in the nav that shows
  only their scope. A CCA sees their assigned members' names, photos and the fields D1 allows, never the roster,
  points, exports or other groups' goals.
- **Server check:** `access.responsibility(user, key, scopeId)`. Tests check reads and writes.
- **Permission preview:** the assign sheet lists exactly what will be granted before saving.
- **Covered:** several assignments at once, temporary cover (a term with an end date), revocation taking effect on
  the next request (sessions re-check every request already), vacancies, succession at rollover (prompt to renew,
  never silently copy), and the existing last-Admin protection.
- **Provisional matrix:** see §5. Don't build until D1 replaces it with real duties.

#### B9. Directory discovery, S [high]
Search by name, filter by class year, major and position, and an opt-in "open to questions" flag. It builds on
`MembersPage`; alumni fields join in B10.

### Release 3: alumni (Phase 3)

#### B10. Membership lifecycle and alumni profiles, L [medium]
**Decided (D6–D6e, D7):**
- **Who sees profiles:** members and alumni see them.
- **Becoming alumni:** officers confirm graduates in bulk at the May rollover.
- **Fields:** all the fields listed below.
- **Contact details** default to **members and alumni**, not "only me".
- **Alumni access (confirmed):** the full member directory and map, contact details included, plus their own
  profile.
  - **Nothing related to points,** for themselves or anyone else: no points, attendance, pace, requests or
    at-risk flags. No Progress, Events, check-in or Group.
  - The server leaves points fields out of every response an alumnus receives, and a test checks every People
    endpoint for this.
- **Existing spreadsheet:** imported as invitations to claim a profile.
- **Metros:** US only.


- **Lifecycle:** `members.status` becomes `active | alumni | inactive`, with a `membership_history` table (from,
  to, actor, reason, when).
  - `active` stays as "may sign in", true for both active members and alumni.
  - Officer access and responsibilities end on transition to alumni (audited).
  - Attendance denominators and pace use `status='active'` only.
  - History stays attached to the same member id.
  - A returning member is a new transition back to active. Past semesters are unchanged.
- **Transition workflow:**
  - At rollover, officers see "Members graduating this term (from graduation date)" and confirm them in bulk.
  - Alumni get an email-free in-app prompt to review their alumni profile.
- **Alumni fields:** employer, job title, industry (a fixed list of about 25 options), work metro (picked from a list,
  §3 B11), region, country, LinkedIn, a published contact email separate from the login, phone, preferred contact
  method, "open to mentoring" and "open to career questions", last confirmed date.
- **Per-field audience** (`only me` / `members and alumni` / `officers`), defaulting to only me. Hidden fields are
  removed in the server's response builder, with a test per field.
- **Alumni experience:** People, Resources, Me. No Progress, Events, check-in or Group.

#### B11. Alumni map, M [medium]
**Decided (D7):** the map covers the **US only**, using a US states outline and US metros. Alumni elsewhere appear
in the list as "Outside the US".


- **Directory first;** the map is a view of the same filtered list.
- **Provider (Rec): no provider for the first release.**
  - Render an SVG map from **Natural Earth** boundaries (public domain) and a curated list of about 400 metro areas
    from Natural Earth populated places, with stored coordinates.
  - Members choose a metro from that list. Nothing is geocoded, no personal data leaves the server, no API key, no
    cost, and it works under the strict CSP.
  - Remote workers choose their own displayed metro, or "Remote, no location".
- **Behavior:**
  - The default view fits the consenting records (US when everyone is in the US).
  - People in the same metro cluster as one dot with a count. Selecting a dot opens a list of those people, and
    selecting a person opens their profile preview.
  - Filters are shared with the list.
  - The map is opt-in and labeled "Shared work locations".
  - Payloads carry metro ids only, and only for people who opted in.
- **Fallback:** if the map fails, the list remains, and it's always one tap away.
- **Later:** MapLibre GL with self-hosted PMTiles if street-level zoom is ever needed. A 3D globe is an optional
  experiment.
- **Existing alumni spreadsheet:** never imported into public view. Each record becomes an invitation to claim and
  confirm a profile.

### Release 4: personal insight (Phase 4)

#### B12. Constitution page and amendment records, S–M [medium]
- **Constitution:** one current constitution document with its adopted date, sections and earlier versions.
- **Amendment record:** clause, current text, proposed text, rationale, sponsor, status, discussion link and the
  linked poll.
- **Vote outcome:** "Tally complete: awaiting ratification" until an authorized person records the decision
  (audited). It never auto-adopts. Binding rules wait for D4.

#### B13. Monthly goal view, M–L [low until D5 is answered]
Contract in §7. **Ship the two data additions in Phase 1** (`logged_for`, target history) so months of correct data
exist when the screen ships.

#### B14. Slack companion, S then M [medium]
- **First (S):**
  - Each event, document and challenge gets **Copy for Slack**: a clean title, time and a URL with no check-in
    token.
  - A setting stores the org's Slack channel links so screens can link "Discuss in #service".
- **Later (M):** officer-triggered announcements through a server-held Incoming Webhook
  (`SLACK_WEBHOOK_URL`).
  - A `slack_deliveries` table holds an idempotency key per (event, kind).
  - Retry with backoff, and a delivery log on the officer overview.
  - Never post private goals, photos, contact details or tokens.
  - Every automation in §6.4 lists actor, trigger, audience, content, timing, opt-out and owner.

### Release 5: legacy (Phase 5)

| Item | Effort |
|---|---|
| Officer handoff checklist per position (a document template plus an in-app checklist at rollover) | S |
| Semester setup and close checklist extending the rollover sheet | S |
| Calendar subscription polish | S |
| Personal semester recap | M |
| Event templates | S |
| Profile freshness reminder (in-app, opt-in) | S |

### Later or deferred
Badges, the 3D globe, Drive search and Picker, two-way calendar sync, a replacement chat, and anything that ranks
individuals publicly. **Not planned:** location tracking, AI member scores, collecting sensitive data unrelated to
the org.

---

## 4. UX specification

### 4.1 Navigation (Rec)

| Audience | Phone tabs (at most 5) | Desktop sidebar adds |
|---|---|---|
| Member | Progress · Events · Group · People · Me | My attendance, Resources |
| Officer | Progress · Events · Group · Officer · Me | People, Resources |
| Alumnus | People · Me (D6d: directory, map and own profile; nothing about points) | — |
| Responsibility holder | adds **Workspace** under Me, or replaces Officer if they aren't an officer | Workspace |

- **People** (directory, plus alumni later) replaces the buried Members link.
- **Resources** (documents, constitution, bulletin, polls) becomes the first group on the Me page and its own
  sidebar item. "More" goes away.
- Officers have 5 tabs already, so People lives at the top of Me for them. This is the one compromise.
- **Decide D10:** whether officers would rather have People than Group as a tab.

### 4.2 Shared states for every journey

| State | Rule |
|---|---|
| Loading | A skeleton shaped like the content; never a spinner alone |
| Empty | Say why it's empty and give one next step |
| Validation | Next to the field, the sheet stays open, and focus moves to the first error |
| Error | `ErrorMessage`, announced, with **Try again** |
| Unauthorized | "This is for officers with the Service position." Name what's needed, never a blank page |
| Archived/closed | A read-only banner ("Fall 2026 is closed. Results are final.") |
| Offline | The existing banner. Nothing is queued, and nothing that needs the server ever looks successful |

### 4.3 Journeys

Each line lists the screens in order, the happy path, and the states that need specific wording.

1. **A member checks Service points and opens an eligible event.**
   - Path: Progress → Service card → "Upcoming that count" → event page → Add to calendar.
   - Empty: "No upcoming Service events yet. Officers add them through the semester."
   - Not configured: "Service requirement not set for this semester."
2. **An officer returns days later and recopies an invitation.**
   - Path: Officer → Roster → Invitations → row → **Copy link** → toast "Link copied".
   - Legacy row: explains why it can't be shown, and offers **Replace link**.
   - Unauthorized (no roster switch): Copy is hidden, and the row reads "Ask a roster officer".
3. **An officer shows a QR and a member checks in.**
   - Officer: event → **Show QR**, full screen with brightness hint and window times.
   - Member: scans → sign in if needed → returns to `/check-in/{token}` → **Check in** → server confirms →
     confetti once → receipt.
   - Before the window: "Check-in opens at 6:15 PM".
   - Closed: "Check-in closed at 8:00 PM. Ask an officer about missed attendance".
   - Already checked in: the receipt, with no confetti.
   - Offline: "You're not checked in yet".
4. **A member opens the second of five events on one date.**
   - Desktop: the second chip, or "+3 more" → agenda.
   - Phone: tap the day → day sheet → second row → event page. Back returns to the sheet's day.
5. **An alumnus updates work details and visibility.**
   - Path: Me → Edit profile → Work → fields → audience per field → Save → "Last confirmed today".
6. **A member finds someone in an industry and contacts them.**
   - Path: People → filter Industry: Energy → result → preview → the person's preferred method (mailto, LinkedIn or
     tel).
   - No match: "No one in Energy has shared their work yet" with **Clear filters**.
7. **A CCA uses only their scope.**
   - Path: Me → Workspace → My cohort → member preview.
   - Opening `/officer` directly gives the unauthorized state. The API returns 403 for roster and points.
8. **A member reviews monthly goal history.**
   - Path: Group → Goals → **My month** → month picker → summary → per-goal rows → optional reflection.
   - Partial month: "November so far (26 of 30 days)".
9. **New officers take over and start a semester.**
   - Path: Admin → **Handoff checklist** (positions, accounts, settings review) → Semester → **Start a semester**
     (the rollover sheet with the checklist) → Positions → invitations for new members.

### 4.4 Screen structure
- One `PageHeader`, one focal element, then sections.
- The focal element by screen:

  | Screen | Focal element |
  |---|---|
  | Progress | Scoreboard |
  | Events | Month grid or agenda |
  | People | Search field |
  | Alumni map | The map |
  | My month | One chart |

- Secondary detail goes in `Sheet`s or on linked pages. No new UI framework.

### 4.5 Responsive and accessibility rules
- Design at 390 px, check at 360 px and 320 px (reflow), then desktop. No sideways scroll (existing test helper).
- Targets 44 px, 2.2 AA.
- Sticky headers must not cover focused elements: add `scroll-padding-top` equal to the header height.
- Every chart has a data table toggle and a one-sentence summary.
- Colour never carries meaning alone: status words, and pattern or position in charts.
- Text zoom to 200%.
- Reduced motion turns off confetti, sheet slides and map transitions.

### 4.6 Visual direction: two treatments

Mockups are in `docs/design/treatments.html`: the same three screens (Progress, Events day view, People/alumni
map) in each treatment, at 390 px.

| | A. Refined identity | B. Analytics |
|---|---|---|
| Surfaces | White and light grey (light); `#0b0d1a`-range navy-black (dark); the navy board stays the one bold moment | Dark-first: deep navy surfaces in both modes, with one raised tier |
| Numbers | Archivo Condensed 700 on the board only | Large condensed numerals on every summary, with units |
| Colour | Navy, white, brass for earned things | Navy surfaces, brass for "earned", plus two muted chart hues (steel blue, sage) |
| Charts | Bars and progress rings, sparingly | Small trend lines and bars per summary |
| Map | Flat land in `--surface-2`, navy dots | Dark land, brass glow dots, the map as the screen's focal point |
| Risk | Can feel plain | Density creeps in, and light mode becomes an afterthought |

**Recommendation: A as the product, with B's rules borrowed for two screens.** The Alumni map and My month use B's
numeral and chart rules inside A's tokens, and B's dark map. Why:
- 90% of use is quick, outdoors and on a phone (checking in, glancing at points), where A's contrast and calm win.
- The brief's references are strongest exactly where B is borrowed: trends and the map.
- Keeping one token system means light and dark stay equally complete.

**Token and kit changes:**
- **New tokens:** `--chart-1` (navy, or light navy in dark), `--chart-2` (steel blue `#5b7db8`), `--chart-3` (sage
  `#6f9b7d`), `--chart-grid`, `--map-land`, `--map-water`, `--map-dot` (= brass), `--surface-raised` (dark mode
  only).
- **Numeral style:** `.num-xl` (2.5rem condensed, tabular numbers).
- **New kit parts:** `StatTile` (value, unit, label, optional delta in words), `MiniBar`, `TrendLine` (inline SVG,
  no library), `ChartTable` (the accessible alternative), `MapView` (SVG, clustered), `DaySheet`, and
  `EventPreview`.

---

## 5. Access matrix

**Legend:**
- ✓ allowed
- S scoped to their category, cohort or group
- — denied (and absent from API responses)
- O own records only

Positions with switches keep today's behavior. Responsibilities are new and deliberately narrow.

| Action or sensitive read | Member | Alumnus | Officer, no switch | Officer with switch | Admin | Head CCA* | CCA* | GD Mktg* | GD Logistics* |
|---|---|---|---|---|---|---|---|---|---|
| Own points, attendance, requests | O | O (history) | O | O | O | O | O | O | O |
| Other members' points | — | — | ✓ view (today) | ✓ | ✓ | — | — | — | — |
| Roster list | — | — | ✓ view | ✓ | ✓ | — | — | — | — |
| Copy, create or revoke invitation link | — | — | — | `roster` | ✓ | — | — | — | — |
| Event check-in link, QR, replace | — | — | — | S `events_*` | ✓ | — | — | — | — |
| Check in with a link | ✓ | — | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Correct points | — | — | — | `points_correct` | ✓ | — | — | — | — |
| Another group's goals and photos | — | — | — | — (`challenges` sees challenge entries, not goals; verify) | — | — | — | — | — |
| Own monthly goal analytics | O | — | O | O | O | O | O | O | O |
| Directory basics | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Contact field set to "members and alumni" | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Contact field set to "officers" | — | — | ✓ | ✓ | ✓ | — | S cohort, if D1 allows | — | — |
| Alumni map | opt-in records | opt-in records | same | same | same | same | same | same | same |
| Bulk contact export | — | — | — | — (not built) | — | — | — | — | — |
| Assign responsibilities | — | — | — | `positions` | ✓ | S CCAs only, if D1 allows | — | — | — |
| GD resources and posts | — | — | — | `gd` / `posts` | ✓ | — | — | S | — |
| GD schedules and checklists | — | — | — | `gd` | ✓ | — | — | — | S |
| Settings, audit history, close semester | — | — | — | — | ✓ | — | — | — | — |

\* **Updated by D1 (26 Nov):**
- **CCA:** reads only their assigned members' names, photos, class year, points and attendance. No contact
  overrides, notes, roster or exports.
- **Head CCA:** the same reads for every CCA group, plus assigning members to CCAs and appointing or removing CCAs.
- **GD Marketing and GD Logistics:** one role with the `gd` powers (records and activities). The table's split
  between the two titles no longer applies.
- **Term:** all of these end at the May handover.

---

## 6. Technical plan

### 6.1 Data changes

All migrations are additive, from **V29**. Never V14. Back up and run the restore check before each one (local and
Supabase).

**Event times (V29):**
- Columns: `events.starts_at`, `events.ends_at`, nullable, then backfilled and set NOT NULL.
- Constraint: `ends_at > starts_at`. Index on `(semester_id, starts_at)`.
- Owner: officers with `events_*`, and calendar sync.
- Compatibility: readers fall back to `opens_at`. Forward fix: recompute from `opens_at`.

**Invitation links (V30):**
- Columns: `invitations.version INT DEFAULT 1`, `link_kind TEXT ('legacy','signed')`, `replaced_by UUID`,
  `ends_at`, `pending_cap`.
- Owner: roster.
- Sensitive: none, since the link is derived. The key lives in the environment.
- Legacy rows stay `legacy`.

**Event link rotation (V30):**
- Column: `events.share_version INT`. Owner: events.
- Replace writes a new `share_token` and audits it. Old tokens are rejected.

**Goal history (V31):**
- Columns: `goal_updates.logged_for DATE` (defaults to the Central day of `created_at`, backfilled the same way).
- New table: `goal_targets(goal_id, kind, target, effective_from)`, backfilled with one row from each goal's
  current target and `created_at`.
- Owner: the goal's owner.
- Sensitive: group-private, exactly like goals.
- Writes to targets go through `GoalService` only.

**Document metadata (V32):**
- Columns: `description`, `pinned`, `audience`, `steward_position`, `source`, `reviewed_at`.
- New table: `document_reports`.
- Owner: `posts` switch. Default audience: members.

**Responsibilities (V33):**
- Table: `responsibilities(id, member_id, key, scope_kind, scope_id, starts_on, ends_on, granted_by, revoked_at,
  revoked_by)`.
- Constraint: unique active (member, key, scope).
- New table: `cca_cohorts`, if D1 confirms cohorts.
- Owner: `positions` switch or Admin. Audited.

**Lifecycle (V34):**
- Column: `members.status`, backfilled from `active`.
- New table: `membership_history`.
- Owner: Admin and `roster`. Reports switch to `status='active'`.
- Recovery: the history table can replay any member's status.

**Alumni profile (V35):**
- New table: `member_work(member_id PK, employer, title, industry, metro_id, region, country, contact_email,
  contact_pref, mentoring, questions, confirmed_at)`.
- New table: `member_field_audience(member_id, field, audience)`.
- New table: `metros(id, name, region, country, lat, lon)`, seeded from Natural Earth.
- Sensitive: every contact field. Retention: deleted on request (§10).

**Amendments (V36):**
- Table: `amendments(id, clause, current_text, proposed_text, rationale, sponsor_id, status, poll_id, decided_by,
  decided_at, effective_on)`.
- Owner: `posts`, and ratification per D4.

**Slack (V37, later):**
- Table: `integration_deliveries(id, kind, subject_id, idempotency_key UNIQUE, status, attempts, last_error,
  created_at)`.
- Owner: officers. Never stores message bodies containing private data.

### 6.2 APIs (new or changed)

**Invitations:**
- `POST /api/officer/invitations/{id}/link` returns `{url}` and needs the `roster` switch. It's never logged.
  `Cache-Control: no-store`.
- `POST /api/officer/invitations/{id}/replace`.

**Event links:**
- `GET /api/officer/events/{id}/qr` (PNG, `access.event`).
- `POST /api/officer/events/{id}/share/replace`.
- `GET /api/officer/qr/{token}` returns 410 for one release, then is removed.

**Calendar:**
- `GET /api/events?from&to` returns `starts_at`/`ends_at` and a `span` for multi-day events.

**Points:**
- `GET /api/me/points/{category}?semester=` returns the ledger rows and a total computed in the same query.
- `GET /api/officer/attention`.

**Goals:**
- `GET /api/me/goals/month?month=2026-11` (owner only, §7).

**Responsibilities:**
- `GET /api/me/workspace`.
- `GET|POST /api/officer/responsibilities`.

**People:**
- `GET /api/people?q&industry&employer&grad_year&metro&mentoring` (filtered on the server by audience).
- `GET /api/people/map` (metro id, count, member ids; opt-in only).

### 6.3 Integrity rules
- Use transactions with row locks for one-time effects: redemption, check-in and rotation. Uniqueness lives in the
  database (attendance already does this).
- Concurrent edits: events and goals carry `edited_at`. A save with a stale value returns 409 "Someone else changed
  this; reload".
- Every response builder for people goes through one `Visibility` filter. A test asserts that hidden fields are
  absent from the JSON, not just empty.
- Logging: a request filter redacts `/check-in/*` and `/join/*` paths and never logs request bodies on those
  routes.
- Never use a destructive reset. Fixes go forward with new migrations.

### 6.4 Slack automation register (for when B14 "later" starts)

| Automation | Actor | Trigger | Audience | Content | Opt-out | Duplicate guard |
|---|---|---|---|---|---|---|
| Event announcement | Officer with `events_*` | Button | Org channel | Title, time, location, event URL | n/a | Key (event, announce) |
| Check-in open | System | Window opens | Org channel | "Check-in is open for X", no link | Setting, off by default | Key (event, open) |
| Weekly challenge | Leadership | Publish | Org channel | Challenge title and dates | Setting | Key (challenge, publish) |
| Review queue | System | Daily 9 AM, if items exist | Officer channel | Counts only | Setting | Key (date) |

Owner: the Admin of the semester. The credential is one webhook in the environment.

---

## 7. Analytics contract: My month

**Privacy:**
- Owner only. Officers, Leadership and group members can't open it. The API checks
  `goal.member_id = current user`.
- Group-visible goals and activity are unchanged.

**Definitions:**
- **Month:** a calendar month in Central Time, `[first day 00:00, next month's first day 00:00)`. The current month
  is partial: "26 of 30 days".
- **Log day:** `logged_for` (new), or the Central day of `created_at` for older rows.
- **Week:** Monday to Sunday, Central Time (the same rule the habit counter uses today). A week belongs to the month
  that contains its Thursday, so each week counts once per year. Weeks that cross a month edge are labeled
  "Oct 27 – Nov 2".
- **Target in force:** the `goal_targets` row with the latest `effective_from` on or before the week's Monday (for
  habits) or the month's last day (for count goals). Changing a target never rewrites earlier weeks.
- **Exclusions:** archived goals are excluded from months after they're archived, and restoring a goal brings its
  history back. Goals created mid-month count from their creation day. Corrections (negative `delta`) count on the
  day they correct, not the original day.

**Per goal kind:**

| Kind | Metric | Formula | Unit | Chart |
|---|---|---|---|---|
| Do it once | Status | Done in month (`completed_at` within the month) / done earlier / open | — | A status chip, no chart |
| Reach a number | Progress this month | Σ `delta` where `logged_for` is in the month; also the cumulative total at month end against the target in force | Member's unit ("books") | Cumulative line across the month, with the target line if set |
| Running count | Count this month | Σ `delta` in the month | Member's unit | Bars per week |
| Weekly habit | Weeks on target | Weeks in the month where Σ `delta` ≥ target in force, out of weeks in the month that had passed while the goal existed | weeks | Per-week bars against a target tick, labeled "3 of 4" |

**Interpretation rules** (each is also a fixture):
- No entry means **"Nothing logged"**, never "failed".
- A week before a goal existed is **"not tracked"**, not a miss.
- A logged zero (a note with delta 0) shows as logged.
- **A habit of 4 per week with 2 logs** shows "2 of 4 this week". It never counts days, and never shows "5 days
  missed".
- There's **no combined score** across goal kinds.
- Qualitative goals (Do it once with no measure) stay as status.

**Summaries at the top (at most 3):** goals completed this month; habit weeks on target, for example "7 of 9";
and "most consistent", meaning the habit with the highest share of weeks on target, only when there are 2 or more
habits.

**Comparison:** the previous month, only for the same goal, and only when both months are complete.

**Refresh:** computed per request from the logs. No stored summaries until a measured need, and if one appears,
summaries are rebuilt from the logs.

**Fixtures to write before any chart code** (`GoalMonthTest`):
1. A habit of 4 per week, 2 logs in one week, nothing else.
2. A target changed from 3 to 5 mid-month.
3. A backdated log and a correction.
4. A goal archived on the 10th and restored on the 20th.
5. A goal created on the 15th.
6. A week crossing month and DST edges (Nov 2026).
7. A goal spanning semesters.
8. A duplicate submission (same client request id).

**Owner input needed (D5):** the prior tracker example. The formulas above are the default until then.

---

## 8. PR sequence

Each PR is small, reviewed, has screenshots (phone, desktop, light, dark) for anything visible, and lists the
migration, tests run and rollback.

| # | PR | Depends on | Size |
|---|---|---|---|
| 0 | Phase 0 audit closure: resolve F2, F11, F12 and the Leadership-sees-goals check; inventory tests; test that member JSON never contains tokens | — | S |
| 1 | Redacting log filter for token paths; event QR by id with `access.event`; Download QR; old route 410 | 0 | S |
| 2 | Event link replace (V30 part) | 1 | S |
| 3 | Invitation signed links, list states, Copy/QR/Replace, legacy handling (V30) | 0, D3 default | M |
| 4 | Goal history columns (V31): data only, so collection starts early | 0 | S |
| 5 | Event `starts_at`/`ends_at` (V29) and import mapping | D2 default | M |
| 6 | Calendar chips, day sheet, preview, URL state, multi-day | 5 | M |
| 7 | Points ledger API and member ledger screen | 0 | M |
| 8 | Needs attention (member card and officer queue) | 7 | S |
| 9 | Check-in pilot fixes (whatever the pilot finds) | 1–3, pilot | S–M |
| 10 | Navigation: People and Resources | — | S |
| 11 | Document metadata and Report a problem (V32) | 10 | S–M |
| 12 | Responsibilities model and Workspace (V33) | **D1** | M–L |
| 13 | Lifecycle and alumni transition (V34) | **D6 (alumni audience)** | M |
| 14 | Alumni work profile, audiences, People filters (V35) | 13 | M |
| 15 | SVG alumni map | 14 | M |
| 16 | My month (API, fixtures, screen) | 4, **D5** | M–L |
| 17 | Constitution page and amendment records (V36) | **D4** for binding steps | S–M |
| 18 | Slack: Copy for Slack and channel links | — | S |
| 19 | Slack webhook announcements (V37) | **D8 (account owner)** | M |
| 20 | Handoff and semester checklists | — | S |

PRs 10, 11, 18 and 20 can go at any time. PRs 12–19 wait on the named decisions.

**Real-phone check-in pilot script (B6):**

| # | Who and what | Expected |
|---|---|---|
| 1 | Authorized officer opens the event, copies the link, shows the QR and downloads it | All work |
| 2 | Officer from another category opens the same event | No link, QR or Replace; the API returns 403 |
| 3 | Member, signed in, scans the displayed QR | Checked in, confetti once |
| 4 | Member, signed out, scans the downloaded QR | Google sign-in, then back to check-in and checked in |
| 5 | Scan before the window opens | "Opens at …" |
| 6 | Scan after the window closes | "Closed at …" |
| 7 | Double tap, refresh, reopen the receipt | One credit, no repeat confetti |
| 8 | Airplane mode at submit | "You're not checked in yet" |
| 9 | Weak signal (one bar or a throttled hotspot) | It succeeds or says it didn't |
| 10 | Return to the event the next day | Receipt shown |
| 11 | Cold start: first scan after 20 minutes idle on the hosted site | Record the time; it feeds D9 |

Record the phone models, OS versions and times. Report the results as *real-device evidence*, separately from
browser tests.

---

## 9. Risk and decision register

### Decisions

**Status 26 Nov 2026:** answered in `docs/decisions.md`.
- **Decided:** D1 (except what CCA stands for), D2, D3, D5, D6, D7, D8 (move to the existing org Google account),
  and D10.
- **Waiting on the pilot:** D9.
- **Parked for later:** D4 (likely a tally, then ratification).

The table below keeps the original questions for reference.

| # | Decision | Provisional default | Blocks |
|---|---|---|---|
| D1 | Actual duties, audiences and terms for Head CCA, CCA, GD Marketing and GD Logistics. Are Marketing and Logistics separate? | Nothing is built; §5 is a placeholder | PR 12 |
| D2 | Can check-in open before the event starts or stay open after it ends? | Yes: separate event time from window, with the window defaulting to the event time | PR 5–6 (the default lets work go ahead) |
| D3 | Group invitation lifetime and what the limit counts | Until an end date or revoked; counts approved members; 50 pending cap | PR 3 (the default lets work go ahead) |
| D4 | Constitution amendment rules: voters, eligibility date, quorum, abstentions, threshold denominator, deadlines, ties, ratifier, effective date | Tally only, "awaiting ratification" | Binding parts of PR 17 |
| D5 | The personal tracker to reproduce: example and behaviors | §7 formulas | PR 16 |
| D6 | Who sees alumni profiles and contact fields, and who manages alumni status | Members and alumni see opted-in basics; contact per field; Admin and roster manage status | PR 13–15 |
| D7 | Map scope: US metros only, or worldwide | Worldwide list, default view fits the data | PR 15 |
| D8 | Which organization-owned accounts own hosting, Google Cloud, Slack and the domain | Andrew's accounts for now (a risk, below) | PR 19, launch |
| D9 | Accept free-tier cold starts, keep the service warm during events, or pay for an always-on instance | Measure in the pilot (step 11), then decide | Launch |
| D10 | People or Group as a phone tab for officers | Group stays, People goes on Me | PR 10 |

### Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Cold start at an event makes check-in look broken | High on free tier | High | D9; pilot step 11 |
| A scoped role accidentally gets broad officer visibility | High if built as a position | High | B8 uses a separate table and checks; negative read tests |
| Invitation key lost or leaked | Low | Medium | Two-key rotation; replace-all procedure in §10 |
| Alumni contact data exposed by a missed filter | Medium | High | A single `Visibility` builder; per-field absence tests |
| Habit analytics read as failure and discourage members | Medium | Medium | §7 rules; owner-only; no combined score |
| Supabase free pauses after a week of inactivity (breaks, holidays) | Medium | High | A sleeping Render service doesn't touch the DB, so long breaks can pause it. Add a weekly health check that queries the DB (a free uptime monitor), document Supabase's restore button, and decide under D8/D9 |
| Live site deploys from a feature branch | Certain today | Medium | Merge PR #2 and hosting into `main`, then point Render at `main` |
| Single maintainer leaves | High over 2 years | High | §10 |

---

## 10. Legacy handoff plan

**Ownership (D8).** Move the following to an organization Google account that the President and Admin both control:
- Google Cloud project
- Render
- Supabase
- GitHub repo admin
- Slack webhook
- Domain (if bought)

Personal accounts stay collaborators, not owners. Record who holds what in `docs/accounts.md` (names of roles, never
passwords).

**Environment inventory (names only):**

| Variable | Purpose |
|---|---|
| `DATABASE_URL` (or `DATABASE_USER`, `DATABASE_PASSWORD`), `DATABASE_POOL_SIZE` | Database |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in |
| `PUBLIC_URL` | Links, QR codes |
| `INITIAL_OFFICER_EMAIL` | First officer, once |
| `PORT`, `SERVER_ADDRESS`, `FORWARD_HEADERS_STRATEGY`, `COOKIE_SECURE` | Server |
| `JAVA_TOOL_OPTIONS` | Memory sizing |
| `INVITE_LINK_KEY`, `INVITE_LINK_KEY_PREVIOUS` (new) | Invitation links |
| `SLACK_WEBHOOK_URL` (later) | Slack |

**Runbooks to write or extend.** Most exist and need hosted steps added.
- Deploy and roll back (`docs/deploy-render.md`).
- Backup and restore, including a Supabase restore drill each semester (`docs/backup-restore.md`).
- Semester rollover (the checklist from PR 20).
- Position and responsibility handoff, and offboarding: remove positions, end responsibilities, transfer account
  roles.
- Admin recovery: if no Admin remains, `INITIAL_OFFICER_EMAIL` plus a redeploy restores one. Document this.
- Invitation key rotation, and "replace all links" if the key leaks.
- Troubleshooting:
  - Check-in: wrong window, cold start, closed semester, already checked in.
  - Invitations: replaced, exhausted, wrong email.
- Dependency updates monthly (npm audit, Maven versions).
- Alumni data requests: a correction is self-service; a deletion is an Admin action that removes `member_work` and
  the audience rows and keeps attendance history (D6 confirms).

**Decision log.** Add `docs/decisions.md`: one line per decision with date, owner and the D-number above, starting
with the ten in §9.

**Annual succession.** Each spring the outgoing Admin names a successor in the app, walks the handoff checklist, and
transfers account roles before graduation.

---

## Definition of done for every PR from this plan
- Tests added and passing, named by type: unit, backend integration, mocked browser, packaged local, hosted, real
  device.
- The privacy rule for the change stated in the PR.
- The migration backed up and restore-checked first.
- Screenshots: phone and desktop, light and dark.
- Remaining limitations listed.
- Andrew told in this conversation when it's ready. No pushes without asking.
