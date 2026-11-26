-- V31: when an event happens, separate from when check-in is open (docs/decisions.md D2).
-- Additive. Back up first (scripts\backup.ps1, then scripts\restore-check.ps1).
--
-- opens_at/closes_at stay the check-in window. starts_at/ends_at are the event's own time, set only when an officer
-- makes them differ; NULL means "same as the check-in window", so every existing event and every calendar import
-- behaves exactly as before. Readers use COALESCE(starts_at, opens_at) and COALESCE(ends_at, closes_at).
ALTER TABLE events ADD COLUMN starts_at TIMESTAMPTZ;
ALTER TABLE events ADD COLUMN ends_at TIMESTAMPTZ;
ALTER TABLE events ADD CONSTRAINT events_time_both_or_neither CHECK ((starts_at IS NULL) = (ends_at IS NULL));
ALTER TABLE events ADD CONSTRAINT events_time_order CHECK (ends_at IS NULL OR ends_at > starts_at);
CREATE INDEX events_semester_start_idx ON events (semester_id, (COALESCE(starts_at, opens_at)));
