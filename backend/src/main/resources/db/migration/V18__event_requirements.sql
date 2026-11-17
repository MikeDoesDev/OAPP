-- V18: point requirements for restricted events (e.g. Semi Formal: 6 Service, 3 Brotherhood, 4 Leadership by Dec 1).
-- Additive. An event without a row here is open to everyone, as before.

CREATE TABLE event_requirements (
  event_id        UUID PRIMARY KEY REFERENCES events(id),
  service_min     INTEGER NOT NULL DEFAULT 0 CHECK (service_min BETWEEN 0 AND 1000),
  brotherhood_min INTEGER NOT NULL DEFAULT 0 CHECK (brotherhood_min BETWEEN 0 AND 1000),
  leadership_min  INTEGER NOT NULL DEFAULT 0 CHECK (leadership_min BETWEEN 0 AND 1000),
  gd_required     BOOLEAN NOT NULL DEFAULT FALSE,
  -- Points must be earned by the end of this day (Central Time).
  deadline        DATE NOT NULL,
  -- Off: members who don't qualify are only flagged for officers. On: their check-in is refused.
  block_check_in  BOOLEAN NOT NULL DEFAULT FALSE,
  note            TEXT CHECK (note IS NULL OR length(note) <= 300),
  updated_by      UUID NOT NULL REFERENCES members(id),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (service_min + brotherhood_min + leadership_min > 0 OR gd_required)
);

-- The single "Is Gladiator Dash required for Semi eligibility?" setting is replaced by the per-event
-- Gladiator Dash choice above. A stored value, if an officer ever set one, is left in place but no longer read.
