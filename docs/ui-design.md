# Member portal design

React + TypeScript + Vite + Tailwind, with a local shadcn-style Button using Radix Slot and class-variance-authority. A components.json registry configuration and @ source alias allow additional shadcn components.

Use a quiet, light member portal: persistent desktop navigation, mobile horizontal navigation, category cards with both numbers and progress bars, officer form with explicit labels, and dedicated check-in confirmation. The skill search recommended a minimal dashboard style on its narrower second query. Its landing-page pattern and unrelated palette were rejected because this is an authenticated internal tool.

Current navy/neutral colors are provisional. The source logo download hit a Windows extended-attribute incompatibility; its exact pixels have not been inspected. OP is an explicit placeholder, not the organization's supplied logo. Replace it and extract exact brand tokens before visual sign-off.

Use 44px touch targets, visible focus, reduced motion support and text alongside completion colors. Browser tests assert no full-page horizontal overflow on desktop and iPhone-sized screens. Test fixtures are synthetic and exist only in e2e tests, not in the application.
