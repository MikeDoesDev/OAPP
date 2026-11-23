# OA member experience — implementation handoff

Prepared November 19, 2026 against local main at `d8cb930`. Recheck the starting revision before editing.

Local implementation and test results are recorded in [Member experience verification](member-experience-verification.md).

## Outcome and priorities

A new member can introduce themselves, reconcile their points and find a leadership group from their phone. A returning member can reach Me from their picture on either screen size. Build the member journeys first. Workshop the broader visual changes on a real iPhone after those journeys work.

Use one primary action per screen. On Me it is **Edit profile**. On an unassigned member's Group screen it is **Request a group**. On an assigned member's screen it is **Log progress** when they have an open goal, or **Add a goal** when they have none. My attendance stays the home for point requests and decisions.

## Two owners and one integration path

| Owner | Owns | Deliverable per phase |
|---|---|---|
| Claude Code | Member and officer interactions, copy, responsive React views, shared styles, UI fixtures and Playwright journeys | A working screen with loading, empty, pending, failure and saved states. Include phone and desktop screenshots. |
| Codex | Spring/JDBC services, Flyway migrations, identity and visibility rules, transactions, backend tests and final integration | A tested data contract using the existing roster and permissions. Include a migration check, fixtures that match actual responses and the integrated result. |

This assignment follows the work. The visual track needs frequent interaction review. The data track needs consistent rules across the profile, directory, officer tools and onboarding. Either agent can review the other's results.

Start from two local worktrees at the same commit. Codex owns backend files and migration numbering. Claude owns frontend files including TypeScript response types and browser fixtures. Agree on the contract below in Phase 0. Both can then proceed independently within each phase. Codex integrates each pair of local commits and checks real API responses before moving to the next dependent phase. Keep commits local. Preserve other work in progress.

## Phase 0 · Agree on the starting point and examples

- [x] Claude captures Me, Edit profile, an unassigned Group, an assigned Group and the desktop sidebar in both themes. Inspect `frontend/src/features/me/Profile.tsx`, `MePage.tsx`, `frontend/src/features/group/GroupPage.tsx`, `Leadership.tsx`, `frontend/src/app/App.tsx` and `docs/design-system.md`. The profile editor already handles CC class, major, graduation, birthday, phone and socials. The Group area already offers goals, cheers and challenges.
- [x] Codex inspects `ProfileController.java`, `ProfileService.java`, `PhotoProcessor.java`, `GoalService.java` and the semester-scoped assignment path in `LeadershipController.java`. Record the installed migration version and baseline checks. The existing photo upload accepts JPEG/PNG and processes the avatar server-side. The current profile name and login email come from the roster.
- [x] Agree on three fixture members: a new unassigned member, a member awaiting placement with a pending point request, and an assigned member with a completed profile. Include two members with the same preferred name. Use these identities throughout.

See the [member experience API](member-experience-api.md) for the implemented contract and the [Phase 0 notes](member-experience-contract.md) for baseline results and fixture members.

**Contract to freeze.** Extend the current profile contract with preferred name, bio, status kind, custom status text and two owner-only contact slots. Agree on the resolved display name and photo revision exposed to the shared avatar. For groups agree on four member-visible states: unassigned, pending, assigned and declined. For onboarding agree on the three step states and destination URLs. Write one sample response for each before doing parallel work. Use existing API naming conventions.

**Pass when** both tracks can implement against the same examples and a regression can be distinguished from a baseline failure.

## Phase 1 · Make the profile feel like the member's own page

**Claude Code**

- [x] Lead the read view with avatar, chosen name, manually set status and bio. Put CC class, major, graduation and existing contact choices below. Omit empty optional rows on a peer's profile. In the owner's view show how to add missing details. Use the same profile preview the directory will display.
- [x] Organize the editor into **About me** and **Contact**. Accept a freely chosen display name including spaces, punctuation and Unicode. Add Active, Away, Custom and Clear status. Custom opens a short text field. Give the optional bio a live word counter and a 150-word maximum. Label Personal email, School/work email and the read-only Google sign-in address distinctly. Allow either contact slot to be cleared.
- [x] Put cropping between file selection and upload. Show the square crop with a circular avatar preview, drag to reposition, zoom, reset, cancel and save. Offer keyboard movement and labeled zoom controls. Preview the same crop in a small avatar. Keep the previous picture until the server confirms the save. Refresh Me, the directory and navigation from one photo revision.

