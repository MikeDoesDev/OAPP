-- Excused absences for mandatory events. Officers approve or deny; the member's request history is kept.
CREATE TABLE absence_requests (
  id            UUID PRIMARY KEY,
  member_id     UUID NOT NULL REFERENCES members(id),
  event_id      UUID NOT NULL REFERENCES events(id),
  reason        TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  status        TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'DENIED', 'WITHDRAWN')),
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by    UUID REFERENCES members(id),
  decided_at    TIMESTAMPTZ,
  decision_note TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 500)
);
-- At most one live (pending or approved) request per member per event; denied/withdrawn ones stay as history.
CREATE UNIQUE INDEX absence_requests_one_live ON absence_requests(member_id, event_id) WHERE status IN ('PENDING', 'APPROVED');
CREATE INDEX absence_requests_status_idx ON absence_requests(status, submitted_at);
