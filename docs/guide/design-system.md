# Design system

How One Army Points looks and behaves, as built. Read this before adding a screen. The short version: navy and
white, Archivo type, flat white surfaces, one bold moment per screen, and every screen assembled from the same
small set of parts.

Sources of truth in the code:

| What | Where |
|---|---|
| Colors, type, base elements, the original screens | `frontend/src/styles.css` |
| Shared parts (dialogs, toasts, tables, fields) | `frontend/src/styles/kit.css`, `frontend/src/components/` |
| Screen-specific styles, grouped by feature | `frontend/src/styles/screens.css` |
| Brand originals (never redraw the logo) | `docs/brand/` |

## Brand

- **Navy & Gold** (chosen 7 Dec 2026), matched to the OA mark. The standalone OA mark is the primary logo.
- **Which navy:** the app uses OA Navy `#070552` (`--oa-navy`); the brand PNGs in `docs/brand/` keep the mark's own
  `#030048`.
  - **OA Navy `#070552`** (`--oa-navy`, `--board`): the scoreboard.
  - **Royal `#1f1c85`** (`--royal`, `--primary`): links, the active tab, chips, card name tags.
  - **Gold `#f2c14e`** (`--gold`): the main button, the "on pace" tick, and things that are *earned*. Never
    decoration. **Deep Gold `#d9a52b`** (`--gold-deep`, `--attention`) is for "needs attention" edges, shapes only.
  - **Midnight `#11142b`** text on near-white `#f6f5f1`; **Slate `#6b6f85`** for lines and icons.
  - Dark mode: navy-black page `#0b0c1e`, navy cards `#14162e`, periwinkle `#aeb6ff` for links and chips, the same
    gold button.
  - Contrast (checked against WCAG AA): text 16.6:1, muted text 6:1 or more, royal on white 13.4:1, gold button
    text 11.2:1, status tags 5.6:1 or more; in dark mode every pair is 7:1 or more.
- **Archivo** variable font, self-hosted. Condensed widths for headings and numbers, normal width for reading.
- No gradients, shadows on surfaces, or decorative illustration. The one flourish is the faint chevrons in the
  corner of the navy boards.

## Brand assets and the installable app

- App icons in `frontend/public` (`oa-mark.png`, `favicon-32/64.png`, `apple-touch-icon.png`, `icon-192/512.png` and
  a maskable 512 with the mark inside the 80% safe zone) are generated from
  [`docs/brand/oa-mark-original.png`](../brand/oa-mark-original.png). Regenerate them if the logo changes; never
  redraw it.
- `frontend/public/manifest.json` makes the app installable: name "One Army Points", home-screen label "One Army",
  standalone display. The **Add to Home Screen** suggestion waits until someone comes back on a later day; Chrome and
  Android get an Install button, iPhone gets Share → Add to Home Screen steps.
- The app never asks for the camera, location or notifications.

## Tokens

Use tokens, never raw colors. Every token is redefined for dark mode in one place (`[data-theme="dark"]`).

- **Color:** `--navy`, `--primary`, `--on-primary`, `--ink`, `--muted`, `--bg`, `--surface`, `--surface-2`,
  `--line`, `--line-strong`, `--gold`, `--button-bg`/`--on-button`, and four status pairs: `--success`/`--success-bg`, `--warning`/`-bg`,
  `--danger`/`-bg`, `--info`/`-bg`.
- **The navy board** stays navy in both themes: `--board`, `--board-text`, `--board-muted`, `--board-line`.
- **Profile color presets** (T26): six named presets in `frontend/src/features/me/accents.ts` (`ACCENTS`), each a
  light and a dark value at least 4.5:1 against `--surface`. Give an element the `accented` class and
  `style={accentStyle(key)}`; inside it `var(--profile-accent)` is the color for the theme. Use them for anything a
  member colors (the profile band, People cards, Wave 6 goals); never a free color picker, never raw values.
All layout tokens live in one block at the top of `styles.css` (T20). No raw spacing, font sizes or radii in
stylesheets; the exceptions are listed under "What is not a token" below.

- **Space:** 4, 8, 12, 16, 24, 32, 48, named by multiples of 4: `--space-1`, `-2`, `-3`, `-4`, `-6`, `-8`, `-12`.
- **Rhythm:** `--gap-cards` (16) between cards, `--gap-section` (24) between sections and before a subsection
  inside a card, `--card-pad` inside a card (16 on phones, 24 from 761px up).
