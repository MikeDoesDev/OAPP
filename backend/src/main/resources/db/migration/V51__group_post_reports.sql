-- V51: Members report a group post; officers with the "posts" switch review only reported posts (T38, decision D25).
-- One report per member per post: reporting again updates the reason and reopens it. Removal is soft: the post stays,
-- marked removed, and the group sees "Removed by an officer" in its place. Additive only. Back up first.
CREATE TABLE group_post_reports (
  post_id     UUID NOT NULL REFERENCES group_posts(id),
  member_id   UUID NOT NULL REFERENCES members(id),
  reason      TEXT CHECK (length(reason) <= 280),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES members(id),
  resolution  TEXT CHECK (resolution IN ('REMOVED', 'DISMISSED')),
  PRIMARY KEY (post_id, member_id),
  CONSTRAINT group_post_reports_resolved CHECK ((resolved_at IS NULL) = (resolution IS NULL))
);
CREATE INDEX group_post_reports_open_idx ON group_post_reports(post_id) WHERE resolved_at IS NULL;

ALTER TABLE group_posts ADD COLUMN removed_at TIMESTAMPTZ;
ALTER TABLE group_posts ADD COLUMN removed_by UUID REFERENCES members(id);
