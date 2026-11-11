-- Leadership Officer appointments: who appointed whom, plus an audit trail for appoint/revoke.
ALTER TABLE leadership_officers
  ADD COLUMN appointed_by UUID REFERENCES members(id),
  ADD COLUMN appointed_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE leadership_audit (
  id          UUID PRIMARY KEY,
  actor_id    UUID NOT NULL REFERENCES members(id),
  semester_id UUID NOT NULL REFERENCES semesters(id),
  action      TEXT NOT NULL,
  subject_id  UUID,
  detail      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX leadership_audit_semester_idx ON leadership_audit(semester_id, created_at DESC);

-- Challenge formats. Existing challenges were running totals, which behave like 'count'.
ALTER TABLE leadership_challenges
  ADD COLUMN format TEXT NOT NULL DEFAULT 'count'
    CHECK (format IN ('completion', 'daily', 'count', 'rounds', 'distance')),
  ADD COLUMN created_by UUID REFERENCES members(id),
  ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE leadership_challenges ALTER COLUMN target TYPE NUMERIC(10,2);

-- Dated, append-only challenge entries. Removal keeps the row and records who removed it and why.
CREATE TABLE challenge_logs (
  id           UUID PRIMARY KEY,
  challenge_id UUID NOT NULL,
  member_id    UUID NOT NULL,
  entry_date   DATE NOT NULL,
  amount       NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  note         TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  voided_at    TIMESTAMPTZ,
  voided_by    UUID REFERENCES members(id),
  void_reason  TEXT,
  FOREIGN KEY (challenge_id, member_id) REFERENCES challenge_participants(challenge_id, member_id)
);
CREATE INDEX challenge_logs_active_idx ON challenge_logs(challenge_id, member_id) WHERE voided_at IS NULL;

-- Carry each existing running total forward as a single entry so standings do not change.
INSERT INTO challenge_logs (id, challenge_id, member_id, entry_date, amount, note)
SELECT gen_random_uuid(), e.challenge_id, e.member_id,
       GREATEST(c.starts_on, LEAST(c.ends_on, (now() AT TIME ZONE 'America/Chicago')::date)),
       e.amount, 'Total carried over from the previous challenge format'
FROM challenge_entries e
JOIN leadership_challenges c ON c.id = e.challenge_id
WHERE e.amount > 0;

DROP TABLE challenge_entries;
