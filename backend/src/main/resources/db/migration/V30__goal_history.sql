-- V30: start collecting the history the monthly goal view needs (docs/product-plan.md §7, B13; decisions D5).
-- Data only: nothing reads these yet. Additive. Back up first (scripts\backup.ps1, then scripts\restore-check.ps1).

-- 1. The day a log counts for, in Central Time. Today it is always the day it was written; later a member may
--    log for an earlier day. Every insert path (old and new code) gets it from the trigger.
ALTER TABLE goal_updates ADD COLUMN logged_for DATE;
UPDATE goal_updates SET logged_for = (created_at AT TIME ZONE 'America/Chicago')::date;
ALTER TABLE goal_updates ALTER COLUMN logged_for SET NOT NULL;
CREATE INDEX goal_updates_goal_logged_idx ON goal_updates(goal_id, logged_for);

CREATE FUNCTION goal_updates_logged_for() RETURNS trigger AS $$
BEGIN
  NEW.logged_for := COALESCE(NEW.logged_for, (COALESCE(NEW.created_at, now()) AT TIME ZONE 'America/Chicago')::date);
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER goal_updates_logged_for BEFORE INSERT ON goal_updates
  FOR EACH ROW EXECUTE FUNCTION goal_updates_logged_for();

-- 2. Every target a goal has had, from the day it took effect, so changing a target never rewrites earlier weeks.
--    One row per goal per day: a second change on the same day replaces the first.
CREATE TABLE goal_targets (
  goal_id        UUID NOT NULL REFERENCES personal_goals(id),
  kind           TEXT NOT NULL CHECK (kind IN ('DONE', 'COUNT', 'HABIT')),
  target         INTEGER CHECK (target IS NULL OR target > 0),
  effective_from DATE NOT NULL,
  PRIMARY KEY (goal_id, effective_from)
);
INSERT INTO goal_targets (goal_id, kind, target, effective_from)
SELECT id, kind, target, (created_at AT TIME ZONE 'America/Chicago')::date FROM personal_goals;

CREATE FUNCTION personal_goals_target_history() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO goal_targets (goal_id, kind, target, effective_from)
    VALUES (NEW.id, NEW.kind, NEW.target, (COALESCE(NEW.created_at, now()) AT TIME ZONE 'America/Chicago')::date)
    ON CONFLICT (goal_id, effective_from) DO UPDATE SET kind = EXCLUDED.kind, target = EXCLUDED.target;
  ELSIF NEW.target IS DISTINCT FROM OLD.target OR NEW.kind IS DISTINCT FROM OLD.kind THEN
    INSERT INTO goal_targets (goal_id, kind, target, effective_from)
    VALUES (NEW.id, NEW.kind, NEW.target, (now() AT TIME ZONE 'America/Chicago')::date)
    ON CONFLICT (goal_id, effective_from) DO UPDATE SET kind = EXCLUDED.kind, target = EXCLUDED.target;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER personal_goals_target_history AFTER INSERT OR UPDATE OF target, kind ON personal_goals
  FOR EACH ROW EXECUTE FUNCTION personal_goals_target_history();
