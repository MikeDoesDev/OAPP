-- Automatic Google Calendar sync (docs/next-plan.md item 5). One row at most: the calendar's iCal address, which an
-- Admin pastes once. A secret address is a password for that calendar, so the app never shows it back in full.
CREATE TABLE calendar_sync (
  id            SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  address       TEXT NOT NULL CHECK (length(address) <= 400),
  configured_by UUID NOT NULL REFERENCES members(id),
  configured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_run_at   TIMESTAMPTZ,
  last_ok_at    TIMESTAMPTZ,
  last_result   TEXT,
  last_error    TEXT
);
