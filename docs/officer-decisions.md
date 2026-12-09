# Officer decision sheet

For one officers' meeting. Prepared 7 December 2026 from the app as it runs today.

**How to use it.** Every rule below already works in the app with a cautious placeholder, so nothing is broken while
it waits; but until officers decide, the app can't be the official record. For each: pick an option (or confirm
today's behavior) and fill in the three lines. The table is the whole meeting; the pages after it are for questions.

- **Setting** means an officer changes it in **Officer Portal → Admin → Settings**, takes effect at once, no code.
  Every change is written to the audit history.
- **Code** means the lead needs to make a small change. Write the answer down; the app keeps today's behavior until then.

## The decisions at a glance

| # | Question | What the app does today | Recommendation | Change by |
|---|---|---|---|---|
| **Members' standing** | | | | |
| 1 | What does each member need per semester? | 6 Service, 3 Brotherhood, 4 Leadership | Confirm 6 / 3 / 4 | Code |
| 2 | What completes Gladiator Dash? | 5 calls, the Sponsorship Blitz, 3 different activities | Confirm, or set your real numbers | Setting |
| 3 | Who may go to Semi? | Officers set a bar on the event; nobody is turned away | 6 / 3 / 4 by a deadline; flag only, don't refuse | Setting (per event) |
| 4 | How much do late check-ins earn? | Full points, labeled Late | Keep full points | Setting |
| **Thresholds** | | | | |
| 5 | When is a member "At risk"? | Behind pace and needing 1.5× the normal rate, or under 14 days left | Keep | Code |
| 6 | Where does the High attendance badge start? | 80% of events | Keep 80% | Setting |
| 7 | How long after an event can a member ask to be excused? | 7 days | Keep 7 days | Code |
| 8 | How long after an event can a member request missed points? | 14 days; 10 waiting requests; 1–10 points each | Keep | Code |
| 9 | Who decides a point request? | Any officer | Keep any officer | Setting |
| 10 | What share of votes passes an amendment? | 67% of votes cast | Set it to what the constitution says | Setting |
| **Visibility and privacy** | | | | |
| 11 | Does a group see each other's point totals? | No | Keep off | Setting |
| 12 | Are polls anonymous by default? | No | Turn on | Setting |
| 13 | How long are proof photos kept? | Forever | 180 days after the semester ends | Setting |
| 14 | How long do members stay signed in? | 30 minutes idle; 30 days on their own phone | Keep both | Setting |
| 16 | How long are receipts and payout details kept after a reimbursement is finished? | Forever | 365 days, unless the university or the bylaws require longer | Setting |
| 17 | Accountability buddies: on or off, who picks pairs, how many, the attendance alert line | Off ("Coming soon" on Me) | Officers try it first, then everyone; members pick; one buddy; 40% | Setting (pairs and count: code) |
| **Community** | | | | |
| 15 | Should the app show short community rules? | No rules page; officers can remove bulletin posts and replies | Yes: a short plain page, linked from sign-in | Code |

---

## Members' standing

### 1. What does each member need per semester?

**Question.** Are 6 Service, 3 Brotherhood and 4 Leadership points the semester requirement, and is it the same for
everyone (including new candidates)?

**Why it matters.** Every progress bar, pace warning and "you need N more" message is measured against it.

**Options.** (a) Confirm 6 / 3 / 4 for everyone. (b) Different numbers. (c) Different numbers for some members
(for example, candidates in their first semester).

**Today.** 6 / 3 / 4, copied from the old points spreadsheet. Fixed in code: `PacePolicy.REQUIREMENTS`; the officer
member list and the "Use the semester requirement (6 / 3 / 4)" button on restricted events repeat it.

**Recommendation.** (a) Confirm 6 / 3 / 4, because it is what members already know from the spreadsheet.

**Change by.** Code for (b) or (c). If the numbers will change from semester to semester, ask the lead to make them a setting.

Decision: ______________________ Decided by: ______________ Date: ________

### 2. What completes Gladiator Dash?

**Question.** How many calls and how many different qualifying activities does a member need, and is the Sponsorship
Blitz always required?

**Why it matters.** Members see a Gladiator Dash checklist on their Progress page and are marked complete or not. If
Semi (decision 3) requires Gladiator Dash, this decides who goes.

**Options.** Any number of calls (0–100) and activities (0–50). The Blitz is either always required (today) or not.

**Today.** 5 calls, the Sponsorship Blitz, and 3 different qualifying activities. Activities count from check-ins at
Gladiator Dash events, approved off-calendar requests, and the old activity list. Settings → **Points rules** →
"Gladiator Dash: calls required" and "Gladiator Dash: qualifying activities required". The Blitz rule is in code
(`GladiatorDash.status`).

