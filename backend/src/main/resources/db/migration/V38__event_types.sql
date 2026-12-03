-- V38: event types (docs/superpowers/specs/2026-12-02-progress-events-gd-design.md, Phase 2).
-- One type per event: Service, Brotherhood or Leadership (with points), Gladiator Dash or Sponsorship Blitz
-- (never points), or none. Any check-in event can be mandatory, typed or not. Check-ins snapshot the type as their
-- category; category totals still count only the three point types. Additive except two permission defaults.
-- Back up first.

-- The original column checks ('Service','Brotherhood','Leadership') on events and attendance, whatever their names.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname, conrelid::regclass AS tbl FROM pg_constraint
    WHERE contype = 'c' AND conrelid IN ('events'::regclass, 'attendance'::regclass)
      AND pg_get_constraintdef(oid) LIKE '%Leadership%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
END $$;

ALTER TABLE events ADD CONSTRAINT events_type_check
  CHECK (category IS NULL OR category IN ('Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Sponsorship Blitz'));
-- A check-in event may have no type now (a mandatory meeting). Points only for the three point types.
ALTER TABLE events DROP CONSTRAINT events_points_need_category;
ALTER TABLE events ADD CONSTRAINT events_points_need_a_point_type
  CHECK (points = 0 OR category IN ('Service', 'Brotherhood', 'Leadership'));

ALTER TABLE attendance ALTER COLUMN category DROP NOT NULL;
ALTER TABLE attendance ADD CONSTRAINT attendance_type_check
  CHECK (category IS NULL OR category IN ('Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Sponsorship Blitz'));
-- Officer corrections on a typeless meeting's check-in are audited with no category.
ALTER TABLE point_audit ALTER COLUMN category DROP NOT NULL;

-- Andrew, 2 Dec 2026: Social oversees no other area; Gladiator Dash is President, VP and the GD leads.
DELETE FROM position_permissions WHERE position_key = 'social' AND permission = 'events_all';
DELETE FROM position_permissions WHERE position_key = 'fundraising' AND permission = 'gd';
