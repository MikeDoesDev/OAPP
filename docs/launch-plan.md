# Launch plan: members on the app by mid-January 2027

Written 30 December 2026 by the lead. The launch is **Tuesday 12
January**: general meetings are on Tuesdays, so people can sign up in the room (Mike confirmed the
date on 30 December). If it moves, every date below moves with it.

**The short version:** the app already does what members need. What stands between today and launch is mostly setup, not
code: publishing the Google sign-in, the semester and roster, and a few officer switches. New code stops on **Friday 8
January**, which leaves the weekend for a rehearsal on real phones.

Who: **Mike** · **Officers** · **Lead** (the lead and its threads).

## Must be done before launch

If any of these isn't done, move the launch.

- [ ] **Mike: open sign-in to everyone (M4).** In Google Auth Platform: Branding → privacy policy link =
  `https://one-army-points.onrender.com/privacy`; Audience → **Publish app**. While the app is in **Testing**, only
  Gmail addresses on Google's test list can sign in, so members would be turned away. Do it by 6 January, in case
  Google asks for anything.
- [ ] **Officers: Spring 2027 semester** with its first and last day (Admin → Semester). Pace needs the dates.
- [ ] **Officers: roster and positions.** Everyone added or invited (Admin → Roster), the right people holding the
  right positions, at least two Admins (Admin → Roles).
- [ ] **Officers: points on the spring events** (Events → Edit events). Events from Google Calendar start with none.
- [ ] **Mike: a fresh backup** the day before launch.
- [ ] **Mike: move Render to the Starter plan** before the rehearsal, then tell the lead, who updates `render.yaml`. In
  a load test of 80 first-time members, the free plan left people waiting about 47 seconds after signing in; Starter
  took under 1 second.
- [ ] **Everyone in the rehearsal: one full check-in on real phones** (9–10 January, below).

## Day by day

### Wed 30 Dec – Sat 2 Jan: finish 8.1

- [x] **Mike**: merge **#66** (Events switch), **#67** (pull to refresh) and **#68** (notification cards). Done 30 December.
- [x] **Mike**: merge **#70** (offline check-in). Done 30 December.
- [x] **Lead**: between merges, have the next thread update its branch; check the live site after each.
- [x] **Lead**: release **v0.8.1**: the changelog heading and one docs pull request (it carries this plan, the member
  guide and the contributing guide). **Mike** merges it.

### Sun 3 – Tue 5 Jan: Slack messages and sign-in

- [x] **Lead**: T47 ready for review: new-event post, 8 am morning update, 2-hour alert (migration **V53**).
- [x] **Mike**: `oabackup`, then merge T47. Done 30 December.
- [ ] **Mike**: M4 above (sign-in open to everyone).
- [x] **Officers** (an Admin), once T47 is live, done 30 December: Admin → Settings → Slack channel posts:
  1. In Slack, open #oapp, click its name, copy the **Channel ID** at the bottom of About.
  2. In #oapp, type `/invite @One Army Points`.
  3. Paste the ID into **Slack channel ID** and press Save.
  4. Set **Event reminders in the channel** to **Every event**.
  5. Turn on **Post announcements in a Slack channel**. Nothing older than that moment is posted.
