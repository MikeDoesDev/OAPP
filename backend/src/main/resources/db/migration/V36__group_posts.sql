-- V36: the group as a shared space (docs/mobile-ux-plan.md item 4). Members post to their group; everyone in the
-- group can react. Same privacy as goals: only that group, that semester. Additive. Back up first.
CREATE TABLE group_posts (
  id          UUID PRIMARY KEY,
  group_id    UUID NOT NULL REFERENCES leadership_groups(id),
  semester_id UUID NOT NULL REFERENCES semesters(id),
  member_id   UUID NOT NULL REFERENCES members(id),
  body        TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 1000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  edited_at   TIMESTAMPTZ,
  deleted_at  TIMESTAMPTZ
);
CREATE INDEX group_posts_feed_idx ON group_posts(group_id, semester_id, created_at DESC) WHERE deleted_at IS NULL;

-- One of each reaction per person per post.
CREATE TABLE group_post_reactions (
  post_id    UUID NOT NULL REFERENCES group_posts(id) ON DELETE CASCADE,
  member_id  UUID NOT NULL REFERENCES members(id),
  emoji      TEXT NOT NULL CHECK (emoji IN ('👍', '❤️', '🔥', '💪', '😂')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, member_id, emoji)
);
