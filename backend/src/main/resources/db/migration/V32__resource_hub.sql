-- V32: the resource hub (docs/product-plan.md B7, decisions D15).
-- Additive. Back up first (scripts\backup.ps1, then scripts\restore-check.ps1).

ALTER TABLE communication_documents
  ADD COLUMN description      TEXT CHECK (description IS NULL OR length(description) <= 300),
  -- Pinned documents (the essentials) come first.
  ADD COLUMN pinned           BOOLEAN NOT NULL DEFAULT FALSE,
  -- 'officers': only officers receive it from the server at all.
  ADD COLUMN audience         TEXT NOT NULL DEFAULT 'members' CHECK (audience IN ('members', 'officers')),
  -- Who looks after it: a position, not a person, so it survives officer turnover.
  ADD COLUMN steward_position TEXT REFERENCES positions(key),
  ADD COLUMN reviewed_on      DATE;

-- "Report a problem": a broken link, an outdated file, no access.
CREATE TABLE document_reports (
  id          UUID PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES communication_documents(id) ON DELETE CASCADE,
  member_id   UUID NOT NULL REFERENCES members(id),
  note        TEXT NOT NULL CHECK (length(trim(note)) BETWEEN 1 AND 500),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES members(id)
);
CREATE INDEX document_reports_open_idx ON document_reports(document_id) WHERE resolved_at IS NULL;
