# Mobile UX plan: easy to open, easy to use (November 2026)

dashbOArd is meant to be a phone app people open for a few seconds: check points, check in, see what's next,
post to their group. This plan sets the next round of work to make that feel effortless. It combines your requests,
an audit of the current phone screens (the 34-screen tour at 390 px, `e2e/tour.spec.ts`), and the UXCam mobile UX
guide (uxcam.com/blog/mobile-ux).

For every screen we ask the guide's four questions:

- What did this person come here to do?
- What's working against them (one hand, bad signal, distracted)?
- What can the phone do for them?
- How will we know it worked?

**Status:** plan only; nothing here is built yet. Everything builds on Phases 0–5 (branch `feature/phase-0-audit`).

---

## Your questions first

### Why do people have to sign in every time they open the app?

**Cause:** this is a cookie setting, not the host. Two things combine:

1. **The sign-in cookie has no expiry date.** `application.yml` sets no `max-age`, so the browser treats it as
   "for this visit only". iPhones especially throw these cookies away when an installed web app is fully closed, so
   the next open starts signed out.
2. **The default "Sign out after this long without activity" is 30 minutes** (Admin → Settings). Even with the app
   open, a member who checks it once a day gets signed out every time.

**Fix (item 1 below):**
- A cookie that lasts (30 days, renewed whenever the app is used).
- A **"Keep me signed in on this device"** option on the sign-in screen, on by default.
- A longer idle limit for kept sessions.
- **Sign out** stays one tap away on Me, and officers can still choose a shorter limit.

Google also remembers the account, so even when a session does end, signing in is one tap.

### Would Vercel be better?

**No.** Vercel wouldn't change this, because the cookie settings above are the whole problem. Vercel also can't run
this server as it is: the Spring Boot server needs to stay running, and Vercel runs short-lived functions. It would
mean rewriting the backend.

The hosting issue that does affect the phone feel is the **free Render plan sleeping**: the first open after a quiet
stretch takes about a minute. That's decision D9: wake it before events, or pay about $7 a month for an always-on
server. It's separate from staying signed in.

### Colors

Your palette (30 Nov) is a six-step blue gradient:

| Name | Hex |
|---|---|
| Deep | `#03195b` |
| Royal | `#0b2cb1` |
| Electric | `#1951fc` |
| Sky | `#3781fc` |
| Light sky | `#5b9bfd`. The image labels the fifth step `#3781fc` again, probably a typo. This value is light enough that deep text on it reaches 5.8:1, so it carries the dark-mode buttons. Change it if you know the real one. |
| Ice | `#cbe9fd` |

Item 6 applies it. Contrast is checked against WCAG AA (4.5:1 for normal text).

| Use | Light mode | Dark mode | Contrast |
|---|---|---|---|
| Page background | White and a very pale ice tint | Near-black navy (`#0a0f1f`) | — |
| Scoreboard and headers | Deep, with a soft deep→royal gradient as the one bold moment | Same | White text 16:1 |
| Main buttons | Electric, white text | Light sky `#5b9bfd`, deep text (sky itself is 4.4:1, just under AA) | 5.8:1 / 5.8:1 |
| Links and pressed states | Royal | Ice | 10.4:1 / 15:1 |
| Selected chips and badges | Ice background, deep text | Royal background, ice text | 12.8:1 / 8.3:1 |
| Accents, charts, map dots | Sky (shapes only, never small text: 3.7:1 on white) | Sky | — |
| **Done** (item 2) | Green `#15803d` | Green `#4ade80`, also on the scoreboard | 5.0:1 / 9.3:1 on deep |

**Brass goes away.** "On pace" becomes an ice marker, so blue means "in progress" and green means "done".

**Kept from today:**
- **Logo:** the OA logo stays as it is.
- **Problem colors:** red for problems and amber for "pending" stay. They're status colors with words, not
  decoration.

**Not adopted everywhere:** the glossy glass look in the reference. It's used only as the subtle gradient on the
scoreboard, because glass effects on every card hurt readability and speed on mid-range phones.

---

## Priority 1: what you asked for

Effort: **S** about a session, **M** 2–3 sessions, **L** more.

### 1. Stay signed in (S)
- **Persistent cookie:** 30-day, renewed on each use. Spring Session already stores sessions in the database, so
  they survive server restarts and deploys.
