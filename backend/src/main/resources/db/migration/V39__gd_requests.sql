-- V39: Gladiator Dash requests (docs/superpowers/specs/2026-12-02-progress-events-gd-design.md, Phase 3).
-- Members ask for credit for one call, the Sponsorship Blitz, or one qualifying activity; GD reviewers decide.
-- Approval updates gd_status (calls, blitz) or records a check-in at the Gladiator Dash event. Additive only.
-- Back up first.
CREATE TABLE gd_requests (
  id            UUID PRIMARY KEY,
  member_id     UUID NOT NULL REFERENCES members(id),
  semester_id   UUID NOT NULL REFERENCES semesters(id),
  kind          TEXT NOT NULL CHECK (kind IN ('CALL', 'BLITZ', 'ACTIVITY')),
  happened_on   DATE NOT NULL,
  contact_name  TEXT CHECK (length(contact_name) <= 120),
  company       TEXT CHECK (length(company) <= 120),
  event_id      UUID REFERENCES events(id),
  other_name    TEXT CHECK (length(other_name) <= 120),
  details       TEXT CHECK (length(details) <= 2000),
  status        TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'DENIED', 'WITHDRAWN')),
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by    UUID REFERENCES members(id),
  decided_at    TIMESTAMPTZ,
  decision_note TEXT CHECK (length(decision_note) <= 500),
  CONSTRAINT gd_requests_call CHECK (kind <> 'CALL'
    OR (contact_name IS NOT NULL AND event_id IS NULL AND other_name IS NULL AND length(details) BETWEEN 20 AND 1000)),
  CONSTRAINT gd_requests_blitz CHECK (kind <> 'BLITZ'
    OR ((event_id IS NOT NULL OR other_name IS NOT NULL) AND length(details) BETWEEN 150 AND 2000)),
  CONSTRAINT gd_requests_activity CHECK (kind <> 'ACTIVITY' OR ((event_id IS NOT NULL) <> (other_name IS NOT NULL))),
  CONSTRAINT gd_requests_decided CHECK ((status IN ('APPROVED', 'DENIED')) = (decided_at IS NOT NULL))
);
CREATE INDEX gd_requests_member_idx ON gd_requests (member_id, semester_id);
CREATE INDEX gd_requests_queue_idx ON gd_requests (semester_id, status);
-- One waiting request per member per Gladiator Dash event.
CREATE UNIQUE INDEX gd_requests_one_waiting_activity ON gd_requests (member_id, event_id)
  WHERE kind = 'ACTIVITY' AND status = 'PENDING' AND event_id IS NOT NULL;
