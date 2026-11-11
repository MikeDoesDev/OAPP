CREATE TABLE members (
 id UUID PRIMARY KEY,
 email TEXT NOT NULL UNIQUE CHECK (email = lower(trim(email))),
 google_subject TEXT UNIQUE,
 display_name TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','officer')),
 active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE semesters (
 id UUID PRIMARY KEY,
 name TEXT NOT NULL,
 gd_required BOOLEAN
);
CREATE TABLE events (
 id UUID PRIMARY KEY,
 semester_id UUID NOT NULL REFERENCES semesters(id),
 title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
 category TEXT NOT NULL CHECK (category IN ('Service','Brotherhood','Leadership')),
 points INTEGER NOT NULL CHECK (points BETWEEN 0 AND 1000),
 opens_at TIMESTAMPTZ NOT NULL,
 closes_at TIMESTAMPTZ NOT NULL CHECK (closes_at > opens_at),
 token_hash TEXT NOT NULL UNIQUE,
 closed BOOLEAN NOT NULL DEFAULT FALSE,
 created_by UUID NOT NULL REFERENCES members(id)
);
CREATE TABLE attendance (
 id UUID PRIMARY KEY,
 member_id UUID NOT NULL REFERENCES members(id),
 event_id UUID NOT NULL REFERENCES events(id),
 semester_id UUID NOT NULL REFERENCES semesters(id),
 category TEXT NOT NULL CHECK (category IN ('Service','Brotherhood','Leadership')),
 awarded_points INTEGER NOT NULL CHECK (awarded_points BETWEEN 0 AND 1000),
 recorded_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(member_id,event_id)
);
CREATE INDEX attendance_progress_idx ON attendance(member_id,semester_id);
