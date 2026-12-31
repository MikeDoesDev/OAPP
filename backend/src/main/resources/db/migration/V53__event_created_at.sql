-- V53: When each event was created (docs/plan-wave-8.md T47), so the Slack channel announces only events created
-- after its switch went on (docs/decisions.md D26).
-- Events from before this migration keep NULL and are never announced. New rows get the time by default, so the
-- previous release, whose INSERTs don't name the column, still fills it in.
-- Additive only (one nullable column): the previous release ignores it. Back up first.

ALTER TABLE events ADD COLUMN created_at TIMESTAMPTZ;
ALTER TABLE events ALTER COLUMN created_at SET DEFAULT now();