- **Type:** `--text-caption` .875rem (meta lines, hints), `--text-body` 1rem, `--text-title` 1.2rem (every h2),
  `--text-large-title` (the h1). `--text-micro` .75rem is for badges, tab labels and calendar chips only. Numbers
  that are the point of a card use `--text-headline` 1.6rem, `--text-number` 2.4rem or `--text-display` 3.4rem.
- **Radius:** `--radius-xs` 4 (bars, tiny chips), `--radius-sm` 8 (inputs), `--radius` 12 (buttons, rows),
  `--radius-lg` 16 (cards, sheets, dialogs), `--radius-xl` 24 (the navy boards), `--radius-pill`.
- **Elevation:** cards are flat with `--card-border` (a hairline). Only things that float (sheets, dialogs,
  toasts, the bulk-edit bar) get `--shadow-pop`, over `--scrim`.
- **Motion:** `--motion-press` 80 ms (pressed states), `--motion-quick` 150 ms (fades, tints), `--motion-move`
  220 ms (things that travel, like sheets), always `--ease-out`. No raw durations in new CSS.

**What is not a token, on purpose:** control and icon sizes (44px tap targets, avatar and icon widths), layout
offsets above 48px (the 96px tab-bar clearance, the 74/82px indent that lines notes up with event text), the
navy boards' giant numbers (check-in 4–4.6rem, the recap's `clamp()` sizes), the projector QR screen's
`clamp()` sizes, positions (`top`, `inset`) and hairline nudges, and form fields' `max(16px, 1em)` (iPhone zoom).

## Status colors always come with words

| Meaning | Tone | Examples |
|---|---|---|
| Good, finished | success | Attended, Approved, Complete, Valid, Active |
| Needs attention, in between | warning | Pending, Late, Excused, Credit removed, A little behind |
| Problem | danger | Missed, Denied, At risk |
| Happening now, informational | info | Check-in open, Open, Unread |
| Part of the brand | brand | Mandatory, Officer |
| Everything else | neutral | Withdrawn, Cancelled, Optional |

Use `<Badge tone="…">`. A badge is never the only way a state is shown to a screen reader: the word is in it.

## Layout

- **Phone first.** Design at 390px, check at 360px, then desktop. No page scrolls sideways; tests enforce it
  (`expectNoSidewaysScroll`, and `locked-screens.spec.ts` on every screen at 320 and 375px).
- **Locked screens.** Pages scroll only up and down. When something is wider than the screen, fix it where it
  starts: `min-width: 0` on flex and grid children, `grid-template-columns: minmax(0, 1fr)` on a grid used as a
  stack, `overflow-wrap: anywhere` for emails and links, and let tags wrap or move to the next line. The page root
  clips sideways overflow (`#root { overflow-x: clip }`) only as a safety net; the tests turn it off. Something meant
  to scroll sideways (a chip row, the recap cards) scrolls inside its own box with `overscroll-behavior-x: contain`.
- **No accidental zoom.** Form fields are 16px or larger (iPhone zooms into smaller ones), and double-tap zoom is off
  (`touch-action: manipulation`). Pinch-zoom stays, for people who need larger text.
- **Shell:** bottom tab bar on phones: **Progress · Events · Group · People · More**, the same for members and
  officers (alumni get People · Me). The Officer Portal is first in More; your photo in the top bar opens Me, and
  the OA logo opens your updates. Sidebar on desktop. At most five tabs. Documents, bulletin, polls,
  reimbursements and updates live under More.
- **Page:** one `<PageHeader>` (the only `h1`, an optional line of context, an optional back link, the primary
  action). Then sections. Maximum content width 1180px.
- **One primary action per screen**, as the gold button (`variant="primary"`). Everything else is secondary or
  quiet.
- **Sections, not nested boxes.** A `Card` (`.panel`) is a white surface on the grey page. Don't put a panel inside a panel;
  use a divider or a `.subsection` if you must group inside one.
- **One bold moment per screen** at most: the Progress scoreboard, the check-in board. Most screens have none.
- **Touch targets** are at least 44px. Compact table buttons are 36px on desktop only.

## Parts (`frontend/src/components/`)

The four parts every screen is built from. New screens should need nothing else for layout.

**Card** (`kit.tsx`): a white surface, `--card-pad` inside, `--gap-cards` to the next one. Never a card in a card.
```tsx
<Card aria-labelledby="me-account">
  <SectionHeader id="me-account" title="Account" />
  <p className="muted small">Your Google sign-in comes from the officer roster.</p>
</Card>
```