**Codex**

- [x] Add nullable profile fields through an additive migration. Resolve a blank preferred name to the roster name. Keep stable member IDs for points, sign-in, positions and audit records. Surface the preferred name in member-facing views and directory search. Keep the roster identity available to authorized officers when distinguishing members.
- [x] Treat status as voluntary self-expression. Unset is the initial state. Show the text label alongside any indicator. Enforce the bio limit on the server with the same counting rule used by the editor. Recommended rule counts nonempty tokens separated by Unicode whitespace, so an apostrophe or hyphen inside a word stays together.
- [x] Validate optional contact addresses. Default both to owner-only. Keep the login identity fixed when either contact address changes. Keep existing phone opt-in behavior. Preserve older clients' data on saves that omit new fields. Explicit clear and absent field need distinct behavior.
- [x] Reuse the authenticated photo endpoint and existing image validation. For the first version, send the selected square through the current upload path and store the normalized result. For a wider re-crop the member can reselect the source photo. Make this visible in the editor.

*Frontend done 19 Nov on `feature/member-experience`, against mocked responses that follow `docs/member-experience-api.md`: `e2e/profile.spec.ts` covers the 149/150/151-word bio, Unicode names, duplicate names, clearing, invalid email, field focus from `/me?edit=1&field=`, keyboard cropping, cancel, failed upload with retry and the old picture kept. Still needs the real backend (integration) and a sideways phone photo on a real device.*

**Pass when** a member can change their name, bio, status, contacts and picture, refresh, and see the saved result. Check 149/150/151 words, pasted line breaks, Unicode names, duplicate names, clearing status and invalid email. Inspect the directory **and peer profile API response** for private emails. Confirm old roster sign-in and historical points still resolve to the same member. Test a sideways phone photo, an off-center subject, keyboard cropping, cancel, failed upload and retry. Verify the old avatar survives a failed replacement.

## Phase 2 · Give leadership a clear next action

**Claude Code**

- [x] Replace the waiting-only Group empty state with **Join a leadership group**, a short explanation and **Request a group**. Use the existing request interaction pattern. After success show **Awaiting placement** and the next step. Offer withdrawal while pending. If placement is declined, show the decision and how to request again.
- [x] In the Leadership Portal, put pending placements before lower-frequency management forms. Let a manager select a group and confirm an assignment in context. For assigned members, put the current goal or challenge first. Keep past results and management actions secondary. Give goal logging a large, plainly labeled target and immediate saved feedback.

**Codex**

- [x] Implement one pending placement request per member per semester. Route decisions through the existing leadership manager permission and assignment operation. Approve and assign in one transaction. Make retries safe. Reconcile any pending request if a manager assigns the member directly. Distinguish a leadership placement from an organization roster invitation.
- [x] Return the member's own request state with enough information for the Group screen. Grant access to group-only goals, photos and activity after assignment. Honor existing challenge participation rules for challenges already underway.

*Frontend done 19 Nov on `feature/member-experience`, against mocked responses that follow section 2 of the frozen contract: `e2e/placement.spec.ts` covers request, pending, withdraw, decline with note, request again, a 409 when the member was placed while the screen was open, two officers deciding at once (409 refreshes the queue), two members with the same chosen name, and the one-primary-action rule on the Goals tab. Still needs the real backend, and the semester-rollover case once integrated.*

**Pass when** an unassigned member requests a group, a manager places them, and the member sees the correct group on refresh. Cover duplicate taps, withdrawal, decline, two managers deciding at once, a member assigned while a sheet is open and a semester rollover. A pending member cannot read the group's private activity. Existing point and absence requests still work.

## Phase 3 · Introduce the three-step onboarding checklist

Build after Phases 1 and 2 so every checklist item leads somewhere useful. Show one compact **Getting started · 1 of 3** section on Progress. Expand the next action, allow collapse, and make the list accessible again from Me. Skip the checklist overlay on QR check-in so a member at the door can act immediately.

| Step | Primary destination | Recommended completion rule |
|---|---|---|
| Complete your profile | Me → Edit profile, focused on the first missing field | Use existing organization-required fields discovered in Phase 0. If none are formally required, propose display name, CC class, major and graduation month/year as checklist basics. Offer a way to defer. Photo, bio, status, contact emails, birthday, phone and socials are optional. |
| Review your points | My attendance → semester record and Request points | The member explicitly chooses **I've reviewed my points** after checking the record. A zero balance is valid. Show any pending correction separately with its real status. Review never awards points or implies approval. |
| Join a leadership group | My Group → request or view placement | An actual assignment for the selected semester completes the step. A submitted request reads **Awaiting placement**. Once assigned, link to Challenges. |

