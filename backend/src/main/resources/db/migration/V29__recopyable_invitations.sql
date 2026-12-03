-- V29: invitation links an officer can copy again (docs/product-plan.md B1, docs/decisions.md D3).
-- Additive. Back up first (scripts\backup.ps1, then scripts\restore-check.ps1).

-- New links are signed (id.version.signature) and can be rebuilt; links made before this stay 'legacy':
-- they keep working through token_hash, but can't be shown again, only replaced.
ALTER TABLE invitations ADD COLUMN link_kind TEXT NOT NULL DEFAULT 'legacy' CHECK (link_kind IN ('legacy', 'signed'));
ALTER TABLE invitations ADD COLUMN version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1);
-- Group links: how many requests may wait for review at once (the member limit is max_uses).
ALTER TABLE invitations ADD COLUMN pending_cap INTEGER NOT NULL DEFAULT 50 CHECK (pending_cap BETWEEN 1 AND 500);

-- A group link's limit now counts approved members, not requests (D3). Recount existing group links.
UPDATE invitations i SET uses = (SELECT count(*) FROM join_requests j WHERE j.invitation_id = i.id AND j.status = 'approved')
WHERE i.email IS NULL;

-- Server-generated secrets, used only when the matching environment variable isn't set.
CREATE TABLE app_secrets (
  name       TEXT PRIMARY KEY CHECK (length(name) BETWEEN 1 AND 60),
  value      BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