**SectionHeader** (`kit.tsx`): a card's h2, or its named chip when given an `icon`, with an optional `action` on the
right. `Section` is a Card with a SectionHeader, for the common case:
```tsx
<Section title="Reimbursements" icon={Receipt} action={<Link to="/more/reimbursements">See all</Link>}>…</Section>
```

**Row** (`kit.tsx`): one line of a card: optional round `icon` (tinted by `tone`) or another `leading` element (an
event's `DateTile` on Coming up), a `title`, an optional `detail` line, an optional `trailing` value, badge or button. `to` makes the whole row a link and `onClick` a button; both
end in a chevron. Rows go in `<ul className="card-rows">` and are split by hairlines; use
`<ul className="card-rows pairs">` for label-and-value rows.
```tsx
<ul className="card-rows">
  <Row to="/members" icon={Contact} title="People" detail="Find members and see how to reach them" />
</ul>
<ul className="card-rows pairs">
  <Row title="Service" trailing={<>2 / 6 <PaceBadge pace={s.pace} /></>} />
</ul>
```

**Button** (`ui/button.tsx`): four variants, each with hover, pressed (a quick press-in plus a darker fill, instant
under reduced motion) and disabled states. `primary` (gold) is the one main action on a screen; `secondary` is
outlined; `quiet` is text only; `destructive` is for anything that takes points or access away. `asChild` wraps a
`Link`.
```tsx
<Button>Save work details</Button>
<Button variant="secondary" onClick={signOut}>Sign out</Button>
<Button variant="quiet">Withdraw</Button>
<Button variant="destructive">Confirm removal</Button>
```

The other parts:

| Part | Use it for | Notes |
|---|---|---|
| `PageHeader` | The top of every screen | `back={{to, label}}` for detail pages |
| `Badge` | Status | See the table above |
| `Field` | Every labeled input | `hint`, `error`, `optional`; wires label, help and error for screen readers |
| `Sheet` | A form or detail opened from a button | Bottom sheet on phones (drag handle, swipe down to close), centered panel on desktop |
| `Dialog` | Small centered modal | Used by confirm. Like `Sheet`, the phone's Back closes it first |
| `useConfirm()` | "Are you sure?" | Never `window.confirm`. Title is a question naming the action; the confirm button repeats the verb |
| `useToast()` | Feedback after an action | `toast.success('Approved')`: same verb as the button |
| `DataTable` | Any table | A table on desktop, labeled cards on phones. Mark one column `primary` and the buttons column `actions` |
| `TabLinks` | Sections that have their own address | `variant="sub"` for a second row inside a section |
| `Segmented` | A 2 to 4 way switch | e.g. List / Calendar |
| `Fold` | A card that is one line until opened | The summary says the useful part |
| `EmptyState` | Nothing to show yet | Say why it's empty and what to do next; add an action when there is one |
| `Skeleton`, `SkeletonRows` | Loading | Shape them like what is coming |
| `ErrorMessage` | A failed load or save | Announced to screen readers |

## Patterns

**Forms.** Put a form behind a button and open it in a `Sheet`, unless it is one field. Labels above inputs.
Required is the default and unmarked; optional fields say "(optional)". Errors appear next to the field or at the
bottom of the form, in the sheet, and the sheet stays open. On success the sheet closes and a toast confirms.

**Consequential changes.** Show the effect before it is saved ("Service points: 4 → 6"). Ask for a reason when the
change is audited. Use a confirm dialog for removals; use the danger button for anything that takes points or
access away.

**Feedback.** Every successful action gets a toast. Never show success for something the server did not confirm:
a failed check-in says "You're not checked in yet", and one saved with no signal says "Saved on this phone. You
are NOT checked in yet."

**Loading, empty, error.** Every list has all three. A new member with no activity must see what the screen is for
and one next step.

**Lists.** A row that opens something is a link with a chevron. Buttons on a row sit under it on phones.

**Home cards** (`frontend/src/styles/cards.css`). Each card on Progress is a digital card whose purpose shows at a
glance. A small chip names it: an icon and the name in a rounded pill (`CardChip`, or `Section`/`Fold` with
`icon`). Each row starts with a round icon tinted by what it means, the title has its status tag top-right, and
one quiet meta line follows (items separated by trailing dots). Numbers stay small. Rows inside a card are split
by hairlines, never boxed. The scoreboard keeps its big numbers: it is the one bold moment.
On Events, each past event is its own card (`PastEvents.tsx`): the date tile takes the status tone, and an attended
card shows what it earned and the semester total it brought you to, under a bar that gains a block per event.

**Navigation.** Every screen has a real address (`frontend/src/app/App.tsx`). Use `<Link to>` so the phone's back
button and "open in new tab" work. When a screen is added, add its first path segment to `AppRoutes.java` and
`PortalController.java` on the server, or a refresh on that screen will 404.

**Offline.** The banner appears by itself when a request can't reach the server. Only check-ins are saved and
sent later (the banner counts them; see [events-and-check-in.md](events-and-check-in.md)); nothing else is queued.
When the app is opened with no network at all, `OfflineStart` shows instead of the shell: a check-in to save, or a plain
"You're offline" with Try again.

**Motion.** Sheets slide up, dialogs and toasts fade in, the confetti falls once. Motion is 150–250 ms, ease-out,
and never blocks a tap. All of it is off under "reduce motion" (instant, or a fade at most).

**Changing screens** (`lib/router.tsx`, `kit.css`). Only the screen area moves, with a View Transition: deeper
screens slide in from the right, Back slides them out, and a change of tab cross-fades. A tap during a transition
ends it at once, and nothing moves under reduced motion or where the browser has no View Transitions (or, on Back,
when the phone already animated it). New screens get this for free through `navigate` and `Link`.

**Tabs remember where you were** (`app/tabMemory.ts`, phone tab bar). Each tab returns to the last screen open in it,
scrolled where you left it. Tapping the tab you are on goes to its first screen, then to the top.

**Pull to refresh** (`app/PullToRefresh.tsx`, T40). Progress, Events and Group load again when pulled down from the
top. The screen follows the finger with rubber-band resistance and opens a space above it with the One Army mark
(`app/OneArmyMark.tsx`, the launch screen's trace) in a ring that fills as you pull. Let go once the ring is full and
the space stays open with the ring turning until the screen has loaded (at least 400 ms), then the screen slides back.
With reduced motion the screen doesn't move: the mark fades in over its top and the ring pulses instead. Touch only;
a pull from inside a sheet, a sideways swipe or a pull below the top of the page is left alone. Wrap a whole screen in
`Screen.tsx`, not a part of one.

**Quick actions show at once.** A cheer, a reaction or "mark as read" changes the screen before the server answers,
and goes back with an error toast if the save fails: use `optimistic(update, save)` from `useLiveQuery`. Anything
that costs points or can't be undone still waits for the server.

**No jumps while loading.** Photos have a fixed frame (`aspect-ratio`) so the page doesn't move when they arrive.

**Pressed states.** Everything tappable answers the touch within 100 ms, from `kit.css`, not per screen: controls
(buttons, tabs, chips, rows) press in and darken; whole cards that open something darken and give a little; anything
else (a link in a sentence, a fold's summary) dims. Under reduced motion nothing moves, only the darken or dim. A new
kind of control joins the list in `kit.css`.

**Sheets and Back** (`components/Dialog.tsx`). Every `Sheet` and `Dialog` gets this without extra props:
- The phone's Back closes the top sheet or dialog before it leaves the screen, and so does Escape: only the top one.
  After a sheet is closed in the app (X, Escape, Save), the next Back still does something you can see, and a link
  inside a sheet takes the sheet's place in the history, so Back returns to the screen under it.
- On a phone a sheet has a drag handle and swipes down to close: past a third of its height, or a quick flick. It
  only starts from the top of the sheet's content; scrolling up, sideways rows and the photo cropper are left alone.
- Focus moves in, is trapped, and returns to the button that opened it.

**Words.** Plain and specific. Say what will happen ("They will no longer be able to sign in"), not what the
system calls it. Times are always Central Time. Points stay points; never hours.

## Accessibility floor

- WCAG 2.1 AA. `e2e/a11y.spec.ts`, `e2e/completion-a11y.spec.ts` and `e2e/officer-tools.spec.ts` scan every screen
  with axe in light and dark, on desktop and phone, and must report zero violations. These scans catch a lot, but
  they are not a full accessibility review: they can't judge whether a label makes sense or a flow is usable with a
  screen reader.
- Visible focus on everything (`:focus-visible`), 3px.
- Dialogs use the browser's own `<dialog>`: focus moves in, is trapped, Escape closes, focus returns to the opener.
- A control's accessible name contains its visible text.

## Checking a design change

```
cd frontend
npm run build
npx vitest run
npx playwright test
TOUR=1 TOUR_OUT=<folder> [TOUR_THEME=dark] npx playwright test e2e/tour.spec.ts
```

The tour screenshots every main screen with demo data (`e2e/support/demo.ts`) on desktop and phone. Add every new
screen to it, and look at the pictures.
