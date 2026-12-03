# Phase 1 of the December plan: one Progress page and new navigation (December 2026)

This is Phase 1 of `docs/superpowers/specs/2026-12-02-progress-events-gd-design.md` (decisions 1–7 and 23–25),
built from the plan `docs/superpowers/plans/2026-12-02-phase-1-progress-and-navigation.md`. It's on the local branch
`feature/phase-6-progress-nav`. Nothing is pushed or deployed. **No database changes**, so no backup is needed to
try it.

## What changed

| Area | What members see | How to check it locally |
|---|---|---|
| **Attendance on the scoreboard** | The bottom of "Keep showing up" shows your streak, "**X% of events this semester**", a **High attendance** badge at or above the threshold, and the **last 8 mandatory events**: green attended, red missed, **yellow waiting for an officer**, gray excused. | Open Progress. Before the first event it says your attendance will show after it. |
| **Semester percentage** | Every held event with check-in this semester counts, mandatory or not. Late counts as attended. Excused and waiting events are left out until decided. It resets each semester. | — |
| **High attendance** | A badge at or above 80% by default. Officers change it in **Officer Portal → Admin → Settings → Attendance** (70–90%). Nobody is ranked. | Change the setting and reload Progress. |
| **Requirements** | A plain card again, with no folding. It lists only **upcoming** restricted events, each with Met or Not yet, and each opens its event page. Hidden when there are none. | Tap a requirement. |
| **My record** | My attendance is now the **My record** section at the bottom of Progress: the recap, Missing points? (Request points and your requests) and your history. Old links to `/attendance` land there. | Scroll to the bottom of Progress, or open `/attendance`. |
| **Events** | The attendance card and the "My attendance" button are gone (they're on Progress now). | — |
| **Phone tab bar** | **Progress · Events · Group · People · More**, for members and officers alike. **More** lists **Officer Portal first** (officers only, with "N decisions waiting"), then Documents, Bulletin, Polls and Notifications. The More tab shows the officer's waiting count. | Phone view (F12, then Ctrl+Shift+M). |
| **Phone top bar** | **Your photo** (left) opens Me. The **OA logo** (right) opens notifications, with the unread count on its corner. Scrolling down **fades the bar** to just those two; scrolling up brings it back. Reduced Motion switches it without animation. | Scroll a long page on the phone view. |
| **Desktop** | The sidebar loses "My attendance" and calls Resources "More". Everything else is unchanged. | — |

## Fixes found while testing

- My record now shares Progress, so an attendance row without a date is skipped instead of crashing the whole page.
- The More tab's spoken name now contains its visible word ("More, 2 waiting"), as WCAG's label-in-name rule
  requires.
- My record's three-number recap stacks at 200% text instead of pushing the page sideways.
- Officer point adjustments are now dated by the app's clock, like check-ins, instead of the database's. Point
  requirements compare dates against a deadline, so mixing the two clocks could count an adjustment on the wrong
  side of it. Found when a test's 1 December deadline passed.

## Not in this phase

- **Phase 2:** event types (Service, Brotherhood, Leadership, Gladiator Dash, Sponsorship Blitz), mandatory without
  points, bulk Edit events, and officer tools (QR, points, edit, count) on event pages.
- **Phase 3:** request tabs by area, absences routed by area, and the Gladiator Dash request forms.

## Tests run

| Kind | Result |
|---|---|
| Backend: `AttendanceStatsTest` (7, 4 new), `AttendanceDatabaseTest` (38, 1 new) | Passed |
| Backend full suite (photo suites skipped as usual) | 209 tests in 30 classes, 0 failures, 2 skipped (by design). The first full run had 5 failures in `EventRequirementsTest`: an expired test date exposed a real inconsistency (see "Fixes found while testing"). After the fix, that class and every other test that touches adjustments passed (`AttendanceDatabaseTest`, `OfficerToolsTest`, `OnboardingTest`, `PolicyDatabaseTest`). |
| Browser new: `progress-record` (6), `attendance-card` (3, rewritten), `people-resources-nav` (3, rewritten) | Passed |
| Both accessibility sweeps (every screen, light and dark, desktop and phone) | Passed, 0 violations |
| Browser full suite (desktop and simulated iPhone) | 383 passed, 0 failed, 21 skipped (desktop-only or phone-only cases) |
| Real phones | Not run |
