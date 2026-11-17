# Points rules and settings

Built November 15–16, 2026. Migration V13 (settings, audit log, Gladiator Dash, late check-ins, closed semesters).

The idea: any rule the organization has not finally decided is an **officer setting with a safe default**, not a
guess written into the code. Officers change it in Officer Portal → Admin → Settings, and every change is audited.

## Settings

Defined in one place, `backend/src/main/java/org/orgpoints/Settings.java`. Adding a `Definition` there makes the
setting appear on the Settings screen, validates it on save and audits changes. No migration is needed: a missing
row means "use the default".

| Setting | Default | What it changes |
|---|---|---|
| Is Gladiator Dash required for Semi eligibility? | Not decided | Until set, members see "Policy not configured" |
| Gladiator Dash: calls required | 5 | |
| Gladiator Dash: qualifying activities required | 3 | The Sponsorship Blitz is always required |
| Credit for late check-ins | Full points, labeled Late | Other choice: no points |
| Group members can see each other's category progress | Off | On shares category totals only, never events |
| Who can decide point requests | Any officer | Other choice: only the officer the member named |
| New polls are anonymous by default | Off | Chosen again per poll |
| Amendment votes: percent needed to pass | 67 | Chosen again per vote |
| Delete proof and challenge photos after a semester ends | 0 (keep) | Days after the semester's end date |
| Sign out after this long without activity | 30 minutes | Up to 30 days for the installed app |
| Database size limit (MB) | 1024 | Drives the storage meter |

Who sees what: only officers can read or change settings. Members see only the effect.

## Gladiator Dash

- A member completes it with the required calls, the Sponsorship Blitz, and the required number of *different*
  qualifying activities.
- **Officers record everything**; members only read their checklist on My progress. Nothing is self-reported.
- The list of qualifying activities is kept per semester in Settings. Retiring an activity keeps completions already
  recorded but it can't be newly recorded.
- Officers update a member's record from Member points → the member → Gladiator Dash → Update. A reason is required.
  Each change writes one audit entry that says exactly what changed.
- Member points shows a Gladiator Dash column and a "not complete" filter.
- It is tracked separately from Service, Brotherhood and Leadership points and never changes them.

## Semi eligibility

Computed only when officers set the policy:

- Not decided → "Policy not configured". Nothing is inferred.
- Required → all three categories complete **and** Gladiator Dash complete.
- Not required → all three categories complete.

Members and officers read the same answer (`MemberProgress.java`). The plan in `docs/next-plan.md` replaces this
single line with requirements on individual restricted events.

## Late check-ins

- Officers may set an optional **Late after** time on an event, inside its check-in window.
- A check-in after that time is recorded with a Late label. Credit follows the setting (default full points).
- Late still counts as attending a mandatory event: it never becomes an absence.
- Officers can correct the label on one record ("Mark on time" / "Mark late") with a reason. Only the label
  changes; points stay as recorded. The correction is in the point audit history.
- The check-in page tells the member the points actually recorded, including zero.

## Closed semesters

- A closed semester is **read-only**: no check-ins, new events, corrections, point requests or Gladiator Dash
  changes. Everything stays viewable, and members see a banner.
- Close and reopen from Officer Portal → Admin → Semester. Both are audited, so a late correction always leaves a
  trace: reopen, correct, close.
- **Start a semester** creates the next one in one step. The roster carries over by itself; everyone starts at zero.
  It can copy the Gladiator Dash activity list and close the previous semester.

## Photos and storage

- Photos are kept unless officers set a retention period. Then, once a night, proof photos on point requests and
  photos on challenge entries are deleted for semesters that ended more than that many days ago. Requests, entries,
  points and decisions are never touched. Profile and goal photos are never deleted by this. Each run that deletes
  something writes an audit entry.
- The storage meter (Overview and Settings) shows database size against the limit, with photos broken out. It
  turns brass at 70% and red at 90%.

## Tests

`PolicyDatabaseTest` (12 tests, real PostgreSQL): defaults, validation and audit of settings; Gladiator Dash
counting, corrections and per-semester isolation; eligibility in all three policy states; late check-ins with full
and no credit; label correction; every write that a closed semester refuses; rollover; photo retention; the
named-officer rule.