**Recommendation.** Use the numbers the Gladiator Dash leads used last year; keep 5 / 3 only if that is what they were,
so members aren't held to a placeholder.

**Change by.** Setting for the two numbers. Code only if the Blitz should stop being required.

Decision: ______________________ Decided by: ______________ Date: ________

### 3. Who may go to Semi?

**Question.** What must a member reach to attend Semi Formal: which points, by what date, is Gladiator Dash required,
and should the app turn away members who don't qualify?

**Why it matters.** This is the rule members care about most. Members see "You need 4 more Service by Dec 1" or
"You qualify" on their Progress page.

**Options.**
- The bar: 6 / 3 / 4 (the semester requirement), or other numbers.
- Gladiator Dash complete: required or not.
- The deadline points must be earned by (later points and corrections stop counting after it).
- At the door: **flag only** (everyone can check in, officers see who doesn't qualify) or **refuse check-in** (the app
  tells the member what they were short).

**Today.** Semi is no longer one fixed rule: officers set a bar on the event itself, in the Create event form ("Limit
to members who reach a point bar") or on the event's page (Officer Portal → Events → View attendance → Point
requirement). Defaults: no bar, Gladiator Dash not required, refuse check-in **off**. Code: `EventRequirements`.

**Recommendation.** 6 / 3 / 4 by a deadline a week before Semi, Gladiator Dash as the officers ruled last year, and
**flag only** for the first semester, because the app's totals haven't yet been checked against the old spreadsheet.

**Change by.** Setting, on the Semi event (no code). Any officer who can run the event sets it; it is audited.

Decision: ______________________ Decided by: ______________ Date: ________

### 4. How much do late check-ins earn?

**Question.** When a member checks in after an event's "late after" time, do they get the event's points?

**Why it matters.** With "no points", a few minutes late costs the whole event's points. Late always counts as
attending, so it is never an absence either way.

**Options.** (a) Full points, labeled Late. (b) No points, labeled Late.

**Today.** (a) Full points, labeled Late. Only applies to events where an officer set a "late after" time. Settings →
**Points rules** → "Credit for late check-ins". Officers can correct a single Late label with a reason.

**Recommendation.** (a) Keep full points: the Late label already shows officers who was late, and losing all points
for a few minutes feels harsh.

**Change by.** Setting. (Partial credit, such as half points, would need code.)

Decision: ______________________ Decided by: ______________ Date: ________

---

## Thresholds

### 5. When is a member "At risk"?

**Question.** When should the app warn a member, and list them for officers, as At risk rather than just Behind?

**Why it matters.** Members see "Behind" or "At risk" on their Progress page, and officers see an at-risk list
(no rankings, D14). Too sensitive and it nags; too loose and help comes too late.

**Options.** Keep the rule, or change either number: the catch-up rate (1.5×) or the final stretch (14 days).

**Today.** The requirement is spread evenly over the semester. A member under that line is **Behind**; they are
**At risk** when catching up needs more than 1.5 times the normal weekly rate, or when fewer than 14 days are left.
Pace is a guide, never an official standing. Code: `PacePolicy.AT_RISK_RATE` and `PacePolicy.FINAL_DAYS`.

**Recommendation.** Keep 1.5× and 14 days for this semester and look at the at-risk list at mid-semester to see if it
flags the right people.

**Change by.** Code.

Decision: ______________________ Decided by: ______________ Date: ________

### 6. Where does the High attendance badge start?

**Question.** What share of the semester's events earns a member the High attendance badge?

**Why it matters.** It is a small private reward: only the member sees it on their Progress page; nobody is ranked.

**Options.** 70%, 75%, 80%, 85% or 90% of events.

**Today.** 80%. Late counts as attending; excused absences and events still waiting on a request are left out.
Settings → **Attendance** → "High attendance starts at".

**Recommendation.** Keep 80%: reachable, but still means something.

**Change by.** Setting.

Decision: ______________________ Decided by: ______________ Date: ________

### 7. How long after an event can a member ask to be excused?

**Question.** How long after a mandatory event can a member still request an excused absence?

**Why it matters.** An excused absence keeps a missed mandatory event off the member's record (it never adds points).
After the window, the member has to talk to an officer directly.

**Options.** Any number of days (for example 3, 7 or 14), or until the semester closes.

**Today.** Any time before the event until 7 days after it ends. The event's chair, or President and VP, decide; a
denial needs a note. Code: `AbsenceService.LATE_WINDOW`.

**Recommendation.** Keep 7 days: long enough for illness or travel, short enough that officers still remember the event.

**Change by.** Code.

Decision: ______________________ Decided by: ______________ Date: ________

### 8. How long after an event can a member request missed points?

**Question.** How long after an event can a member ask for points they missed (a forgotten check-in), and what limits
apply to requests?

