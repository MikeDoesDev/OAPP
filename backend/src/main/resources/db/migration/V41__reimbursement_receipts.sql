-- V41: Reimbursement follow-ups (Michael, December 7, 2026): an optional receipt photo, and the President reviews too.
-- Additive only. Back up first.

-- One optional receipt per request, kept apart so request lists never load image bytes. Re-encoded JPEG/PNG with
-- metadata stripped (PhotoProcessor). Visible to the member and finance reviewers only. Include in backup planning.
CREATE TABLE reimbursement_receipts (
  request_id UUID PRIMARY KEY REFERENCES reimbursements(id),
  image      BYTEA NOT NULL,
  added_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO position_permissions (position_key, permission) VALUES ('president', 'finance') ON CONFLICT DO NOTHING;
