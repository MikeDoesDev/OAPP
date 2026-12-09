-- V48: Goal units, looks and "Only me" (docs/plan-wave-6.md T29, decision D21).
-- A goal counts times, minutes, miles or pages. Miles are kept in tenths in the existing whole-number columns
-- (target, progress, goal_updates.delta, goal_targets.target), like cents for money; the other units are whole.
-- An "Only me" goal, with its logs, photos and comments, is shown to its owner and to no one else.
-- A goal may also have one of the profile color presets (ProfileAccents.java; only the key is stored) and an emoji.
-- Existing goals become Times goals visible to their group, as today. Additive only. Back up first.

ALTER TABLE personal_goals
  ADD COLUMN unit       TEXT NOT NULL DEFAULT 'TIMES' CHECK (unit IN ('TIMES', 'MINUTES', 'MILES', 'PAGES')),
  ADD COLUMN visibility TEXT NOT NULL DEFAULT 'GROUP' CHECK (visibility IN ('GROUP', 'ONLY_ME')),
  ADD COLUMN color      TEXT CHECK (color IS NULL OR length(color) BETWEEN 1 AND 20),
  ADD COLUMN emoji      TEXT CHECK (emoji IS NULL OR char_length(emoji) BETWEEN 1 AND 16);
