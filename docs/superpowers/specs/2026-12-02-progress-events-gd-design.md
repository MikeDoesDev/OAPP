# Progress, event tools, requests and Gladiator Dash: design (December 2026)

Andrew's ideas from 2 December 2026, settled through seven rounds of questions. This spec covers all three phases.
Each phase gets its own implementation plan in `docs/superpowers/plans/` when it starts. Phase 1's plan is
`2026-12-02-phase-1-progress-and-navigation.md`.

## Decisions at a glance

| # | Question | Decision |
|---|---|---|
| 1 | Where does My attendance go? | Onto Progress. The scoreboard stays first; a **My record** section at the bottom holds history, Request points and your requests. |
| 2 | Where does the streak go? | A strip at the bottom of the "Keep showing up" card, under the three categories. |
| 3 | Bar colours | Green = attended, red = missed, **yellow = waiting for an officer** (excuse or point request), **gray = approved excuse**. |
| 4 | Which events? | The bar shows the **last 8 mandatory** events. The **percentage covers the whole semester** and resets each semester. |
| 5 | What does the percentage count? | **All held events** with check-in (mandatory or not) in the semester. |
| 6 | "High attending member" | A **High attendance** badge at or above a threshold officers set (default 80%). |
| 7 | Requirements | A plain card again (no folding), listing only **upcoming** restricted events; each row opens the event page. Met ones stay, marked **Met**. Hidden when there are none. |
| 8 | Gladiator Dash card | Three rows (Calls, Sponsorship Blitz, Qualifying activities), each with progress, its own request button, and its waiting requests. |
| 9 | Call requests | **One call per request**: person's name, company (optional), date, how it went. Each approval adds one call. |
| 10 | Qualifying activities | Become **calendar events typed Gladiator Dash**, replacing the separate list. The form lists them, plus "Not on the calendar" (event name and date). |
| 11 | GD check-in | Checking in at a Gladiator Dash event **counts automatically**; requests are only for missed check-ins and off-calendar events. |
| 12 | Sponsorship Blitz | **Always a request** with officer review (when, which run or companies, detailed notes). Blitz-typed events prefill "Which run did you go on?" |
| 13 | Requests screen | **Tabs by area**: All · Service · Brotherhood · Leadership · Gladiator Dash · Absences, with counts. Officers see only the tabs they can decide; President and VP see all. |
| 14 | GD reviewers | Positions with the GD permission (**President and VP; not Fundraising**) plus holders of the GD Marketing and GD Logistics responsibilities. |
| 15 | Social, Treasurer, Fundraising | **No request tabs** unless Admin grants an area in Roles. Social stays an officer with no oversight of any area (its "all events" switch comes off). |
| 16 | Excused absences | **Routed by area** like point requests: the area's chair plus President/VP. Events with no area go to President/VP. |
| 17 | Bulk edit: selecting | **Edit events** enters select mode (button becomes Cancel); a search box plus **Select all shown**; a bar shows "12 selected · Edit events". |
| 18 | Bulk edit: event types | **One type per event**: Service, Brotherhood or Leadership (with a point value), Gladiator Dash, Sponsorship Blitz, or none. |
| 19 | Bulk edit: past check-ins | **Members keep what they earned**; the form warns how many events already have check-ins. |
| 20 | Mandatory without points | Any event can be mandatory. A zero-point mandatory event still uses **QR check-in**, counts in the bar and the percentage, and needs an excuse if missed. |
| 21 | Officer tools on event pages | Shown to officers who manage **that event's area** (Service chair → Service events; President and VP → all; Admin → all). Never to members. |
| 22 | Which tools | **Show QR and link**, **Assign points**, **Edit event**, and "**14 checked in**" linking to live attendance. |
| 23 | Tab bar | **Progress · Events · My Group · People · More** for everyone. **Officer Portal is first in More**, and More shows a count when decisions are waiting. **Me** opens from your photo. |
| 24 | Top bar | Photo top-left (Me), semester picker in the middle, **OA logo top-right opens notifications** with a badge. Scrolling down fades the bar to just the photo and logo; scrolling up brings it back. |
| 25 | Semester picker | Stays in the top bar and fades with it. |
| 26 | Rollout | **Three phases**, each tested, shown to Andrew and pushed only with his OK. |

