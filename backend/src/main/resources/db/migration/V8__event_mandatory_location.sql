-- Member Events page: officers mark events mandatory and can add a location. Existing events stay optional.
ALTER TABLE events ADD COLUMN mandatory BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE events ADD COLUMN location TEXT CHECK (location IS NULL OR length(location) <= 120);
CREATE INDEX events_semester_opens_idx ON events(semester_id, opens_at);
