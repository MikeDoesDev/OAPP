# Wave 6 inputs: group and goals (for the next lead)

Collected 8 December 2026 by the Wave 5 lead. **Not a plan yet.** Mike wants to shape it with the next lead. Turn
this page into a plan like [plan-wave-5.md](plan-wave-5.md): specs, order and branches. Build on Wave 5's spacing
system (T20) and bottom sheets (T24).

## 1. What Mike asked for (his note "Update Leadership portal", 8 Dec)

| # | Mike's idea | What the app does today ([group-and-leadership.md](guide/group-and-leadership.md)) | Gap |
|---|---|---|---|
| 1 | **One challenge for everyone.** Each member logs each session; the group total adds up (40k + 40k + 40k = 120k lb); groups compete | Challenges go to every group, and entries add up per member | Scoring is per-member progress capped at 100%, averaged per group. There's no raw total and no leaderboard feel |
| 2 | **Personal goals:** times or minutes or miles per week; deadline goals ("study by Wednesday"); set on any day | Do it once, Reach a number, Weekly habit (resets Monday), optional deadline | No units. "3 times a week" doesn't break into 3 checkboxes in a small dropdown. Mike: "it's pretty much that, but doesn't look nice" |
| 3 | **Cheers and comments:** smaller, more minimalist | 5 reactions, cheers and comments | Visual only |
| 4 | **Teammates at the top of Group:** tap one to see their goals this week | Teammates' goals in one list | A teammate strip and a per-person week view |
| 5 | **A tracker that builds up over the semester,** visible to friends | My month: one month, owner only | A semester graphic that the group can see |

## 2. Mike's answers (8 Dec)

1. **Group ranking:** the group total is the headline, with "per member" beside it. The Leadership Officer picks which
   one ranks when publishing, defaulting to total. (Reason: totals alone favor bigger groups.)
2. **Goal units:** times, minutes, miles, pages.
3. **Tracker design:** two references (images in the chat, not committed: third-party pictures, public repo):
   - **Bullet-journal habit grid.** One row per habit, one column per day of the month (1–31), and a colored cell for
     each day it was done. Each habit has its own color.
   - **A habit app's dark cards.** One card per habit, each with its own color and icon. On each card: a dot grid
     like GitHub's contribution graph, filled dots for done days in the habit's color, a **Check-in** button, and a
     streak count ("✓ × 3").

## 3. The Wave 5 lead's suggestions

**Tracker**
- **Use the card version as the main view, not the month grid.** A 31-column grid doesn't fit a 320 px phone with
  readable labels. The card's dot grid does: **weeks as columns × 7 days as rows**. A semester is about 16 × 7 dots,
  about 230 px wide.
- **The journal grid becomes "Semester at a glance":** rows are goals and columns are **weeks**, not days. Use it on
  a profile, where a friend sees the whole picture in one screen.
- **The card's Check-in is today's Log 1,** so the tracker is the logging screen too, not a second place to go. The
  streak chip uses the same rules as the attendance streak.
- **Shading by goal kind:**
  - habit: a dot is filled on a done day
  - count, minutes or miles: shaded by the share of the day's or week's target reached (three steps, not a gradient)
  - one-time goal: a single dot on its done date
  - weekly goals like "3 times a week": the week's column shows 3 marks, which is Mike's checkbox breakdown in
    visual form
- **Colors:** one per goal, picked from 6–8 presets shared with T26's profile accents. Check each preset in light and
  dark against the T20 tokens. No free color picker, so it stays cohesive.
- **No score and no ranking between people** (D14; My month already has "no combined score"). The tracker shows
  consistency without comparing members.
- **Privacy:** the group already sees goals (same-group only), so the tracker follows that rule. Consider a per-goal
  "Only me" switch for personal things before making the tracker visible to the group. That needs a privacy-page
  update and a D-entry.
- **Build:** the history already exists, since goal logs are dated, so the grid needs no new history table. Use one
  endpoint for a member's semester of per-day counts and draw it in plain CSS grid or SVG, with no chart library.
  Respect reduced motion. Label the grid for screen readers ("Read my Bible: 9 of 12 weeks complete").

**Challenges (item 1)**
- Add a "total" scoring mode beside today's capped average. Keep old challenges as they were scored.
- Show a live leaderboard card: the group total with a bar per group, "per member" in small type beside it, and your
  own contribution highlighted. The unit comes from the challenge (lb, miles, minutes, reps).
- Logging "per session" already exists as dated entries. Make it one tap from the card (a T24 sheet).

**Goals (item 2)**
- The migration adds a unit (`TIMES`, `MINUTES`, `MILES`, `PAGES`), with the default `TIMES` meaning existing goals
  are unchanged.
- "Log 1" becomes "Log 1 time" or "+15 min" or "+1 mi", with a small stepper in the sheet.
- The weekly breakdown (☐☐☐ → ☑☐☐) is drawn from the target. It's not stored as sub-goals, so editing the target just
  works.

**Possible task split:**
- challenge totals and leaderboard
- goal units and weekly breakdown
- teammate strip and minimalist reactions
- semester tracker (after the units task)

That's four tasks: two can run together, then two. Wave 6 in [delivery-plan.md](delivery-plan.md) section 5
currently holds only T16 and T17, which run only if needed; move them to Wave 7.

## 4. Open questions for Mike (with the next lead)

1. Per-goal "Only me" switch before the tracker becomes visible to the group? (Suggested: yes.)
2. Tracker per goal (cards) as the main view, with the week grid on profiles? (Suggested: yes, see above.)
3. Does a challenge need its own unit label, or are the four goal units enough? (Suggested: its own label, since
   pounds isn't a goal unit.)
