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

## Requirements on restricted events (Semi and others)

Added November 17, 2026. Migration V18. Service: `EventRequirements.java`. Replaces the single "Semi eligibility"
line and its "Is Gladiator Dash required?" setting: Semi is now one restricted event with its own bar, and any
other event can have one.

- **Officers set it** when creating the event ("Limit to members who reach a point bar" in the Create event form),
  or later on the event's page (Officer Portal → Events → View attendance → Point requirement): minimum
  Service, Brotherhood and Leadership points (0 = doesn't count), whether Gladiator Dash must be complete, the
  **deadline** the points must be earned by, an optional note members see, and whether to **refuse check-in** to
  members who don't qualify (off by default). One tap fills in the semester requirement (6 / 3 / 4). Setting,
  changing and removing are audited.
- **What counts:** credit from events in the same semester that happened on or before the deadline day (Central
  Time), including attendance an officer adds later for such an event; and officer point adjustments made by the
  end of the deadline day. Gladiator Dash uses the member's current record. So after the deadline the category
  numbers stop moving. To count a later correction, an officer moves the deadline (audited).
- **Members see** a Requirements section on My progress (only when the semester has restricted events) with
  "You need 4 more Service and 1 more Leadership by Dec 1" or "You qualify", per-category bars, and a link to the
  event. The event page shows the same box; restricted events carry a Restricted badge in lists and the calendar.
- **Officers see** who qualifies, closest first, with filters and a CSV export, from the same panel.
- **Check-in:** with "refuse check-in" off, everyone can check in and non-qualifiers are only flagged. With it on, a
  member who doesn't qualify is refused with the reason ("You needed 4 more Service"). Someone who already checked
  in is never refused.
- Who sees what: a member sees only their own standing (`/api/me/requirements`); the qualifying list and the
  controls are officer-only.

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

`EventRequirementsTest` (7 tests, real PostgreSQL): what members are short, credit counted by the deadline
(including attendance added later for an earlier event), moving the deadline, Gladiator Dash in the bar, check-in
blocking only when chosen, the qualifying list order, validation, removal and closed semesters.


`PolicyDatabaseTest` (11 tests, real PostgreSQL): defaults, validation and audit of settings; Gladiator Dash
counting, corrections and per-semester isolation; late check-ins with full
and no credit; label correction; every write that a closed semester refuses; rollover; photo retention; the
named-officer rule.