- **Sign-in screen:** "Keep me signed in on this device", on by default. Turning it off keeps today's short session
  for shared computers.
- **Settings:** the idle-limit setting gets a separate "kept on this device" value, defaulting to 30 days.
- **Acceptance:**
  - Sign in on an iPhone, add to Home Screen, fully close the app, and reopen it the next day: still signed in.
  - Signing out on one device doesn't sign out others.

### 2. Progress: clearer cards, and green for done (S)
**Remove the cramped link:** "Where these came from" currently wraps one word per line under each number. It goes
away; **the whole category card becomes the button** and opens the same breakdown. A small chevron and the screen
reader name ("Service: 2 of 6 points, see where they came from") show it's tappable.

**Green for done:** brass (yellow) currently means two things, "on pace" and "complete". Done becomes a
high-contrast green everywhere it appears:
- the Progress bars
- the requirement bars
- the Gladiator Dash checklist
- the "Complete" badges

Brass stays only for the on-pace marker. The navy scoreboard needs a brighter green than the white cards to pass
contrast, so the theme gets two shades. The word "Complete" always appears too, so color is never the only signal.

**Acceptance:** each card opens its breakdown with one tap. A complete category is green with the word Complete, in
light and dark, at 4.5:1 contrast or better.

### 3. Events: Google Calendar–style views, week first (M)
**Views:** Schedule (today's list), Day, 3 Days, **Week (default)** and Month. The app remembers the last one you
chose, and the address keeps it (`/events?view=week&day=…`), so Back and refresh work like they do now.

**Day, 3 Days and Week:**
- Hours run down the side, events are blocks, and the current time is a line.
- On a phone, Week uses short day labels and event blocks that show the title, and tapping a block opens the event.
- Swipe left and right, or use the arrows, to move by a day or week. Today jumps back.

**Month:** the current month grid stays exactly as it is, as the "show me everything" option.

**Acceptance:**
- Every event can be opened in every view without hovering.
- Week is readable at 360 px.
- Swipe and the arrows do the same thing.
- Multi-day and all-day events sit in an all-day row at the top.

### 4. The group as a shared space (M)
**Posting:** today Activity is an automatic log of goal updates and comments. Members get a **message box at the
top of Activity**, and everyone in the group can post to it.

**Reactions:** posts, goal updates and comments all get the same small set of reactions (👍 ❤️ 🔥 💪 😂). Tapping
one shows who reacted.

**Privacy stays the same:**
- Only the group sees it.
- Being an officer doesn't open other groups.
- Authors can edit or delete their own posts.
- Photos stay optional.

**New posts:**
- They appear within about 15 seconds while the screen is open, using the same refresh the app already does. No
  extra services, free plan friendly.
- A dot on the Group tab shows unread posts.

**Acceptance:**
- A post from one member shows for the rest of the group within 15 s.
- People in other groups and officers outside the group can't read it, even by calling the server directly.
- Reactions toggle, one per kind per person.

**Decisions for you:** photos in posts (yes/no), and whether posts notify (in-app only to start).

### 5. If it looks tappable, it is (S–M)
**Rule:** anything that looks like a link or card (a person's name, a group, an event, a checklist item) opens its
details. Anything that isn't tappable stops looking like it is.

**Found in the audit:**

| Where | Today | Fix |
|---|---|---|
| Leadership Portal → Groups | Group cards with members; nothing happens on tap | Tapping a group opens it: members as links to their profiles, plus "move" and "remove" for Leadership Officers. Never their goals: privacy is unchanged. |
| Leadership Portal → challenge standings | Group cards look like buttons | They open the same group view |
| Progress → Gladiator Dash card | Circles look like checkboxes you can tick | They become status icons, and the card opens a sheet: what each item means, who records it, and what's still available |
| Names in activity feeds, attendance lists, requests, notifications | Some are links, some aren't | Every person's name opens their profile; every event title opens the event |
| Events list | Rows are links (good) | No change |

**How we keep it true:**
- A short check list in the definition of done.
- A test that walks the main screens and flags cards and names that aren't links.

### 6. The new blue palette (S–M)
- Move the last few hard-coded colors (calendar dots, attendance strip, map) into theme tokens.
- Apply the mapping from "Colors" above in the one tokens file, light and dark.
- Check every pairing against 4.5:1 (an automated contrast check already runs in light and dark).
- Take before-and-after screenshots of all 34 screens, phone and desktop, for you to review before it ships.

---

## Priority 2: from the UXCam audit

Ordered by how much each helps someone using one hand on a bad connection.

| # | Finding on the phone screens | Guide principle | Change | Effort |
|---|---|---|---|---|
| 7 | Group tabs don't fit: "My month" wraps to a second row | Navigation fits the screen | Tabs become a single scrollable row, or My month moves into the Goals header | S |
| 8 | The tap highlight is turned off, and many controls have no pressed state | Feedback on every tap | One shared pressed state for buttons, rows, chips and cards (a quick darken or scale, off under reduce motion). Every save already shows a toast. | S |
| 9 | Some targets are under 44 px: calendar day chips, "+N more", map dots on phones, small text links | Tap targets 44 px, 8 px apart | Enlarge the hit areas (not necessarily the visuals), and keep the city list as the phone path on the map | S |
| 10 | Progress is long: scoreboard, needs attention, requirements, Gladiator Dash, next chances, missing points | One main thing per screen; show the rest later | Lead with the scoreboard and "Needs your attention"; fold the rest into short summaries that expand | S–M |
| 11 | Me is long (profile, work, links, notifications, calendar, app settings) | Layered experience | Group it: Profile · Work · Settings · Sign out, with sections opening as needed | S |
| 12 | The first open after a quiet stretch can take a minute (free plan) | Speed targets: main content in 2.5 s, taps answer in 200 ms | Decide D9. Add a lightweight skeleton for the app shell so the screen never sits blank. Measure on a mid-range phone. | S (+ D9) |
| 13 | No way to search events, and People search only matches what's loaded | Search patterns | Events gets the same search-as-you-type filter as People; People remembers your last filters | S |
| 14 | Install and sign-in | Show value first; permissions only when needed | Keep the install hint after first use, never before; ask for camera only when someone taps Check in | S |
| 15 | Text at 200% and screen readers | Accessibility | Test the five main screens at 200% text and with VoiceOver; fix what breaks | S |

**Already good:**
- **Pinch zoom:** allowed.
- **Form text:** 16 px, so iPhones don't zoom in.
- **Bottom tab bar:** 5 or fewer items.
- **Feedback:** every save shows a toast.
- **Offline:** an offline banner, and nothing pretends to succeed offline.
- **Back:** real addresses, so Back works.
- **Accessibility:** passes in light and dark.

---

## How we'll know it worked

The guide says to measure what people actually do. With no paid analytics (strict privacy, no third-party
scripts), we'll use two things:

- **The real-phone pilot** (`docs/phase-1-release.md`) and **five to seven members on their own phones** after each
  release. Watch them do the core tasks:
  - check points
  - check in
  - find an event this week
  - post to the group
  - find a person
- **Optional, decision for you:** simple counts kept on our own server, with no personal data. For example, how
  often people sign in again, how often check-in fails, and which screens get opened. That would tell us whether
  item 1 fixed signing in.

## Order of work

1. **Item 1:** stay signed in. It's the biggest daily annoyance.
2. **Items 2 and 5:** Progress cards, green for done, tappable everything. Small changes that are visible every day.
3. **Item 3:** calendar views.
4. **Item 4:** the group feed and reactions.
5. **Items 7–11:** tabs, pressed states, tap targets, shorter Progress and Me.
6. **Item 6:** the new blue palette. It can move earlier if you'd rather see it first; it doesn't depend on the
   others.
7. **Items 12–15:** speed, search, install, accessibility checks.

Each step is its own commit, tested on desktop and phone, with screenshots. Nothing is pushed or deployed without
asking.

## Decisions needed

| # | Question | Suggested default |
|---|---|---|
| U1 | Default Events view | Week |
| U2 | Keep the list view as "Schedule" | Yes |
| U3 | Photos in group posts | Not at first |
| U4 | Group posts notify members | In-app dot only |
| U5 | How long people stay signed in on their own phone | 30 days, renewed on use |
| U6 | Simple usage counts on our own server | Yes, no personal data |
| U7 | Color palette | Your blue gradient (30 Nov), mapped as in "Colors"; brass retired |
| U8 | The fifth swatch's real value (labeled `#3781fc` twice) | Used `#5b9bfd` (light sky) for now; it carries dark-mode buttons. Open: swap in the real value if you have it. |
