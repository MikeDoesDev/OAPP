# Privacy notice (`/privacy`)

The public privacy notice members, new members and Google's reviewers read before signing in. Added in T4
(December 2026).

## Where things are
- **Text:** `frontend/src/features/privacy/PrivacyPage.tsx`. Static: no API call, loaded on demand so it isn't part of
  the app's first download.
- **Route:** `frontend/src/app/App.tsx` shows it before the app asks who is signed in.
- **Server:** `PortalController` returns the app shell for `/privacy`, and `SecurityConfig` allows exactly `/privacy`
  without sign-in, the same way as `/sign-in`. Everything under `/api` still requires sign-in
  (`PrivacyNoticeSecurityTest`).
- **Links:** the sign-in screen and Me → Account.
- **Tests:** `frontend/e2e/privacy.spec.ts`, and the sign-in part of the axe scan in `frontend/e2e/a11y.spec.ts`.

## Keeping it true
Every sentence is a fact in the code. When a change affects **what is stored, who can see it, or how long it is
kept** (a new table with member data, a new photo, a visibility rule, a retention setting), update the page in the
same pull request and change `LAST_UPDATED` at the top of the file.

## Decisions behind the page (8 December 2026, Mike)
- **Contact:** `PRIVACY_CONTACT` at the top of `PrivacyPage.tsx` is the President's role address,
  onearmy.president@gmail.com. When the address changes, change it there.
- **Deletion requests:** answered within 30 days. Removed: profile and its photo, work details, uploaded photos and
  payout details. Kept: attendance and points history and the officer action log (club records). The app has no
  delete feature yet, so this is done by hand in the database; deactivating a member alone deletes nothing.
- **Alumni and deactivated members:** records stay while the app is in use. The officers may revisit this.
- **Photos:** the retention setting is officer decision #13 (`docs/officer-decisions.md`); the page names no number.
- **Receipts and payout handles:** officers can set the app to delete them a set number of days after a reimbursement
  is paid, denied or withdrawn (officer decision #16, T18). The default keeps them; the page names no number.
- **Contact sharing (T25, D18):** "Who can see what" says email, phone and Venmo or Zelle show only if the member
  shares them, to members and alumni, and that reimbursement requests are never shared.
- **Accountability buddies (T27, D19):** "Who can see what" lists exactly what a buddy sees, only with consent from
  both, and that alumni can't take part; "What the app stores" lists pairs and check-in messages. The feature is off
  until the officers decide (officer decision 17), but the page describes it now so it is already true when they
  switch it on.
- **Profiles v2 (T26, D20, 9 December):** "What we store" adds pronouns and a profile color; "Who can see what"
  adds them to the profile members and alumni see, with the badges the app adds from its records (positions, group
  this semester, "Member since").
- **Goal visibility (T29, D21, 9 December):** "Who can see what" says goals, with their progress, notes, photos and
  comments, are seen by the group unless the member sets a goal to Only me, which leaves it out of every group view
  and count; "What we store" adds each goal's unit, color, emoji and visibility.
- **Teammate strip (T31, 9 December):** "Who can see what" adds that teammates can open your week (your shared goals
  this week and your latest update, never Only me goals or points). "Last opened", for the strip's dot, stays on the
  device and is not stored by the app.
- **Goal tracker (T32, D22, 9 December):** the teammate sheet shows their tracker cards, so "Who can see what" now
  says teammates see your shared goals with the days you logged them this semester (still never Only me goals or
  points).
- **Semester at a glance (T33, 10 December):** "Who can see what" adds that your profile shows your semester grid to
  your group only (and the teammate sheet's Semester tab shows the same grid). Still never Only me goals, never to
  alumni.
- **Weekly goals (T42, D27, 31 December):** teammates see this week's shared goals and their boxes, not a semester of
  days, and profiles no longer show a semester grid, so "Who can see what" says so. It adds that your past weeks, and
  your goals from before goals were weekly, are listed for you only (what was logged on them stays in the group's
  Activity unless the goal is Only me).
- **Challenges (T43, D28, 31 December):** who sees what doesn't change, but "Who can see what" only named challenge
  photos. It now says that your group sees your entries (or that you're done), that Leadership Officers see entries when
  reviewing them, and that other groups see only your group's numbers.
- **Slack direct messages (T17, D24, 10 December):** "What the app stores" adds a Notifications item (preferences,
  what was already delivered, phone push addresses, and the Slack user ID and connection time for members who
  connect Slack, deleted when they disconnect). "Where it is hosted" adds Slack: only for members who connect it,
  each message's title, short line and link go to Slack. The phone push addresses (T9) were missing until now.
- **Reported group posts (T38, D25, 10 December):** "Who can see what" adds that a reported group post, its author,
  group and semester, and its reports (reporter and reason) are shown to officers whose position has the `posts`
  switch, and nothing else from any group; nobody in the group sees who reported it. "What the app stores" adds
  reports on group posts and what officers decided.
- **Slack channel announcements (T39, D26, 10 December):** "Where it is hosted" adds that, when officers turn it on,
  bulletin posts, polls and event details (name, time, place) are posted to the organization's Slack channel, and
  never group posts, requests, points or anything about one member. Nothing new is stored about members.
- **Name kept on the phone (T48, 30 December):** "What the app stores" adds that the member's name and ID are kept in
  their own browser so a check-in can be saved with no signal, not when "Keep me signed in" is unticked, and deleted on
  sign-out; and that a check-in saved with no signal (T14) stays there until it is sent, for 12 hours at most, with the
  event password if one was typed. The T14 part was missing until now.
- **Backups:** kept privately, off GitHub, for 90 days. Delete backup files older than 90 days from the backups folder.
- **Hosting:** Render and Supabase are both in East US (Ohio).

## Google sign-in (M4)
Google Auth Platform → Branding → Privacy policy link: `https://<service>.onrender.com/privacy`.
