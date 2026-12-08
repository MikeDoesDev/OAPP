# Wave 5 plan: feels like a real app

Written 8 December 2026 from Mike's list of what the app should become, with the lead's view on each idea. Engineers
read section 2 of [delivery-plan.md](delivery-plan.md) (how we work), sections 3 and 4 there (deploy checklist and PR
template), section 4 here (this wave's shared rules), and their own task below.

**The goal, in Mike's words:** the app should work like a new-generation phone app, like Instagram or Snapchat. Every
tap works and responds right away. Nothing slides sideways, wobbles or zooms by accident. Everything is spaced
evenly and works together, with the same buttons, interactions and animations everywhere.

## 1. What Mike asked for, and where it lands

| # | Mike asked for | Task | Branch |
|---|---|---|---|
| 1 | Screens never move sideways like a web page; every screen stays put | T19 | `fix/locked-screens` |
| 2 | People cards run off the side of the screen | T19 | (same task: same cause) |
| 3 | Cards too close together, Me crowded; one cohesive feel | T20 | `design/spacing-system` |
| 4 | A One Army loading screen on launch, filling until the app is ready | T21 | `feat/launch-screen` |
| 5 | Home: a "Coming up" card with the next three events | T22 | `feat/coming-up` |
| 6 | Gladiator Dash on the main points card, with dots; tap to open the full card and request | T23 | `feat/gd-scoreboard` |
| 7 | Everything quick and app-like: taps, swipes, sheets, transitions | T24 | `feat/app-feel` |
| 8 | Choose to share email, phone, Venmo/Zelle with members | T25 | `feat/contact-sharing` |
| 9 | Profiles like Slack and Discord | T26 | `feat/profile-v2` |
| 10 | An accountability buddy who can see your points (marked "coming soon" until officers agree) | T27 | `feat/accountability-buddy` |

## 2. Where the lead would do it differently

Mike asked to be challenged. The plan already uses these versions; the reasons are here, so he can overrule any of them.

1. **Lock sideways movement, not zoom.** Agreed: nothing should ever scroll or slide sideways. That's a bug in each
   case (something wider than the screen), and T19 fixes the causes and adds a test so it can't come back. But
   **pinch-to-zoom should stay**:
   - iPhones ignore "no zoom" settings anyway.
   - Blocking zoom fails people who need larger text (an accessibility rule we follow, plan 2.5).
   - The real annoyances are the **accidental** zooms: iPhone zooms in when you tap a small text box, and double-tap
     zooms a page. T19 removes both. The result feels locked without locking anyone out.
2. **Gladiator Dash dots come from the server, not the design.** "5 dots for calls" is today's number, but decision 2 on
   the officer sheet may change it. The dots draw whatever the server says (5 calls, 1 Blitz, 3 activities today).
   On a narrow phone, 9 small marks next to a label get cramped, so the row puts the label on top and the three
   small tracks below, the same rhythm as the Service, Brotherhood and Leadership rows.
3. **One "Coming up" card instead of two cards.** Progress already has "Next chances to earn points". Two event cards
   on Home would repeat each other. T22 replaces it with one **Coming up** card: the next three events, each labelled
   with its points ("+2 Service") or "Mandatory" or "No points". If none of the three earns a point you still need,
   one line underneath says when the next one is.
4. **Launch screen: the honest kind.** It appears instantly (before the app's code downloads) and disappears the
   moment Home is ready, never later. Two notes:
   - A fill can't know real progress, so it loops gently until ready, then completes and fades.
   - After a quiet stretch, the free server takes 30–60 seconds to wake. After 4 seconds the screen says so, so nobody
     thinks the app froze.
   - **Left-to-right fill** is recommended over "water": crisp, smooth on old phones, easy to keep tidy. Water is
     possible but heavier, and wobbles at low frame rates.
5. **Contact sharing per item, plus one switch for everything.** One checkbox for "all my sensitive info" is simple,
   but people often want to share a phone and not a Venmo. T25 gives a **"Share my contact info with members"**
   switch that turns on everything, with a checkbox per item (email, phone, Venmo, Zelle) under it. All are off by
   default. Profile details (CC class, major, graduation and so on) stay visible to every member, as today.
6. **Accountability buddy: mutual consent, and hidden until officers turn it on.**
   - Seeing someone's points is personal. Today only the member and officers can (D6, D14). So a buddy pair is
     **opt-in on both sides**: one invites, the other accepts, and either can end it at any time.
   - The pair sees **each other only**, never a list or ranking.
   - Officers decide whether to run it (decision 17), with a switch that's off by default.
   - **"Coming soon" placement:** a teaser on Home for a feature members can't use yet takes space from things they
     can use. The recommendation is a small "Coming soon: accountability buddies" line on Me, not Home, while the
     switch is off. Mike can choose Home if he wants the buzz.
7. **Profiles like Slack and Discord, without becoming a social network.** Borrow:
   - a header with a color band
   - name, pronouns and status
   - an "About me"
   - role badges (position, group, class)
   - socials as icon chips
   - contact items you tap to copy
   - editing in one tidy sheet with a live preview

   Skip uploaded banners, custom emoji and nitro-style extras: more storage and moderation for little gain.

## 3. Order of work

Waves 3 and 4 finish first (T10, T11, T9, T15, T18, T8a are running or in review). Then a **new lead** starts Wave 5
(lead playbook, section 9).

| Step | Tasks (run together) | Why this order |
|---|---|---|
| 5.1 | **T19** locked screens · **T21** launch screen · **T25** contact sharing | Small and visible. Almost no shared files: global CSS and People; index.html and app start; profile backend and Me settings. |
| 5.2 | **T20** spacing system | After T19: both touch the base styles. Before the new screens, so they're built on it. |
| 5.3 | **T22** coming up · **T23** GD on the scoreboard · **T24** app feel | All on the T20 system. T22 and T23 both touch Progress (different sections, small merges). T23 waits for T15 (recap banner on Progress). |
| 5.4 | **T26** profile v2 · **T27** accountability buddy | T26 needs T20 and T25. T27 needs T20, and T22/T23 for the Home card. T27 ships behind its switch. |

## 4. Shared rules for this wave (on top of plan 2.5)

- **Phone first.** Check every changed screen at 320, 375, 390 and 430 px wide, in light and dark, with large text
  (200%). Put screenshots at 375 px, light and dark, in the PR: before and after for changed screens.
- **Nothing wider than the screen.** T19 adds a Playwright check that every screen has no sideways overflow at
  320 px. Every task keeps it green.
- **Spacing and type from the T20 scale only** (after T20 merges): no one-off margins or font sizes.
- **Motion:** 150–250 ms, ease-out. Everything respects reduced motion (instant or fade only). No animation blocks a tap.
- **Feedback within 100 ms:** every tap shows a pressed state at once. Saves update the screen at once and roll back
  with a clear message if the server says no.
- **Tap targets 44 px**, labelled controls, visible focus (unchanged).
- **Privacy rules hold.** Anything that changes who sees what updates `/privacy` (and `LAST_UPDATED`),
  `docs/guide/privacy-notice.md` and `docs/decisions.md` in the same PR.

## 5. Task specs

### T19: Locked screens (no sideways movement) · `fix/locked-screens`

**Why.** On a phone, some screens slide sideways or have cards running off the edge (People today). It looks broken
and makes the app feel like a web page instead of an app.

**How it makes the app better.** Every screen stays exactly in place. Only lists and pages scroll, and only up and
down, the way a phone app behaves.

**What changes and why.**
- **Find and fix each cause.** For each screen, find what is wider than the screen (fixed widths, long words, emails
  and URLs that don't wrap, tables, grids with minimum column widths, negative margins) and fix it at the source:
  `min-width: 0` on flex and grid children, `overflow-wrap: anywhere` for emails and links, responsive grids.
  **People** first.
- **Safety net, not a cover-up:** `overflow-x: clip` on the page root, so a future bug can't move the whole page while
  the test (below) still catches it.
- **No accidental zoom:**
  - form fields at 16 px or larger (iPhone zooms in on smaller ones)
  - `touch-action: manipulation` on the app (no double-tap zoom, no tap delay)
  - pinch-zoom stays (section 2.1)
- **No stray scroll effects:** `overscroll-behavior` set so the page doesn't rubber-band or drag the whole app when a
  list hits its end; `-webkit-tap-highlight-color: transparent`; no text selection on buttons and tab bars.
- Deliberately sideways things (a photo strip, a chip row, the semester recap's swipeable cards from T15) scroll
  inside their own box with momentum and `overscroll-behavior-x: contain`, never the page. Keep them working.

**Tests.** A Playwright test that visits every screen (member, officer and alumni, with the existing mocks) at 320 and
375 px and asserts `scrollWidth <= clientWidth`. A People test with long names and emails. The axe scan stays green.

**Done when.** No screen can be moved sideways on a phone, People fits at 320 px, and the test guards it.

---

### T20: Spacing and component system · `design/spacing-system`

**Why.** Cards sit too close on some screens and Me is crowded. Each screen grew its own spacing, so the app doesn't
feel like one thing.

**How it makes the app better.** Even rhythm everywhere: the same gaps, the same card and row shapes, the same
buttons, so the app looks calm and deliberate and new screens look right by default.

**What changes and why.**
- **Tokens** in the theme:
  - **Spacing:** 4, 8, 12, 16, 24, 32, 48. Gaps between cards 16, between sections 24, inside cards 16.
  - **Type:** one scale (caption, body, title, large title).
  - **Radius and elevation:** one radius set and one elevation style for cards and sheets.
- **Components:** one Card, one Row (icon, title, detail, trailing), one Section header, one set of Buttons (primary,
  secondary, quiet, destructive), all with pressed and disabled states. Replace the one-off versions screen by screen.
- **Me first**, then every member screen, then officer screens. Visual changes are spacing and consistency only, not a
  new look.

**Tests.** Before and after screenshots of every screen (375 px, light and dark) in the PR. Visual checks pass. The
T19 overflow test and the axe scan stay green.

**Done when.** Every screen uses the tokens and components, Me is evenly spaced, and no one-off spacing is left.

---

### T21: Launch screen · `feat/launch-screen`

**Why.** Opening the app shows grey placeholder blocks, and after a quiet stretch the free server takes up to a minute
to wake with no explanation. A branded launch screen makes the first second feel intentional.

**How it makes the app better.** A clean One Army launch that lasts exactly as long as needed, explains slow starts,
and hands over to a ready Home screen with no flash or jump.

**What changes and why.**
- **The mark:** the full One Army logo (the OA mark, "ONE ARMY", a rule, "TEXAS AGGIE MEN UNITED"), white on navy.
  The source is [`docs/brand/one-army-wordmark-original.png`](brand/one-army-wordmark-original.png) (1387 × 351).
  Trace it to SVG paths with a tracer such as potrace; don't redraw it or set it in a font (docs rule: never redraw
  the logo). Check the trace by overlaying it on the original at 2× scale. If a faithful trace doesn't fit the size
  budget, say so in the PR with the sizes.
- **Instant:** inline SVG and CSS in `index.html` (no JavaScript needed), centered on the navy background, matching
  `theme-color`, light and dark. It replaces today's grey placeholder blocks.
- **The fill:** the wordmark fills left to right with gold on a loop until the app is ready, then completes and fades
  out (300 ms). Reduced motion: no fill, just a soft fade.
- **Ready means:**
  - the session check has answered
  - the first screen's data has loaded, or failed (then the screen shows its normal error)

  React signals ready, and the launch screen never waits beyond that. Lazy screens load later as usual.
- **Slow start:** after 4 s, a quiet line appears: "Waking up the server. This can take up to a minute after a quiet
  stretch." After 60 s: "Still waking up…" with a Try again button.
- **Shown once per launch,** never on in-app navigation. iPhone Home Screen app: add startup images in the navy color,
  so there's no white flash before it.

**Mike's answers (8 Dec).** Left-to-right fill. The logo is the existing original in `docs/brand/`.

**Tests.** Playwright: the screen shows, then hands over to Home when the session and the first data answer. The slow
message appears with a slowed API. Reduced motion shows no fill. A size check: `index.html` stays small (inline SVG
under 10 KB).

**Done when.** Cold and warm launches both look smooth, with no flash, no jump and no artificial delay.

---

### T22: "Coming up" on Home · `feat/coming-up`

**Why.** Members open the app to answer "what's next?". Today Home only lists events in categories they still need,
so general meetings, Silver Taps and other mandatory events don't show.

**How it makes the app better.** One glance shows the next three things on the calendar, what each is worth, and
which are mandatory. As one finishes, the next slides in.

**What changes and why.**
- Replace "Next chances to earn points" on Progress with **Coming up**: the next three events that haven't ended (open
  now first, then by start time).
- Each row shows:
  - a date block (day and date) and the time
  - the title
  - a label: "+2 Service" (category color) if it earns points, "Mandatory" if it's mandatory without points,
    otherwise "No points"
  - "Check-in open" when it is
- Tap a row to open the event.
- **The needed-points hint:** if none of the three earns a category the member still needs, one line underneath reads
  "Next chance for Service: Food bank, Thu 4 Dec", linking to that event.
- When the semester has nothing left: "Nothing else on the calendar yet."
- Data comes from the events list the screen already loads (no new endpoint). The list refreshes on its CALM tier
  and the moment an event ends, so the next one appears.

**Tests.** Unit: the selection (ordering, three max, labels, the hint rule). Playwright: the card with mixed events,
the hint, the empty state, and tapping through. Axe scan.

**Done when.** Home shows the right next three events with clear labels, and the old card is gone.

---

### T23: Gladiator Dash on the points card · `feat/gd-scoreboard`

**Why.** Gladiator Dash is a requirement like Service, Brotherhood and Leadership, but it sits in its own big card
further down, and requesting from it keeps that card large all the time.

**How it makes the app better.** All four requirements read together in one place at a glance. The detail and the
request button open only when wanted.

**What changes and why.**
- **A fourth row on the scoreboard** (the main points card): "Gladiator Dash" with its status, then three small tracks
  drawn from the server's numbers:
  - **Calls:** one dot per required call, filled as made (5 today)
  - **Blitz:** one long bar, filled when done
  - **Activities:** one dot per required activity, filled as done (3 today)
- Label on top and tracks below on narrow screens; one line where there's room.
- Screen readers hear "Gladiator Dash: calls 3 of 5, Sponsorship Blitz done, activities 1 of 3".
- **Tap the row:** a bottom sheet slides up with today's full Gladiator Dash card (`GdOwnRows`: what's done, what's
  left, and the request actions). Swipe down or tap outside to close.
- Remove the separate Gladiator Dash card from Progress. Change the hint on Point requests to "ask from Gladiator Dash
  on Progress".
- Only members with Gladiator Dash data see the row (the same rule as the card today).

**Tests.** Unit: track drawing for various required counts (decision 2 can change them). Playwright: the row, the sheet
opening and closing, a request from the sheet, a screen-reader label check. Axe scan.

**Done when.** The row reads correctly at 320 px, the sheet does everything the old card did, and the old card is gone.

---

### T24: App feel (interactions and motion) · `feat/app-feel`

**Why.** Even when fast, the app still behaves like a web page in places: sheets you can't swipe away, instant screen
swaps with no sense of direction, tabs that reload and lose their scroll position.

**How it makes the app better.** It behaves like the apps members use all day: taps respond at once, sheets slide and
swipe, tabs remember where you were, and screens appear without waiting.

**What changes and why.**
- **Bottom sheets:** a drag handle, swipe down to close (with velocity), the phone's Back closes the sheet before
  leaving the screen, focus is trapped and returned. One shared sheet component, used everywhere.
- **Screen transitions:** the View Transitions API where supported. A short slide for drill-in and back, a cross-fade
  for tabs, nothing with reduced motion. Never delays a tap.
- **Tabs remember:** switching tabs keeps each tab's scroll position and loaded data. Tapping the current tab scrolls
  to the top (like Instagram).
- **Instant next screen:** when the app is idle, prefetch the other tabs' code and their first data (T8's follow-up),
  so a tab tap shows content, not a skeleton.