**Why it matters.** Requests are how members fix a missed scan or claim off-site service. Too short and honest
mistakes stay unfixed; too long and officers can't verify them.

**Options.** Change the window (today 14 days), the number of requests one member can have waiting (today 10), or the
most points one "other activity" request can ask for (today 10).

**Today.** Requests for an event close 14 days after it ends. Requests for other activity must fall inside the
semester's dates. Officers can change the points when approving. Code: `PointRequestService.EVENT_WINDOW`,
`PointRequestService.MAX_PENDING`, and the 1–10 point limit on a request.

**Recommendation.** Keep all three: 14 days covers two weekly meetings, and the caps only stop mistakes and spam.

**Change by.** Code.

Decision: ______________________ Decided by: ______________ Date: ________

### 9. Who decides a point request?

**Question.** When a member names an officer who can confirm their request, can only that officer decide it?

**Why it matters.** It trades speed (any officer can clear the queue) against accuracy (the officer who was there decides).

**Options.** (a) Any officer. (b) Only the officer the member named (any officer when no one is named).

**Today.** (a) Any officer. Settings → **Requests** → "Who can decide point requests".

**Recommendation.** (a) Keep any officer, so requests don't wait on one busy person; the named officer is still shown.

**Change by.** Setting.

Decision: ______________________ Decided by: ______________ Date: ________

### 10. What share of votes passes an amendment?

**Question.** What percentage of votes is needed to pass a constitutional amendment vote in the app?

**Why it matters.** A vote in the app is only a tally ("awaiting ratification"), but the number shown as "passed"
should match the constitution. The fuller amendment rules (who votes, quorum, ratification) are parked for later (D4).

**Options.** Any whole percent from 50 to 100.

**Today.** 67% of votes cast, no quorum. It can be changed per vote. Settings → **Polls** → "Amendment votes:
percent needed to pass".

**Recommendation.** Set it to the constitution's number (two-thirds is 67).

**Change by.** Setting.

Decision: ______________________ Decided by: ______________ Date: ________

---

## Visibility and privacy

### 11. Does a group see each other's point totals?

**Question.** Should members of a leadership group see each other's Service, Brotherhood and Leadership totals?

**Why it matters.** Seeing a groupmate fall behind can prompt help, but it can also embarrass. Individual events are
never shown either way, and there are no rankings (D14).

**Options.** (a) Off: a group sees only goals and challenges. (b) On: a group also sees each member's three totals.

**Today.** (a) Off. Settings → **Privacy** → "Group members can see each other's category progress".

**Recommendation.** (a) Keep off: officers already see who is at risk, and members never agreed to share.

**Change by.** Setting.

Decision: ______________________ Decided by: ______________ Date: ________

### 12. Are polls anonymous by default?

**Question.** When an officer creates a poll, should "anonymous" be ticked unless they untick it?

**Why it matters.** Members answer more honestly when they know their name isn't attached.

**Options.** (a) Named by default. (b) Anonymous by default. Either way, the officer can change it per poll.

**Today.** (a) Named by default. Settings → **Polls** → "New polls are anonymous by default".

**Recommendation.** (b) Anonymous by default, so a forgotten tick never exposes how someone voted.

**Change by.** Setting.

Decision: ______________________ Decided by: ______________ Date: ________

### 13. How long are proof photos kept?

**Question.** How long after a semester ends should point-request proof photos and challenge photos be kept?

**Why it matters.** Photos show members' faces and places, and fill the free database (about 250 KB each). Only the
photos are deleted; requests, points and decisions stay.

**Options.** 0 (keep forever), or any number of days from 1 to 730 after the semester's end date.

**Today.** 0: kept forever. Settings → **Privacy** → "Delete proof and challenge photos after a semester ends".
Profile and goal photos are never deleted by this.

**Recommendation.** 180 days: long enough to settle any dispute about the semester, then gone.

**Change by.** Setting.

Decision: ______________________ Decided by: ______________ Date: ________

### 14. How long do members stay signed in?

**Question.** How long can a member be idle before the app signs them out, and how long does "Keep me signed in on
this device" last?

**Why it matters.** Shorter is safer on a shared computer; longer means fewer sign-ins at the door of an event.

**Options.** Idle sign-out: 30 minutes, 4 hours, 1 day, 7 days or 30 days. Kept signed in: 7, 30 or 90 days since
last use.

**Today.** 30 minutes idle; 30 days for members who keep themselves signed in on their own device. Settings →
**Sign-in**: "Sign out after this long without activity" and "Members who keep themselves signed in on their own device
stay signed in for".

**Recommendation.** Keep both: members on their own phone already stay signed in, so the 30 minutes only affects
shared computers.

**Change by.** Setting.

Decision: ______________________ Decided by: ______________ Date: ________

### 16. How long are receipts and payout details kept after a reimbursement is finished?