## Why these choices (UX research)

- **Combine Progress and My attendance.** Two pages answered one question ("where do I stand?"). One page with
  the summary first and the detail below follows progressive disclosure, without hiding the detail behind folds,
  which Andrew found clumsy in the Requirements card.
- **Plain cards over folds.** Accordions suit long, rarely needed content
  ([NN/g](https://www.nngroup.com/articles/accordions-on-desktop/)). Requirements are short and time-sensitive, so
  they show as a plain card again.
- **Yellow means "waiting".** One meaning per colour; an approved excuse is gray because it doesn't count against
  you. Each square also carries its words for screen readers, so colour is never the only signal.
- **Tabs by area, not by position.** Most officers hold one role. Per-position tabs would show tabs nobody can act
  on. Area tabs give the same routing (a SCR Friday request reaches the Service chair, President and VP) with no
  empty tabs.
- **Five tabs plus More.** Hidden navigation is used far less: 57% versus 86% for visible
  ([NN/g](https://www.nngroup.com/articles/hamburger-menus/)), and tab bars top out at five items
  ([Smashing](https://smashingmagazine.com/2017/05/basic-patterns-mobile-navigation)). The daily destinations stay
  visible. Officer Portal goes first in More, with a count so waiting decisions aren't missed.
- **Fading top bar.** A header that gets out of the way while reading and returns on scroll up is the established
  phone pattern ([NN/g, sticky headers](https://www.nngroup.com/articles/sticky-headers/)). The photo and the
  logo stay put, so Me and notifications are always one tap away.
- **Bulk edit.** Select mode, Select all, an action bar, and a clear "what changed" message
  ([NN/g, bulk actions](https://www.nngroup.com/videos/bulk-actions-design-guidelines/)). Search makes "all Still
  Creek games" a two-tap selection.
- **One call per request.** Each call is approved or denied on its own, and the form stays short on a phone.

## Phase 1: Progress and navigation

**Progress page, top to bottom:**
1. **Scoreboard** ("Keep showing up, Alex"), unchanged above, plus an **attendance strip**:
   `🔥 4 in a row · 83% of events this semester` and a **High attendance** badge at or above the threshold. Below
   that, the bar of the last 8 mandatory events (green, red, yellow, gray), the oldest on the left.
2. **Needs your attention** (unchanged).
3. **Requirements** card: only upcoming restricted events, each row a link to its event page, with a Met or
   Not yet badge. The event page itself is unchanged.
4. **Gladiator Dash** card (unchanged in Phase 1; reworked in Phase 3).
5. **Next chances to earn points** (unchanged).
6. **My record**: the semester recap, **Missing points?** (Request points and your requests), and your check-in
   history by month. This is today's My attendance page, moved.

**Rules for the numbers:**
- **Streak:** consecutive attended mandatory events from the latest. Excused and waiting ones neither break nor
  extend it (today's rule, extended to "waiting").
- **Semester percentage:** attended ÷ (held events with check-in − excused − waiting), this semester only. Late
  check-ins count as attended; optional events you skipped count as not attended. Calendar-only entries and
  cancelled events don't count.
- **High attendance:** a percentage at or above the setting `attendance.high_percent` (70, 75, 80, 85 or 90;
  default 80). No ranking of members; privacy is unchanged.

**Pages and addresses:**
- `/attendance` opens Progress scrolled to My record, so old links and notifications still work.
- The Events page loses its attendance card and its "My attendance" button.
- The desktop sidebar loses "My attendance".

**Navigation:**
- **Phone tab bar:** Progress · Events · My Group · People · More, for members and officers alike.
- **More page:** Officer Portal (officers only, with the waiting count), Documents, Bulletin, Polls,
  Notifications. The More tab shows the officer's waiting count as a badge.
- **Me:** reached from your photo in the top bar (phone) or the sidebar (desktop).
- **Phone top bar:** photo left, semester picker centre, OA logo right (opens the notifications sheet and carries
  the unread count). After 64 px of downward scrolling, the bar's background and the semester picker fade out
  (150 ms); the photo and logo stay. Any upward scroll brings it all back. With reduced motion it switches without
  animation.
- **Desktop:** unchanged apart from the removed sidebar link.

## Phase 2: Event types and officer tools

**Event types (one per event):** Service, Brotherhood or Leadership (with points 0–1000), **Gladiator Dash**
(counts as a qualifying activity; no category points), **Sponsorship Blitz** (listed in the Blitz request form; no
category points), or **none** (calendar-only or attendance-only).

**Mandatory:** any event, independent of type and points. A zero-point mandatory event keeps QR check-in, counts
in the attendance bar and percentage, and missing it needs an excuse (decided by President and VP when it has no
area).

**Data:** one migration (V38). `events.category` and `attendance.category` gain `Gladiator Dash` and
`Sponsorship Blitz`. Mandatory no longer requires points. Category totals count only Service, Brotherhood and
Leadership attendance.

**Bulk edit (Officer Portal → Events):**
- **Edit events** enters select mode: checkboxes on each row, the button becomes **Cancel**, and a search box and
  **Select all shown** appear.
- A bar shows "12 selected · **Edit events**". It opens a sheet with **Type** (Service, Brotherhood, Leadership,
  Gladiator Dash, Sponsorship Blitz) and **Points** (for the first three only), and nothing else.
- On save, one server call updates every selected event in one transaction, audited per event.
- A toast reports "12 events updated". If some already had check-ins: "3 already had check-ins; those members
  keep their points."
- Only events the officer may manage can be selected; others show a lock.

**Officer tools on event pages (Events tab and calendar):** a card visible to officers who manage that event's
area, with:
- **Show QR and link**
- **Assign points** (or Change points)
- **Edit event**
- "**N checked in**", linking to live attendance

The server checks the same permission on every call, so a member who types the address gets nothing.

**Permission defaults (migration):**
- Social loses its "all events" switch; it keeps bulletin posts.
- Fundraising loses its GD switch.
- Admin can change any of these in Roles.

## Phase 3: Requests by area and Gladiator Dash

**Member side, Gladiator Dash card:**
- **Calls · 3 of 5 · [Log a call].** Form: Who did you call (name), Company (optional), When (date, not in the
  future), How did it go (20–1000 characters).
- **Sponsorship Blitz · not yet · [Request].** Form: When did you go (date), Which run (a Blitz event from the
  calendar, or "Other run or companies" with text), Notes on the run (at least 150 characters, up to 2000; the
  form shows a counter).
- **Qualifying activities · 1 of 3 · [Request].** Form: pick a Gladiator Dash event from this semester's
  calendar, or choose "Not on the calendar" and give the event name and date.
- Each row lists that member's waiting requests (Waiting, Approved, Denied with the officer's note).
  Withdrawing works like point requests today.

**Data (V39):**
- A `gd_requests` table: kind CALL / BLITZ / ACTIVITY, the fields above, status PENDING / APPROVED / DENIED /
  WITHDRAWN, the decider, a decision note, and timestamps.
- Approving updates `gd_status.calls` (+1) or `gd_status.blitz`, or records an activity completion.
- Qualifying activities move from `gd_activities` to Gladiator Dash events. This semester's completions are kept:
  each existing activity becomes a Gladiator Dash event (marked as created from the old list), and its completions
  carry over. Checking in at a Gladiator Dash event records a completion automatically.

**Officer side, Requests:**
- Tabs All · Service · Brotherhood · Leadership · Gladiator Dash · Absences, each with a waiting count.
- An officer sees the tabs for the areas their position or responsibility can decide; President and VP see all.
- Absences route by the event's area (the area's chair plus President and VP); events with no area go to
  President and VP.
- The GD tab shows calls, Blitz and activity requests with all their fields.
- Approve or deny with a note, exactly as point requests work today; everything is audited.

## Open details (sensible defaults chosen; easy to change later)

- High-attendance threshold: default 80%, set in Settings → Attendance.
- Blitz notes: at least 150 characters.
- A member can have at most 10 waiting GD requests, the same limit as point requests.
- The attendance bar's last-8 window is fixed (not a setting).
