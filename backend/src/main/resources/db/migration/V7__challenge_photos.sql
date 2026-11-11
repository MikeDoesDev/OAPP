-- One optional photo per challenge entry. Visible only to the entry owner's challenge group.
-- Stored as re-encoded PNG bytes (metadata stripped); include in backup planning alongside goal_photos.
CREATE TABLE challenge_log_photos (
  id         UUID PRIMARY KEY,
  log_id     UUID NOT NULL UNIQUE REFERENCES challenge_logs(id),
  member_id  UUID NOT NULL REFERENCES members(id),
  image      BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX challenge_log_photos_member_idx ON challenge_log_photos(member_id);
