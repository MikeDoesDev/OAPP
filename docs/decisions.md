# Decision log

One line per organizational decision: what was decided, who decided it, and when. The D-numbers match
`docs/archive/product-plan.md` §9. Newer entries win over older ones and over anything the plan says.

## 26 November 2026 (Andrew, owner, answering the product-plan questions)

### Check-in, invitations and the calendar

| # | Decision |
|---|---|
| D2 | **Events get their own start and end time, separate from the check-in window.** The window defaults to the event time, and an officer can open it early or keep it open late. |
| D3 | **Group invitation links last until an end date the officer picks,** and can be revoked earlier. The limit counts **approved members only**: rejected requests don't use it up, and a separate cap (50) limits how many requests can wait. |
| D3a | **Personal invitations expire after 14 days.** They're bound to one email and approved automatically. |
| D11 | **Replacing an event's check-in link:** any officer who can run that event's category, after a warning that printed QR codes will stop working. |
| D12 | **Calendar on phones:** tapping a day opens a day sheet listing every event, in time order. Back returns to the same day. |

### Points and navigation

| # | Decision |
|---|---|
| D13 | **Points page shows all four:** a ledger for each category, pending points, upcoming events that count, and the pace warning. |
| D14 | **No member rankings.** Officers see an at-risk list (behind pace or at risk), not a full leaderboard. |
| D10 | **Officer phone tabs:** Progress · Events · Group · Officer · Me. People and Resources go at the top of Me. Members get Progress · Events · Group · People · Me. |
| D15 | **Documents:** officers with the `posts` switch add and edit them, as today. The first category is "Constitution and bylaws"; officers add more as needed. |
| D9 | **Cold starts on the free hosting plan:** time them in the pilot, then decide between waking the server before events and paying for an always-on plan. |
| D16 | **Pilot:** about 10 officers at one event, using both signed-in and signed-out phones. |

### Roles

| # | Decision |
|---|---|
| D1 | **CCA:** sees a list of their assigned members and those members' points and attendance. Nothing else: no contact details beyond the directory, no notes, no roster, no exports. |
| D1a | **Head CCA:** everything a CCA can do, plus sees every CCA's group, appoints and removes CCAs, and **decides which members each CCA is assigned to**. |
| D1b | **GD Marketing and GD Logistics are one GD role with two titles.** Both get the same powers: Gladiator Dash records and activities. |
| D1c | **Term:** these roles change at elections every **May**. They end at the May handover, and officers are prompted to reassign them. |
| D1d | **CCA means Class Candidate Advisor:** the people in charge of onboarding new members each fall. A CCA's assigned members are the incoming candidates they onboard. The app label is "Class Candidate Advisor", shortened to "CCA" where space is tight. |

### Alumni

| # | Decision |
|---|---|
| D6 | **Who sees alumni profiles:** members and alumni. Nothing is public. |
| D6a | **Becoming alumni:** officers confirm graduates in bulk at the May rollover. |
| D6b | **Alumni can share:** employer, job title, industry, work city (US metro), contact email, phone, and the mentoring and career-question flags. |
| D6c | **Contact details default to "members and alumni"** (visible unless the alumnus hides them). This is a change from the plan's "only me" recommendation. |
| D6d | **Alumni access (confirmed 26 Nov):** alumni see the full member directory and map, contact details included, and edit their own profile. They **never see anything related to points**: no points, attendance, pace, progress, requests or rankings, for themselves or anyone else. No Events, check-in or Group either. The server must leave points fields out of every response an alumnus receives, not just hide them on screen. |
| D6e | **Existing alumni spreadsheet:** each row becomes an invitation to claim a profile. Nothing is shown until the person signs in and confirms it. |
| D7 | **The map covers the United States only.** People elsewhere are listed as "Outside the US". |

### Later features and accounts

| # | Decision |
|---|---|
| D5 | **Monthly goal view:** no existing tracker to copy. Use the plan's design (§7). |
| D4 | **Amendments are parked for later.** The likely direction is a tally, then waiting for ratification. |
| D17 | **Slack:** first "Copy for Slack" and channel links. Later, officer-triggered posts through a webhook. |
| D8 | **Accounts:** One Army already has a shared Google account. Move ownership of Google Cloud, Render, Supabase and GitHub there, and keep Andrew as a collaborator. |

## 8 December 2026 (Mike, Wave 5 answers)

| # | Decision |
|---|---|
| D18 | **Contact sharing (T25):** emails are shown only to their owner **unless the owner shares them**. Each member chooses, in Me → Settings → Privacy, whether other members and alumni see their email, phone and saved Venmo or Zelle; all are off by default. Alumni see shared details too. Officers see what members see; their roster tools are unchanged. Reimbursement requests are never shared, and nothing is shown signed out. Replaces "email only to its owner" (launch-readiness) and the single phone option. |

## 9 December 2026 (T27, waiting on officers)

