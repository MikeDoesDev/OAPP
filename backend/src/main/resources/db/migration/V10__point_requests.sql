-- Member point requests: a missed check-in for an event, or other activity (e.g. off-site service).
-- Officers approve (creating normal, audited credit) or deny with a reason.
CREATE TABLE point_requests (
  id              UUID PRIMARY KEY,
  member_id       UUID NOT NULL REFERENCES members(id),
  semester_id     UUID NOT NULL REFERENCES semesters(id),
  kind            TEXT NOT NULL CHECK (kind IN ('EVENT', 'OTHER')),
  event_id        UUID REFERENCES events(id),
  category        TEXT CHECK (category IN ('Service', 'Brotherhood', 'Leadership')),
  points          INTEGER CHECK (points BETWEEN 1 AND 10),
  activity_date   DATE,
  description     TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 1000),
  witness_id      UUID REFERENCES members(id),
  status          TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'DENIED', 'WITHDRAWN')),
  submitted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by      UUID REFERENCES members(id),
  decided_at      TIMESTAMPTZ,
  decision_note   TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 500),
  approved_points INTEGER,
  CHECK ((kind = 'EVENT' AND event_id IS NOT NULL)
      OR (kind = 'OTHER' AND event_id IS NULL AND category IS NOT NULL AND points IS NOT NULL AND activity_date IS NOT NULL))
);
-- One pending missed-check-in request per member per event.
CREATE UNIQUE INDEX point_requests_one_pending_event ON point_requests(member_id, event_id) WHERE kind = 'EVENT' AND status = 'PENDING';
CREATE INDEX point_requests_queue_idx ON point_requests(semester_id, status, submitted_at);

-- Optional proof photo, kept apart so request lists never load image bytes. Visible to the member and officers only.
CREATE TABLE point_request_photos (
  request_id UUID PRIMARY KEY REFERENCES point_requests(id),
  image      BYTEA NOT NULL
);
