-- V54: Weekly goals (docs/plan-wave-8.md T42, docs/decisions.md D27).
-- New goals belong to one week, Monday to Sunday in Central Time, and are boxes to tick:
--   "N times this week"  kind HABIT, unit TIMES, target 1 to 14: one box per time
--   "Done by <day>"      kind DONE, target 1, due_on in that week: one box
-- They stay in personal_goals, so comments, cheers, photos and Only me work as before. Goals from before this have no
-- week_of; nothing about them changes here. Additive only (three nullable columns): the previous release ignores them
-- and reads the new goals as the weekly habits and one-time goals it already knows. Back up first.

ALTER TABLE personal_goals
  -- The Monday of the goal's week.
  ADD COLUMN week_of     DATE CHECK (week_of IS NULL OR extract(isodow FROM week_of) = 1),
  -- Last week's goal this one was copied from. A goal has at most one copy, however often the button is pressed; a copy
  -- that was removed (archived) doesn't count, so it can be copied again.
  ADD COLUMN copied_from UUID REFERENCES personal_goals(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX personal_goals_copied_from_idx ON personal_goals(copied_from) WHERE copied_from IS NOT NULL AND archived_at IS NULL;
CREATE INDEX personal_goals_member_week_idx ON personal_goals(member_id, week_of);

-- Which box a tick fills, from 1. A box is ticked at most once, so a repeated or late tap changes nothing.
ALTER TABLE goal_updates ADD COLUMN box SMALLINT CHECK (box IS NULL OR box >= 1);
CREATE UNIQUE INDEX goal_updates_goal_box_idx ON goal_updates(goal_id, box) WHERE box IS NOT NULL;