- [x] **Codex** derives profile and assignment completion from their source records. Persist only the review acknowledgment per member/semester and any needed dismissal preference. Return one consistent summary. Profile completion carries across semesters. Group and points follow the selected semester.
- [x] **Claude** renders the summary, counts and deep links. Show a returning member credit for completed work on first visit. Recompute after a save or placement. Announce changes to assistive technology. A failed load offers Retry.

*Frontend done 19 Nov on `feature/member-experience`, against mocked responses that follow section 3 of the frozen contract: `e2e/onboarding.spec.ts` covers a new member (next step open, deep link focuses the first missing field), the explicit points review on My attendance with a pending request shown separately, collapse remembered on the device, Hide for now and showing it again from Me, a returning member with everything done, a failed load with Retry, and a check-in link with no checklist. Still needs the real backend, a second device and semester switching once integrated.*

**Pass when** all three steps can be completed from a fresh account and the state survives reload and a second device. Test returning members, zero points, pending corrections, pending placement, semester switching and missing optional fields. Existing check-in links still take members directly to the event.

## Phase 4 · Refresh navigation and visual hierarchy

**Claude Code** owns this phase. Prototype the changes on Me and Group before applying them across the shell. **Codex** supplies the small authenticated identity summary if one is needed and checks cache invalidation, authorization and route behavior.