| # | Decision |
|---|---|
| D19 | **Accountability buddies (T27):** a member's buddy sees exactly their points per category against the requirement, their pace, their attendance rate this semester and their next events in categories they still need, and nothing else (never requests, absences, photos or their record for any event). Only with consent from both: one invites, the other accepts, and either can end it at any time, quietly. Only the pair sees each other; no lists or rankings (D14). Alumni can't take part and never receive points data (D6d). Off until the officers decide (officer decision 17); built to the recommended defaults: member-chosen pairs, one buddy each, amber under 40% attendance. |

## 9 December 2026 (T26, built on Mike's 8 December answer on pronouns)

| # | Decision |
|---|---|
| D20 | **Profiles v2 (T26):** members may add **pronouns** (optional, up to 40 characters) and pick a **profile color** from six presets in the One Army palette (only the preset's key is stored, so the colors can change without a migration; the six are proposed in the T26 pull request and wait for Mike's choice). Both are visible to signed-in members and alumni, like the rest of the profile. Profiles and People cards also show **badges from the app's records**: officer positions, the member's group this semester and CC class, and "Member since" (the first semester in a group; the roster keeps no join date). **Alumni can add, change or remove their saved Venmo or Zelle**, so they can share it (D18); reimbursements stay closed to them (D6d). |

## 9 December 2026 (T29, Mike's Wave 6 answers 1, 5 and 7)

| # | Decision |
|---|---|
| D21 | **Goal units and "Only me" (T29):** a goal counts **times, minutes, miles or pages** (Times by default; miles kept in tenths). The unit is fixed once progress is logged, so history keeps its meaning. Each goal has a **"Show to my group"** switch, on by default as before. **Off ("Only me")**, the goal and all its logs, photos and comments are shown to its owner only: the server leaves it out of every group view (goals, Activity, photos, the older Leadership endpoints) and every count, and a teammate who asks for it directly gets 404. Switching it back shows it again; nothing is deleted, and teammates' earlier comments return with it. A goal may have an optional **emoji** and one of the **profile color presets** (D20). A **goal set mid-week** never starts with a miss: the part week counts only once it's on target. |

## 9 December 2026 (T32, Mike's Wave 6 answers 2, 4 and 5)

| # | Decision |
|---|---|
| D22 | **The goal tracker (T32):** your goals are **tracker cards** with a **Day \| Month \| Semester** switch (Semester by default), and the tracker **replaces My month**: its rules (the target in force each week, a week in progress or the part week a goal was set in never a miss, nothing logged never "failed", no combined score) carry over, and its screen and endpoint are retired. **Streaks count weeks, not days** ("🔥 3 wk"): a habit's weeks on target, a count goal's weeks with something logged; a week that isn't a miss never breaks one. Amount goals shade a day in three steps by its share of the week's target (none, some, a lot: a quarter or more). A **teammate in the same group that semester** may read your tracker (never your Only me goals); anyone else, officers through their role and alumni get nothing. Streaks and shading are worked out on the server only. |

## 10 December 2026 (T12, phone notifications part 2)

| # | Decision |
|---|---|
| D23 | **Phone notifications (T12):** one set of per-type preferences decides both the notification center and the phone, and the **semester recap can be turned off** like the other types (on by default; it was always on before). Phones get request decisions, new posts and polls, the recap and **one reminder before each mandatory event**; buddy items stay in the app. Only active members receive them (alumni: D6d), only what their own notification center shows, and only items from after officers switched delivery on and after the member turned on their first device, so nobody gets a flood of old items. Spec defaults, chosen without asking Mike: off until officers switch it on, quiet hours 10 pm to 7 am Central (on), reminder 2 hours before the start. |

## 10 December 2026 (T17, Slack direct messages)

| # | Decision |
|---|---|
| D24 | **Slack direct messages (T17):** members who connect Slack in Me get exactly what their phone would get (same types, preferences, privacy rules, quiet hours and reminder), as direct messages from the One Army Points Slack app, once per item. Members are looked up by their app email **only when they tap Connect**, and only the **Slack user ID** (and when they connected) is stored; disconnecting deletes it. Each message's title, short line and a link to the app leave the app for Slack, so the privacy notice says so. Per type, a member can keep an item out of Slack while it still reaches the app and phone (all on to start). Spec defaults, chosen without asking Mike: hidden without `SLACK_BOT_TOKEN`, off until officers turn on "Send Slack direct messages" (`slack.enabled`), quiet hours and reminder time shared with phone notifications, only active members can connect. A Slack account Slack reports as gone is disconnected; errors about the token itself disconnect nobody. On both channels, request decisions, posts, polls and the recap are sent only within a day of happening (lead review), so turning a type back on, or a server that slept for days, never sends a backlog. |

## 10 December 2026 (T38, Mike: "members report it")

| # | Decision |
|---|---|
| D25 | **Reported group posts (T38):** any member can report a post in their own group (not their own), with an optional reason of up to 280 characters; one report per member per post, and reporting again updates the reason (and reopens it if it was dismissed). The reporter sees "Reported. Officers will take a look."; **nobody else in the group sees who reported a post, or that it was reported**. Officers whose position has the existing **`posts`** switch see **only posts with open reports**: the post's text, author, group and semester, and the reports with each reporter and reason. **Nothing else from any group becomes visible to officers**, and being an officer opens no group feed (GroupPosts' rule stands). They **remove** the post (soft: the group sees "Removed by an officer" in its place, its reactions hidden with it, and nobody can edit, react to or report it again) or **dismiss** the reports (the post stays). An officer can't act on reports about their own post. Every report, removal and dismissal is written to the audit log. Reported posts count toward the officer's "decisions waiting" badge. |