- [ ] **Officers**: leave **Send Slack direct messages** off (Mike's choice).

### Tue 5 – Fri 8 Jan: officers decide, last code lands

- [ ] **Mike and officers (M5)**: one meeting with [officer-decisions.md](officer-decisions.md). Only five matter for
  launch: **1** (points needed: 6 / 3 / 4), **2** (Gladiator Dash), **4** (late check-ins), **15** (community rules
  page) and **17** (buddies). The rest can keep today's defaults.
- [ ] **Officers**: enter the answers that are settings. **Lead**: make any that need code.
- [ ] **Mike**: test phone notifications on a real iPhone and a real Android: turn on **Send phone notifications**
  (Admin → Settings), then Me → Settings → Phone notifications → **Turn on** → **Send a test**. On iPhone, from the
  Home Screen app. If the test doesn't arrive, turn the switch back off and tell the lead; launch doesn't depend on it.
- [x] **Lead**: T48 (a check-in link opened with no signal), merged on 30 December. Now that it's live, everyone opens the app once with signal, so their phone is ready.
- [x] **Lead**: T42 weekly goals, merged on 30 December.
- [ ] **Fri 8 Jan: code freeze.** Only fixes for something broken after this.

### Sat 9 – Mon 11 Jan: rehearsal

- [ ] **Officers + 5 to 10 members** (iPhone and Android): sign in from an invitation link, install the app, fill in a
  profile, request a group, check in at a test event with the code on a screen, request points, get an answer. The
  test event will post in #oapp, so name it "App rehearsal"; an officer removes its credit afterwards.
- [ ] **Officers**: check that #oapp got the new-event post, the morning update and the 2-hour alert.
- [ ] **Lead**: fix what the rehearsal finds; update the guide for anything that changed.
- [ ] **Officers**: make a **new** group invitation link for launch day (end date, and a member limit above 80; links made
  before 31 December stop at 50 waiting people). Ask members to sign in before Tuesday if they can. Place members in
  groups (My Group → Leadership Portal).
- [ ] **Mike**: `oabackup` on Monday evening.

### Tue 12 Jan: launch

- [ ] **Officers**: open the app 10 minutes before the meeting, share the invitation link, and run the meeting's
  check-in from the display screen.
- [ ] **Officers**: post the member guide in #oapp.
- [ ] **Lead**: watch the site's health during the meeting; nothing merges that day.
- [ ] **Mike**: be reachable; note what people ask. Those questions become the first fixes.

## What fits, honestly

| Work | Before launch? | Why |
|---|---|---|
| **8.1** (#66, #67, #68) | **Yes** | Merged on 30 December, released as v0.8.1 |
| **T47** Slack event messages | **Yes** | Merged on 30 December |
| **T48** check-in link with no signal | **Yes** | Merged on 30 December. A check-in that loses signal on the page is already saved today |
| **T42** weekly goals | **Yes** | Merged on 30 December, so members learn one way of setting goals |
| **T43** challenges of any kind | **Only if merged by Fri 8 Jan** | Started 30 December, now that T42 is in. If it isn't ready, it ships after launch. Today's challenges already cover totals, daily habits, counts, distance and "everyone finishes it" |
| **Alumni** | **After** | Nobody has decided what alumni should get, so there's nothing to build yet. Today alumni have People, the map and their profile |
| **T13** nightly Google Sheet | **After** | Waits for **M3**. Officers can download CSV files today |

## After launch

- [ ] **Lead**: **T43**, challenges of any kind, if it missed the cut.
- [ ] **Mike + lead, 30 minutes, week of 18 January: alumni discovery.** What alumni should get, what they must never
  see, how members become alumni, and whether they can come back. The answers become `plan-wave-9.md`.
- [ ] **Mike (M3)**: the Google service account and the export spreadsheet, when officers want T13.
- [ ] **Mike**: weekly backups, and delete backup files older than 90 days.
- [ ] **Officers**: buddies from *Officers only* to *Every active member*, if the officers liked it.
- [ ] **Lead**: the `good first issue` label and starter issues for contributors; the small "found, not fixed" list in
  [lead-playbook.md](lead-playbook.md).

## Risks

| Risk | What we do |
|---|---|
| Sign-in still in Testing on launch day | M4 is due 6 January, and the rehearsal uses someone who is **not** on Google's test list |
| The free server is asleep when the meeting starts | The uptime monitor keeps it awake; an officer opens the app 10 minutes early anyway |
| Something merged last breaks the app | Freeze on Friday, rehearsal over the weekend, a backup on Monday |
| A phone has no signal in the room | The check-in is saved on the phone and sent later; officers can also add a missed check-in |
