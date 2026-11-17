-- V17: personal goals that are easy to set and easy to log.
-- Additive: existing goals keep their title, target, progress and deadline, and become "COUNT" goals.
-- (There is no V14. Versions run V13, V15, V16, V17; never add a V14, Flyway would refuse it.)

-- Three kinds of goal:
--   DONE  a single thing to finish (target 1)
--   COUNT a number to reach, or an open-ended tally when target is NULL
--   HABIT a number of times per week; target is the weekly number
ALTER TABLE personal_goals ADD COLUMN kind TEXT NOT NULL DEFAULT 'COUNT' CHECK (kind IN ('DONE', 'COUNT', 'HABIT'));
ALTER TABLE personal_goals ALTER COLUMN target DROP NOT NULL;   -- a tally with no target
ALTER TABLE personal_goals ALTER COLUMN due_on DROP NOT NULL;   -- a deadline is optional
ALTER TABLE personal_goals ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE personal_goals ADD COLUMN completed_at TIMESTAMPTZ;
ALTER TABLE personal_goals ADD COLUMN archived_at TIMESTAMPTZ;  -- hidden from the group, kept in the database

-- The group feed tells progress from comments. Rows written before this migration are comments.
ALTER TABLE goal_updates ADD COLUMN kind TEXT NOT NULL DEFAULT 'COMMENT'
  CHECK (kind IN ('COMMENT', 'PROGRESS', 'CREATED', 'COMPLETED'));
ALTER TABLE goal_updates ADD COLUMN delta INTEGER;              -- how much a PROGRESS entry added (negative undoes)
ALTER TABLE goal_updates ALTER COLUMN body DROP NOT NULL;       -- a quick "+1" needs no note
CREATE INDEX goal_updates_goal_created_idx ON goal_updates(goal_id, created_at DESC);

-- One cheer per member per update.
CREATE TABLE goal_cheers (
  update_id  UUID NOT NULL REFERENCES goal_updates(id),
  member_id  UUID NOT NULL REFERENCES members(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (update_id, member_id)
);