## 10 December 2026 (T39, announcements in a Slack channel)

| # | Decision |
|---|---|
| D26 | **Announcements in a Slack channel (T39, Mike's request and choices, 10 December):** the app posts organization-wide news in **one** Slack channel officers choose: new bulletin posts (title, first ~300 characters, link), new polls (question, when it closes, link), a **weekly events digest** Monday 8 am Central (that week's events in the current semester, cancelled ones left out, nothing for an empty week; caught up later that Monday if the server slept, never twice) and an **event reminder** at the phone reminder time for none, **mandatory (default)** or every event, never for cancelled or started events. **Never** group posts, request decisions, points or anything about one member, because alumni and non-members may be in the workspace (D6d, D14). No new Slack scopes: the bot posts only where it was invited (`/invite @One Army Points`). Settings: "Post announcements in a Slack channel" (`slack.channel_enabled`, off), "Slack channel ID" (`slack.channel_id`, `^[CG][A-Z0-9]{6,}$`; the first text setting) and "Event reminders in the channel" (`slack.channel_reminders`), in their own "Slack channel posts" section (the direct-message switch's section is now "Slack direct messages"), hidden without `SLACK_BOT_TOKEN`, Admin-only and audited like every setting. **Independent of direct messages** (`slack.enabled`), which Mike keeps off (10 December): he wants the channel, not per-member DMs. Only items from after the switch went on, each once (V52); posts and polls wait for quiet hours. Spec defaults, chosen without asking Mike: all-day events get no reminder; when Slack refuses, the item is kept for later, the error shows under the channel setting and the app waits 15 minutes (or until the channel changes) before trying again. **Amended 30 December (T47, Mike's answers via the lead):** three event messages in Slack blocks with a notification preview: a **new event** post once when a points event is created after the switch went on (never calendar-only, cancelled or started events; waits for quiet hours; an edit posts nothing; V53 `events.created_at`, so events from before it are never announced); a **morning update** every day at 8 am Central replacing the Monday digest (today's events that haven't ended, calendar-only included as in the digest, cancelled left out, at most 8 then "…and N more"; on Mondays the rest of the week; nothing on an empty day; once per date, later that day if the server slept); and an **alert** "Starting in 2 hours" at the phone reminder time (`push.reminder_hours`; never for calendar-only, all-day, cancelled or started events, nor for one created less than that ahead; "Starting soon" when posted more than 15 minutes late), for **every event by default** (new default of `slack.channel_reminders`; a stored value is kept). Bulletin and poll posts stay as text. |

## 31 December 2026 (T42, Mike's Wave 8 answers 3 and 4)

| # | Decision |
|---|---|
| D27 | **Weekly goals (T42):** new goals are for **one week**, Monday to Sunday in Central Time, of two kinds only: **N times this week** (1 to 14 boxes) and **Done by a day** (one box). Every week starts empty; **Copy last week's goals** brings them back with nothing ticked. This replaces the Day, Month and Semester views, streaks and the semester grid (D22, T33) and units for new goals. Spec defaults, chosen without asking Mike: a week can be ticked and changed until Sunday midnight Central and is read-only after; "Done by" can be ticked after its day; copying uses only the week just before, in the same group, never brings back a goal already copied or already set (a copy that was removed can be copied again), and isn't announced in Activity; lowering the times below what's ticked is refused; at most 20 goals a week; ticks carry no note. **Goals from before stay in the database untouched**: only their owner sees them, read-only, under Past weeks → Earlier goals, and can still hide one from the group. The semester recap's "Goals completed" counts each finished weekly goal. Who sees goals is unchanged (group only, Only me goals never leave their owner, alumni nothing), except that teammates now see this week's goals and no longer a semester of days. |

## 31 December 2026 (T43, Mike's Wave 8 answer 5)

| # | Decision |
|---|---|
| D28 | **Challenges of any kind (T43):** a challenge is one of two kinds: **Everyone does it** (one tap, undo until the deadline, score = members done ÷ group size) or **Group total** (amounts add up, ranked by Total or Per member). The default week is Tuesday to the next Monday night, Central Time, and results stay on top until the next challenge starts. Groups are ranked, members never are (D14). Defaults chosen without asking Mike: a Group total has **no target**; Everyone does it takes **no notes or photos** (ones already added stay); undoing your own mark leaves no trace, while an officer's removal does; tied groups share a rank and a group with nothing has none; **group sizes are frozen at publication** and count active members only, so someone placed later joins the next challenge; your group sees who's done but the app never lists who isn't. Daily, rounds, distance and targets can't be published any more; challenges that have them keep working. No migration: the target column can't be empty, so a Group total stores 0.01 (`ChallengeService.NO_TARGET`), which the API answers as none. |
