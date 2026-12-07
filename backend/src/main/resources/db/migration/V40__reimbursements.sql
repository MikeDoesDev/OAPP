-- V40: Reimbursement requests (docs/superpowers/plans/2026-12-07-finance-reimbursements.md).
-- Members ask to be paid back; finance reviewers (the Treasurer by default) approve, deny and mark paid.
-- Payout details are copied onto each request so a later change to the saved method doesn't change what was asked.
-- Additive only. Back up first.

-- The member's saved payout method (F3). Private: only the member and finance reviewers read it.
CREATE TABLE member_payout (
  member_id  UUID PRIMARY KEY REFERENCES members(id),
  method     TEXT NOT NULL CHECK (method IN ('VENMO', 'ZELLE')),
  handle     TEXT NOT NULL CHECK (length(handle) BETWEEN 3 AND 254),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reimbursements (
  id             UUID PRIMARY KEY,
  member_id      UUID NOT NULL REFERENCES members(id),
  purpose        TEXT NOT NULL CHECK (length(purpose) BETWEEN 3 AND 200),
  amount_cents   INTEGER NOT NULL CHECK (amount_cents BETWEEN 1 AND 500000),
  spent_on       DATE NOT NULL,
  payout_method  TEXT NOT NULL CHECK (payout_method IN ('VENMO', 'ZELLE')),
  payout_handle  TEXT NOT NULL CHECK (length(payout_handle) BETWEEN 3 AND 254),
  status         TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'PAID', 'DENIED', 'WITHDRAWN')),
  submitted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by     UUID REFERENCES members(id),
  decided_at     TIMESTAMPTZ,
  decision_note  TEXT CHECK (length(decision_note) <= 500),
  paid_by        UUID REFERENCES members(id),
  paid_at        TIMESTAMPTZ,
  paid_note      TEXT CHECK (length(paid_note) <= 200),
  CONSTRAINT reimbursements_decided CHECK ((status IN ('APPROVED', 'PAID', 'DENIED')) = (decided_at IS NOT NULL)),
  CONSTRAINT reimbursements_paid CHECK ((status = 'PAID') = (paid_at IS NOT NULL)),
  CONSTRAINT reimbursements_denied_reason CHECK (status <> 'DENIED' OR decision_note IS NOT NULL),
  CONSTRAINT reimbursements_not_self CHECK (decided_by IS NULL OR decided_by <> member_id),
  CONSTRAINT reimbursements_not_self_paid CHECK (paid_by IS NULL OR paid_by <> member_id)
);
CREATE INDEX reimbursements_member_idx ON reimbursements (member_id, submitted_at DESC);
CREATE INDEX reimbursements_open_idx ON reimbursements (status) WHERE status IN ('PENDING', 'APPROVED');

-- The finance switch (Positions.PERMISSIONS). Treasurer gets it. Admin holds every switch already.
ALTER TABLE position_permissions DROP CONSTRAINT position_permissions_permission_check;
ALTER TABLE position_permissions ADD CONSTRAINT position_permissions_permission_check CHECK (permission IN (
  'events_all', 'events_brotherhood', 'events_service', 'events_leadership',
  'requests_all', 'requests_brotherhood', 'requests_service', 'requests_leadership',
  'points_correct', 'gd', 'posts', 'challenges', 'roster', 'semesters', 'positions', 'finance'));
INSERT INTO position_permissions (position_key, permission) VALUES ('treasurer', 'finance');
