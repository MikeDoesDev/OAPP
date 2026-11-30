-- V37: when each member last looked at their group's posts (docs/mobile-ux-plan.md item 4, "a dot on the Group tab
-- shows unread posts"). One row per member per semester, kept on the server so the dot clears on every device.
-- Additive. Back up first.
CREATE TABLE group_post_reads (
  member_id   UUID NOT NULL REFERENCES members(id),
  semester_id UUID NOT NULL REFERENCES semesters(id),
  seen_at     TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (member_id, semester_id)
);