- **Pressed states** everywhere (scale or tint, under 100 ms). Optimistic updates for small actions (cheers,
  reactions, marking read).
- **Pull to refresh** on Progress, Events and Group (respects the T8 tiers).
- **No layout shift:** images and cards keep their space while loading.

**Tests.** Playwright: swipe-to-close (touch emulation), Back closes a sheet, tab scroll is kept, tapping the current
tab scrolls to the top, pull to refresh, reduced motion. A tap-to-paint budget check on Progress → Events with warm
data.

**Done when.** The interactions above work across the app on iPhone and Android sizes, with reduced motion respected.

---

### T25: Contact sharing · `feat/contact-sharing`

**Why.** Members are mostly friends and want to reach each other. Today emails are shown only to their owner, phone
sharing is a single option, and Venmo/Zelle is visible only to finance officers.

**How it makes the app better.** Each member decides, in one place, what contact details other members can see. Off
by default, clear, and easy to change.

**What changes and why.**
- **Always visible to members (unchanged):** name, photo, status, bio, CC class, major, graduation, birthday,
  socials.
- **Sharable, off by default:** email, phone (today's option moves here), Venmo, Zelle.
- **Me → Privacy → "Share my contact info with members":** one switch that turns all four on, with a checkbox per
  item under it.
- **Shared items show on the profile** in a Contact section: tap to copy, or open mail, phone or Venmo.
- **Who sees them:** active members and alumni (Mike, 8 Dec). Officers keep what they see today.
- **Migration:** `V<next>__contact_sharing.sql` adds `email_visible` and `payout_visible` (BOOLEAN NOT NULL DEFAULT
  false). Keep `phone_visible`. Additive only.
- **Which email:** the member's contact emails if they set any, otherwise the sign-in email.
- **Venmo/Zelle:** the member's saved payout method (`member_payout`). Sharing never exposes past reimbursement
  requests.
- **Privacy:** update `/privacy` ("Who can see what"), `docs/guide/privacy-notice.md`, and add a D-entry in
  `docs/decisions.md` ("emails are shown only to their owner" becomes "unless the owner shares them").

**Mike's answer (8 Dec).** Alumni can see shared contact details too.

**Tests.** Java: each item hidden by default, shown when on, never to signed-out users. Alumni follow Mike's answer.
Payout sharing doesn't leak reimbursements. Playwright: the master switch and the per-item boxes, the Contact
section, copy. Axe scan.

**Done when.** Members control each item, profiles show exactly what's shared, and the privacy page says so.

---

### T26: Profiles, version 2 · `feat/profile-v2`

**Why.** Mike likes how Slack and Discord let people present themselves. Ours works, but it reads like a form.

**How it makes the app better.** A profile people enjoy setting up and that tells you who someone is at a glance.

**What changes and why.**
- **View:**
  - a header band in a color the member picks (presets from the One Army palette)
  - large photo
  - display name, pronouns (optional) and status
  - role badges: officer position, group and class year (from the data, not typed)
  - "About me"
  - socials as icon chips with handles
  - the Contact section from T25
  - "Member since"
- **Edit:** one sheet with sections (Basics, About, Socials, Contact sharing) and a live preview at the top. Saves
  instantly per field with a quiet "Saved".
- **Migration:** `V<next>__profile_v2.sql` adds `accent` (TEXT, one of the preset keys) and `pronouns` (TEXT, at most
  40 chars), both optional. Additive.
- People list cards pick up the accent and badges (still fitting at 320 px, T19).

**Needs Mike.** Pronouns: yes, optional (Mike, 8 Dec). Which palette presets (the thread proposes six from
the brand colors).

**Tests.** Java: field limits and presets. Playwright: viewing, editing with preview, the People card. Axe scan.
Screenshots in the PR.

**Done when.** Viewing and editing match the spec, look right at every width and theme, and the People list shows the
new cards.

---

### T27: Accountability buddy · `feat/accountability-buddy`

**Why.** Nobody should fall behind without a friend noticing, not only the President or VP. Mike wants members to look
out for each other: seeing a buddy's points, nudging them toward the next event, keeping attendance above 40%.

**How it makes the app better.** Personal accountability between friends, built into the app, without public
rankings and without anyone's points shown to someone they didn't choose.

**What changes and why.**
- **Switch:** `buddies_enabled` (TOGGLE, default off). While off, members see "Coming soon: accountability buddies"
  on Me (section 2.6) and nothing else. Officers can preview it.
- **Pairing:**
  - From Me, a member invites one active member (search by name). The other accepts or declines.
  - One buddy per member per semester to start. Officers can raise it later.
  - Either can end it at any time, quietly (the other sees "no buddy", never "removed you").
  - Alumni can't take part.
- **What a buddy sees** (only each other):
  - points per category against the requirement
  - pace status (on track, behind, at risk: the existing `PacePolicy`)
  - attendance rate this semester
  - the buddy's next events in categories they still need

  Never their requests, absences, photos or anything else.
- **Nudges:** a "Check in" button sends the buddy an in-app notification: "<name> is checking in. Next Service event:
  Food bank, Thursday." At most one a day per pair.
- **Alerts:** the Home buddy card turns amber when the buddy is behind pace or their attendance falls below
  `buddy_attendance_alert_percent` (NUMBER, default 40).
- **Migration:** `V<next>__buddies.sql`: `buddy_pairs` (id, semester_id, member_a, member_b, status
  PENDING/ACTIVE/ENDED, invited_by, created_at, accepted_at, ended_at), with one active pair per member per semester.
  Additive.
- **Privacy:** update `/privacy` (a buddy sees what's listed above, only with consent from both). D-entry. Decision 17
  on the officer sheet.

**Needs officers (decision 17).** Run it at all? Member-chosen pairs, officer-assigned pairs, or both? One buddy or
up to two? The 40% line. These are settings or small changes, so the code is built to the recommended defaults and
waits behind the switch.

**Tests.** Java: invite, accept, decline and end. Only pair members see each other's data (403 otherwise). Alumni
excluded. The nudge rate limit. Switch off means no endpoints answer. Playwright: the whole flow, the amber state, the
"coming soon" line while off. Axe scan.

**Done when.** With the switch on, two members can pair, see exactly the listed data, nudge, and end it. With it off,
only "coming soon" shows.

## 6. Mike's answers (8 December)

1. **Launch screen:** left-to-right fill, using the logo already in `docs/brand/` (T21).
2. **Contact sharing:** alumni can see shared contact details too (T25).
3. **Buddy "coming soon":** on Me, not Home (T27).
4. **Profiles:** pronouns as an optional field (T26).
5. **Pinch-zoom:** kept. Only the accidental zooms are removed (T19).

## 7. Officer sheet additions

- **Decision 16** (added by T18): how long receipts and payout details are kept.
- **Decision 17** (add with T27): accountability buddies: on or off, who picks pairs, how many, and the attendance
  alert line.
