# Phases 3–5: alumni, personal insight and handoff (November 2026)

These are Phases 3, 4 and 5 of `docs/product-plan.md`, on branch `feature/phase-0-audit` after Phase 2. They follow
decisions D5–D8 and D17 in `docs/decisions.md`. Nothing here is pushed or deployed yet.

## What changed

| Area | Members see | Officers see |
|---|---|---|
| **Alumni** (D6, D6a–e) | **Alumni** badges and work lines in People. Filters for current members or alumni, industry, and "open to mentoring". Search covers employer and city. | **Roster → Graduates** lists everyone whose graduation month has passed; confirm them as alumni in one step. Officers with positions are refused until they hand them over. Personal invitations can **invite as an alumnus**. |
| **What alumni can use** (D6d) | Alumni sign in to **People** and **Me** only. Every other screen explains it's for current members. The server refuses every other request, so points, events, groups and resources can't be reached by typing an address. | — |
| **Work profile** (D6b–c) | **Me → Work and how to reach you**: employer, job title, industry, US work city, a contact email (shown to members and alumni unless you hide it), and the mentoring / career-question flags. Saving confirms it's current. | — |
| **Alumni map** (D7) | **People → Alumni map**: the US, one dot per city with how many alumni work there. Choosing a dot lists them. A plain city list is always available, and the Industry filter applies to the map. | — |
| **My month** (D5, plan §7) | **My Group → My month**: your own goals for one month. Habits show each week against the target in force that week ("2 of 4"). Count goals show the month's total and the running total. One-time goals show whether they're done. A week in progress is never a miss, nothing logged never reads as failure, and there's no combined score. Only you see it. | Nothing: officers and Leadership Officers can't see anyone's month. |
| **Slack** (D17, first step) | **Copy for Slack** on events and documents. The copied text links to the event's own page and never to a check-in link. **Discuss in #channel** appears when a link is set. | **Resources → Documents → Slack channel links**: one link per topic. Members never receive the officers' channel link. Nothing is ever posted to Slack. |
| **Handoff** (Phase 5) | — | `docs/officer-handoff.md`: who owns which account, the settings the server reads, semester setup and close, the May election handover, backups, and fixes for common problems. |

## Database changes: back up first

| Version | What it adds |
|---|---|
| V34 | `members.alumni_since`, `membership_history`, `invitations.as_alumnus`, `metros` (75 US metro areas), `member_work` |
| V35 | `slack_channels` |

Both are additive. Before deploying, back up **Supabase**: the backup header must say `dbname: postgres`.

## New packages

The alumni map uses three small packages, all ISC-licensed:

- **us-atlas** 3.0.1: US state boundaries, already projected, from public-domain Census data.
- **topojson-client** 3.1.0: reads that boundary data.
- **d3-geo** 3.1.1: places each city on the same projection.

They load only when someone opens the map. No outside service is contacted and nothing is geocoded: work cities are
picked from a fixed list.

## Not in these phases

- Importing the existing alumni spreadsheet in bulk. Each alumnus is invited one at a time with "invite as an
  alumnus" (D6e: nothing shows until they confirm their own profile).
- Slack posts from the app (D17, later): needs a webhook from a workspace admin.
- Amendment voting (D4, parked).
- An in-app handoff checklist. The runbook is the first step.
- A button to bring an alumnus back to the active roster. The server supports it
  (`POST /api/officer/alumni/{id}/return`), but no screen offers it yet.

## Tests run

| Kind | Result |
|---|---|
| Backend: `AlumniTest` (4), `GoalMonthTest` (4) new; `AttendanceDatabaseTest` 37/37, `ProfileIdentityTest` 10/10, `MemberExperienceJourneyTest` 2/2 | Passed |
| Backend full suite (photo suites skipped as usual) | 198 tests in 28 classes: 0 failures, 2 skipped (by design). One class (`CalendarEventsTest`) timed out reaching its test database while the computer slept; rerun alone, 8/8 passed. |
| Browser: alumni (10), my-month (2), slack (6) new; profile, people-search, people-resources-nav, resource-hub, event-pages | Passed |
| Browser full suite (desktop and simulated iPhone, run on the Phases 3–5 code, which includes Phase 2) | 336 passed, 0 failed, 16 skipped (desktop-only or phone-only cases) |
| Alumni map screenshots (desktop and phone) | Checked |
| Real phones, hosted site | Not run |