- [x] **Desktop.** Replace the sidebar Me link with a bottom-left account control containing the actual avatar and chosen name. The whole control opens Me. Keep sign-out separately labeled. Add an accessible Close sidebar control. When closed, leave a visible Reopen navigation button and a route to Me in the header. Remember the desktop preference and restore focus on toggle.
- [x] **Phone.** Place a 44 px minimum avatar control in the upper-left of a compact sticky header. It opens Me from any signed-in member screen. Use initials until the picture loads. Respect the safe area and keep the semester selector, sheet controls and bottom tabs reachable. A long name or custom status belongs in Me where it has room. Keep phone navigation familiar during the first trial.
- [ ] **Contrast and emphasis.** Keep OA navy, the standalone mark and Archivo. First prototype the existing warm brass as a stronger secondary accent, for example a thin progress marker or accent on the active onboarding step. Use a navy primary button, a quieter text action, and a section heading before introducing another card. Reserve semantic colors and text labels for decisions and warnings. The supplied [color reference](https://i.pinimg.com/736x/8f/6b/d7/8f6bd769ce41794d376fffbcabd07e48.jpg) could not be inspected during planning. Compare the actual image before final palette selection.

*Frontend done 19 Nov on `feature/member-experience`: the shell reads the chosen name and photo from `/api/me/profile` once and refreshes when Me saves a change, so no new identity endpoint is needed. `e2e/account-nav.spec.ts` covers the account control, closing and reopening the sidebar (focus and memory), the header route to Me, tablet width, a scrolled phone at 390 and 320 px with a 44 px target, the header never covering a focused field, a long name, initials and a live photo refresh; the accessibility sweeps pass in both themes. **Contrast and emphasis** is only partly done: brass now marks the getting-started meter, the active step and the current page's avatar. The colour reference still hasn't been compared (the link can't be opened from here), and 200% zoom plus a physical iPhone in Safari and installed mode are still to check.*

**Pass when** the profile is reachable with one tap on a scrolled phone and one click from either desktop sidebar state. Test widths of 320, 390, 768 and 1440 px, a long name, initials fallback, both themes, keyboard-only use, 200% zoom and reduced motion. Verify the sticky header never obscures focused inputs or the check-in action. Check text contrast, visible focus and screen-reader names in both themes. Check one physical iPhone in Safari and installed mode before broadening the visual changes.

## Phase 5 · Integration and member walkthrough

- [ ] **Claude** extends `profile.spec.ts`, `group.spec.ts`, `app-shell.spec.ts` and accessibility coverage.
  - *Status 19 Nov (frontend, mocked API only):* done except the iPhone walkthrough. New specs: `profile.spec.ts` (rewritten), `placement.spec.ts`, `onboarding.spec.ts`, `account-nav.spec.ts`, and `member-experience-a11y.spec.ts`, which scans every new state in light and dark. Full run on `feature/member-experience` at the Phase 4 commit: 264 passed, 10 skipped (4 tour-only, 6 desktop-only or phone-only), typecheck, unit tests and build clean. **Outstanding:** the uncoached walkthrough with a member on a real iPhone needs the app hosted (see *Hosting* below), and every check above still has to be repeated against the real backend after integration. Add a dedicated onboarding journey. Capture populated, unassigned, pending and completed screens. On an iPhone ask a member to crop their picture, find missing credit, request a group and return to Me after scrolling without coaching. Record where they pause or tap the wrong control.
- [x] **Codex** tests additive migrations on existing data and runs the Spring suite against temporary PostgreSQL. Exercise the three-step journey with the packaged app, including separate member and authorized leadership identities where available. Label mocked browser tests, real database tests and real signed-in checks separately.
- [x] Run the frontend production build, unit tests and full Playwright suite from `frontend`. Run Maven tests offline from `backend` with the repository's portable JDK and Maven cache as described in `docs/fable-brief.md`. Record actual counts and failures for this revision. Report any physical phone or signed-in checks still outstanding. Each owner supplies a short verification note with their local commit.

## Integration status (20 November)

- Codex's backend (`d53275f` profiles, `6646e52` placement, `b07538b` onboarding) is fast-forwarded into `feature/member-experience`, on top of all frontend phases. Plus `629f354`: group activity avatars use the backend's `photo_revision`.
- The frontend's fields match the real responses: profile and directory (`display_name` resolved, `photo_revision`, flat `status_kind`/`status_text`, `school_work_email`), `/api/me` (`displayName`, `photoRevision`), the photo upload's new revision, placement and onboarding. `docs/member-experience-api.md` in the backend worktree is the reference.
- **Backend:** 185 tests across 25 classes, 0 failures, 2 skipped (real-calendar files), photo suites included.
- **Browser:** 264 passed, 10 skipped before the merge; the Group, placement and leadership specs (30) passed again after it.
- **Database:** backed up and restore-checked at V24 on 20 Nov (`orgpoints-20261120-095512.dump`) before V25–V27 apply on the next app start.
- **Still to do:** Andrew's signed-in walkthrough on the packaged app, then a physical iPhone once hosted.

## Ground rules carried over from earlier work

These come from `docs/fable-brief.md`, `docs/PROJECT-PLAN.md` and earlier sessions, and apply to every phase above.

- **Migrations:** the installed version is V24. The next migration is **V25**. There is no V14; never add one. Back up and restore-check before applying any migration locally (`scripts\backup.ps1`, then `scripts\restore-check.ps1`).
- **Privacy is enforced on the server:** a member's email goes only to its owner; a phone number only if they opted in; proof photos only to the requester and officers; goal photos only to the group; members see only their own attendance. The new contact slots follow the email rule. A pending member never reads a group's private activity.
- **No new infrastructure, CDNs or paid services** (strict CSP). Build the cropper in-house or from a small bundled npm package; never load it from a CDN.
- **Add, don't replace:** QR check-in stays the main way to earn credit, and the Leadership Portal stays.
- **No invented policy:** an undecided organization rule becomes a setting with a safe default.
- **Accessibility:** WCAG 2.1 AA, 44 px targets and reduced motion, in both themes.
- **Photo test suites** (`PhotoProcessorTest`, `LeadershipChallengeTest`) are normally skipped. Phase 1 changes photo code, so run them in Phase 1, and again in Phase 2 if group photo access changes.
- **Positions make officers.** Fixtures and tests that need an officer or leadership manager should assign a position (Leadership for group placement), not set the role directly.
- **Git:** commit locally; ask Andrew before every push; never push or merge `main` without asking; never deploy. Start this work on a branch from `main`, not on `main`.

## Carried over from earlier plans

Open items from `docs/PROJECT-PLAN.md` §4–7 and `docs/next-plan.md` that are not part of the member-experience phases. Item 1 there (push and open a pull request) is done: PR #1 was merged into `main` on 18 November.

### Andrew, locally (no code)
- [ ] Use **Make me Admin**, give officers their positions, and review Settings › What each position can do.
- [ ] Connect the Google Calendar sync with the calendar's **secret** iCal address so private events come through.
- [ ] Assign points to this semester's events that should earn them (Officer Portal › Events › Calendar only › Assign points).
- [ ] Add tester emails to Google Auth Platform › Audience › Test users **and** to the roster (`docs/roster.md`).

### Hosting: the critical path for Phase 4 and Phase 5
A physical iPhone check in Safari and installed mode, and the member walkthrough, need a public HTTPS address: phones on other networks can't reach `localhost`, and installing the app and using the camera need HTTPS. Start hosting code prep alongside Phases 1–3 so it is ready by Phase 4.
- [ ] **Code prep** (backend, about one session, no accounts or cost): Dockerfile and `heroku.yml`, the database address conversion, sessions stored in Postgres, JVM sized for 512 MB, first-officer bootstrap from an environment setting. Specified in `docs/hosting-plan.md`.
- [ ] **Accounts** (Andrew): Heroku with the student credit ($12 of $13 a month, enforced by `scripts/heroku-cost-check.ps1`), the Google sign-in redirect for the hosted address, and a privacy notice.
- [ ] **Pilot with about 10 people** (officers first): sign-in, real QR check-in at an event, add to home screen, phone photo upload (now including the cropper), calendar subscription, and the Phase 5 walkthrough.
- [ ] **Feedback loop:** a short form or Slack thread, triaged weekly.
- Plan B (Vercel + Supabase) was compared on 18 November. Heroku stays the launch choice: it is always on, has no 4.5 MB upload cap and its database doesn't pause.

### Slack (item 6 in `docs/next-plan.md`)
- [ ] Incoming webhook posts "check-in is open" (optional evening-before reminders for mandatory events and new bulletin posts). Messages never contain the check-in link, the QR code, or any member's name or points. Officers choose per event type in Settings and each event can opt out. Each announcement is sent once, and a failed post never blocks check-in.
- Andrew creates the webhook and supplies it as a secret, and decides the channel and whether reminders are wanted. Fits after Phase 3 or alongside hosting.

### Launch to all members (after the pilot)
- [ ] Import the full roster (~106 members) and publish the Google sign-in (leave Testing mode).
- [ ] A free uptime check, plus a named person who reads the error log weekly.
- [ ] Monthly: cost check, backup restore check, dependency updates.

### Engineering hygiene (fit between phases)
- [ ] CI on GitHub Actions: typecheck, build, backend tests without the photo suites, and browser tests on every pull request; photo suites nightly.
- [ ] Faster backend tests: share one embedded Postgres across test classes (about 15 minutes down to about 3).
- [ ] Real-server smoke tests: sign-in with a test identity provider, check-in, an officer correction and the calendar sync from a fixture file.
- [ ] Reformat the ~24 long one-line methods in older Java files, with no behavior change.
- [x] Load the Officer Portal separately: done 19 Nov. The member download went from 542 KB to 443 KB (159 KB to 134 KB compressed); the Officer Portal is a 101 KB file loaded only when an officer opens it. The Leadership Portal shares its code with the Group tab, so it stays in the main file.

### Documentation
- [ ] An officer handbook: one page per position.
- [ ] `docs/README.md` index: start here, features, operations, history.
- [ ] Admin handover notes: who owns the Google Cloud project, Heroku, GitHub and Slack; a successor Admin named each spring; the month-23 hosting decision on the officers' calendar.

### Decisions still open for Andrew
- [ ] Slack channel, and "open now" only or reminders too.
- [ ] Which ~10 people pilot, and at which event.
- [ ] Policy defaults to confirm in Settings: late check-in credit, sign-out after 30 minutes, the 67% amendment vote, photo retention.
- [ ] Phase 3: which profile fields count as "complete" if the organization has no formal requirement (the proposal is display name, CC class, major and graduation month/year).

## Copy into the two agent sessions

**Claude Code** — Read `docs/member-experience-handoff.md`. Own the React flows, visual hierarchy, interaction copy, styles, mock fixtures and browser tests. Coordinate the Phase 0 sample responses with Codex. Implement in small, verified phases beginning with profile editing. Make the direct mobile journeys usable before applying the wider palette and shell changes. Hand over screenshots and browser results for each phase.

**Codex** — Read the same plan. Own the Spring/PostgreSQL changes, profile privacy, image persistence, semester placement and onboarding state, backend tests and local integration. Provide Phase 0 response examples first. Test existing members, permissions, retries, and concurrent approvals. Integrate Claude's frontend commits at phase boundaries, exercise the actual endpoints and record the result.
