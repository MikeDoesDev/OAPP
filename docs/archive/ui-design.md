> **Superseded.** The current design system is in `docs/design-system.md` and the code layout in `docs/frontend-guide.md`. The notes below are the original November 10–11 decisions, kept for history; the brand and installable-app sections still apply.

# Member portal design

React + TypeScript + Vite + Tailwind, with a local shadcn-style Button using Radix Slot and class-variance-authority. A components.json registry configuration and @ source alias allow additional shadcn components.

Use a quiet, light member portal: persistent desktop navigation, mobile horizontal navigation, category cards with both numbers and progress bars, officer form with explicit labels, and dedicated check-in confirmation. The skill search recommended a minimal dashboard style on its narrower second query. Its landing-page pattern and unrelated palette were rejected because this is an authenticated internal tool.

## Brand
One Army — Texas Aggie Men United. The OA mark is the primary image (the org's most-used logo); originals live in docs/brand/. Colors are sampled from both official logos, which agree exactly: navy #030048 and white.

- App assets in frontend/public are generated from the OA original: oa-mark.png (256px square navy tile, used as the sidebar/sign-in mark), favicon-32/64.png and apple-touch-icon.png. Regenerate from docs/brand/oa-mark-original.png if the logo changes; do not redraw it.
- Light theme: --primary #030048 (white text 19:1), primary hover #1d1a74.
- Dark theme: --primary #c9c7ff, a light tint of the brand hue (9.4:1 on dark panels); primary buttons use #0d0b33 text, hover #e3e2ff. The navy tile gets a 1px outline in dark mode.
- App name: "One Army Points". The sign-in card shows "One Army · Texas Aggie Men United".

Use 44px touch targets, visible focus, reduced motion support and text alongside completion colors. Browser tests assert no full-page horizontal overflow on desktop and iPhone-sized screens. Test fixtures are synthetic and exist only in e2e tests, not in the application.

## Installable app (PWA) and phone layout
- frontend/public/manifest.json makes the site installable: name "One Army Points", home-screen label "One Army", standalone display, OA navy theme. Icons icon-192/512 and a maskable 512 (mark inside the 80% safe zone) are generated from docs/brand/oa-mark-original.png. index.html adds the manifest link and iPhone home-screen tags; viewport-fit=cover so the tab bar can respect the iPhone home indicator.
- Installing requires the site to be served over HTTPS at a real address; localhost on a laptop cannot be installed on members' phones. No service worker yet: the app is online-only, so nothing is cached and there is no stale-data risk.
- Install suggestion (InstallHint): on the progress page only. Android and desktop Chrome get a one-tap Install button (beforeinstallprompt); iPhone has no install API, so it shows Share > Add to Home Screen. Hidden once installed (standalone display) or dismissed (remembered per device).
- At 760px and below, sidebar navigation is replaced by a fixed bottom tab bar (TabBar): Progress, Attendance, Group, plus Officer for officers. Visible labels are short; accessible names match the desktop sidebar ("My Group", "Officer Portal"). The page reserves bottom padding so content never sits under the bar.

