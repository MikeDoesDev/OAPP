-- V13: policy settings, a general audit log, Gladiator Dash tracking, late check-ins, closed semesters.
-- Additive only: no existing column or row is changed, so every earlier record keeps its meaning.

-- Organization policy as data. A missing row means "use the default" defined in Settings.java.
CREATE TABLE settings (
  key        TEXT PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 80),
  value      TEXT NOT NULL CHECK (length(value) <= 500),
  updated_by UUID REFERENCES members(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One history for officer actions that are not point corrections (those stay in point_audit):
-- setting changes, role changes, Gladiator Dash records, semester open/close, and later features.
CREATE TABLE audit_log (
  id          UUID PRIMARY KEY,
  actor_id    UUID NOT NULL REFERENCES members(id),
  action      TEXT NOT NULL CHECK (length(action) BETWEEN 1 AND 60),
  member_id   UUID REFERENCES members(id),      -- the member the action is about, if any
  semester_id UUID REFERENCES semesters(id),    -- the semester it belongs to, if any
  detail      TEXT NOT NULL CHECK (length(detail) <= 1000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX audit_log_created_idx ON audit_log(created_at DESC);
CREATE INDEX audit_log_member_idx ON audit_log(member_id, created_at DESC);

-- Gladiator Dash: officer-recorded, never self-reported.
-- The qualifying activities are a list officers keep per semester.
CREATE TABLE gd_activities (
  id          UUID PRIMARY KEY,
  semester_id UUID NOT NULL REFERENCES semesters(id),
  name        TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  active      BOOLEAN NOT NULL DEFAULT TRUE,     -- retired activities stay for history but can't be newly recorded
  created_by  UUID NOT NULL REFERENCES members(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX gd_activities_name_idx ON gd_activities(semester_id, lower(trim(name)));

-- Calls made and whether the Sponsorship Blitz is done, per member per semester.
CREATE TABLE gd_status (
  member_id   UUID NOT NULL REFERENCES members(id),
  semester_id UUID NOT NULL REFERENCES semesters(id),
  calls       INTEGER NOT NULL DEFAULT 0 CHECK (calls BETWEEN 0 AND 1000),
  blitz       BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by  UUID NOT NULL REFERENCES members(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, semester_id)
);

-- A member completed a qualifying activity. The key makes each activity count once per member.
CREATE TABLE gd_completions (
  member_id   UUID NOT NULL REFERENCES members(id),
  activity_id UUID NOT NULL REFERENCES gd_activities(id),
  recorded_by UUID NOT NULL REFERENCES members(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, activity_id)
);

-- Late check-ins: an optional cutoff per event, and a flag on the attendance it applies to.
ALTER TABLE events ADD COLUMN late_after TIMESTAMPTZ;
ALTER TABLE events ADD CONSTRAINT events_late_after_in_window
  CHECK (late_after IS NULL OR (late_after > opens_at AND late_after < closes_at));
ALTER TABLE attendance ADD COLUMN late BOOLEAN NOT NULL DEFAULT FALSE;

-- A closed semester is read-only: its points, events and Gladiator Dash records can be viewed but not changed
-- until an officer reopens it. NULL means open.
ALTER TABLE semesters ADD COLUMN closed_at TIMESTAMPTZ;
ALTER TABLE semesters ADD COLUMN closed_by UUID REFERENCES members(id);
