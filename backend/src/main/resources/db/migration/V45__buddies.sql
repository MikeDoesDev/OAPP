-- V45: Accountability buddies (docs/plan-wave-5.md T27, docs/decisions.md D19, officer decision 17).
-- Two active members who both agree see each other's points, pace, attendance rate and next useful events, and can
-- send one "check in" a day. Hidden until officers turn on the buddies.enabled setting.
-- Additive only. Back up first.

-- One row per invitation. member_a invited member_b; PENDING until member_b accepts (ACTIVE) or either side ends it
-- (ENDED, which also covers a declined or withdrawn invitation). Nobody is told who ended it.
CREATE TABLE buddy_pairs (
  id          UUID PRIMARY KEY,
  semester_id UUID NOT NULL REFERENCES semesters(id),
  member_a    UUID NOT NULL REFERENCES members(id),
  member_b    UUID NOT NULL REFERENCES members(id),
  status      TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACTIVE', 'ENDED')),
  invited_by  UUID NOT NULL REFERENCES members(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  ended_at    TIMESTAMPTZ,
  CHECK (member_a <> member_b)
);

-- One active pair per member per semester. A member can be either side of a pair, so the service also locks both
-- members before pairing; these indexes are the backstop. One invitation waiting at a time per inviter.
CREATE UNIQUE INDEX buddy_pairs_active_a ON buddy_pairs (semester_id, member_a) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX buddy_pairs_active_b ON buddy_pairs (semester_id, member_b) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX buddy_pairs_one_invite ON buddy_pairs (semester_id, member_a) WHERE status = 'PENDING';
CREATE INDEX buddy_pairs_invitee ON buddy_pairs (member_b) WHERE status = 'PENDING';

-- "Check in" nudges: an in-app notification to the buddy. At most one a day (Central Time) per pair.
CREATE TABLE buddy_checkins (
  id          UUID PRIMARY KEY,
  pair_id     UUID NOT NULL REFERENCES buddy_pairs(id),
  from_member UUID NOT NULL REFERENCES members(id),
  to_member   UUID NOT NULL REFERENCES members(id),
  message     TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 300),
  sent_on     DATE NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (pair_id, sent_on)
);
CREATE INDEX buddy_checkins_to ON buddy_checkins (to_member, created_at);
