-- V19: calendar-only events, and a link back to an imported calendar entry.
-- Additive: every existing event becomes kind POINTS and behaves exactly as before.
--
-- A CALENDAR event is on the org calendar for everyone to see (tailgates, holidays, socials) but has no check-in,
-- no points and can't be mandatory, so nobody is ever marked missing for it. An officer can turn one into a
-- POINTS event by giving it a category and points.

ALTER TABLE events ADD COLUMN kind TEXT NOT NULL DEFAULT 'POINTS' CHECK (kind IN ('POINTS', 'CALENDAR'));
ALTER TABLE events ALTER COLUMN category DROP NOT NULL;
ALTER TABLE events ADD CONSTRAINT events_points_need_category CHECK (kind = 'CALENDAR' OR category IS NOT NULL);
ALTER TABLE events ADD CONSTRAINT events_calendar_has_no_points CHECK (kind = 'POINTS' OR (points = 0 AND NOT mandatory));

-- All-day entries (First Day of Classes, Thanksgiving Break) run from midnight to midnight Central.
ALTER TABLE events ADD COLUMN all_day BOOLEAN NOT NULL DEFAULT FALSE;

-- Where an imported event came from, e.g. a Google Calendar event ID. Re-importing updates instead of duplicating.
ALTER TABLE events ADD COLUMN external_uid TEXT UNIQUE CHECK (external_uid IS NULL OR length(external_uid) <= 300);