**Question.** How long after a reimbursement is paid, denied or withdrawn should its receipt photo and the Venmo or
Zelle handle copied onto it be kept?

**Why it matters.** Receipts and payout handles are personal and financial details that nobody needs once the money is
settled, but a student organization may have to keep financial records for a while. Only the receipt and the handle
are deleted; the request, amount, dates and decisions stay. A member's saved payout method isn't affected.

**Options.** 0 (keep forever), or any number of days from 1 to 1095 after the reimbursement is finished.

**Today.** 0: kept forever. Settings → **Privacy** → "Delete receipts and payout details this many days after a
reimbursement is finished".

**Recommendation.** First check whether the university or the organization's bylaws require keeping receipts. If not,
365 days, so a full year of records exists for the officer transition.

**Change by.** Setting.

Decision: ______________________ Decided by: ______________ Date: ________

### 17. Accountability buddies: on or off, who picks pairs, how many, and the attendance alert line?

**Question.** Should members be able to pair up as accountability buddies who see each other's progress? If so: do
members choose their buddy, do officers assign pairs, or both? One buddy each, or up to two? And below what
attendance rate should a buddy's card turn amber?

**Why it matters.** Today only a member and the officers see that member's points (D6, D14). A buddy sees the other's
points per category with pace, attendance rate this semester and next useful events, nothing else, and only when both
agreed. It lets friends notice when someone falls behind before the President or VP has to. The risk is pressure
between members, which is why it is opt-in on both sides and either can end it quietly.

**Options.**
- On or off: Settings → **Accountability buddies**: Off, Officers only (to try it with each other), or Every active member.
- Who picks pairs: members choose (built). Officer-assigned pairs would be a small code change.
- How many: one buddy per member per semester (built). Two would be a small code change.
- Alert line: Settings → **Accountability buddies** → "A buddy's card turns amber below this attendance (%)", 0–100.

**Today.** Off. Members see "Coming soon: accountability buddies" on Me. Built to the recommendations below, waiting
behind the switch.

**Recommendation.** Turn on for officers only for a week, then every active member. Members choose their own buddy;
one each; amber below 40%.

**Change by.** Setting (on or off, alert line); code (officer-assigned pairs, a second buddy).

Decision: ______________________ Decided by: ______________ Date: ________

---

## Community

### 15. Should the app show short community rules?

**Question.** Should members see a short, plain page of rules for what they post and upload in the app, and what
should it say?

**Why it matters.** Members post in groups, reply on the bulletin and upload photos that other members see. Rules
written down before a problem make an officer's decision to remove something fair rather than personal. It is also
the page Google's sign-in settings can link as "Terms of service" (optional there; the privacy notice is the
required one).

**Options.** (a) No rules page. (b) A short page in plain words, for example: the app is for One Army business; only
upload photos that are yours and that you'd show at a meeting; be respectful in posts and replies; officers can remove
posts and photos and turn off access; the app is run by volunteers and may be down at times. (c) A full legal-style
terms of service (not recommended: promises the club can't keep, and nobody reads it).

**Today.** No rules page. Officers can remove bulletin posts, replies and documents (with a reason), and deactivate a
membership. Group posts can be deleted only by the member who wrote them; if officers want to remove those too, say
so and the lead adds it (`GroupPosts.delete`).

**Recommendation.** (b), with the officers editing the bullet list in the meeting. The lead then adds a public
`/rules` page the same way as `/privacy` (a small task, about a day).

**Change by.** Code (a new page). The wording is the officers' decision.

Decision: ______________________ Decided by: ______________ Date: ________

---

## Also open, but not officer rules

These came up in the same sources. They belong to the owner or Mike, not this meeting:

- **When the app becomes the official record** of points instead of the spreadsheet (README). Best decided after
  decisions 1–3 are settled.
- **Cold starts on the free hosting plan** (D9): wake the server before events, or pay for an always-on plan. Waiting
  on the pilot.
- **Slack**: which channel, and "open now" posts only or reminders too (D17, later step).
- **Which profile fields count as complete** for onboarding. Today: CC class, major, graduation month and year (`Onboarding`).
- **Database size limit**: Mike sets Settings → **Storage** to 500 MB, the Supabase free size (`docs/deploy-render.md`);
  the default is 1024.

---

## After the meeting

1. **Record each answer** in `docs/decisions.md` as a new D-entry (next free number), with who decided and the date.
   Include the answers that confirm today's behavior; "confirmed" is a decision too.
2. **Change the settings** on Officer Portal → Admin → Settings (decisions 2, 4, 6, 9 to 14, 16 and 17), and set the bar on the
   Semi event (decision 3). Each change appears in Audit history.
3. **Give code changes to the lead** (decisions 1, 5, 7 and 8 if changed, the Blitz rule in 2, and the rules wording in 15), with the D-number.
