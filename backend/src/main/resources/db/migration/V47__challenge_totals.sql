-- V47: Challenge totals and leaderboard (docs/plan-wave-6.md T28).
-- A challenge now says how groups are ranked: by their members' capped average progress (every challenge so far, and
-- completion challenges from now on), by the group's running total, or by that total divided by the group's
-- participants frozen at publication. Existing rows keep the capped average, so their standings don't change.
-- The short unit label ("lb", "push-ups") is the existing `unit` column: new challenges store at most 12 characters,
-- checked by the server, and may leave it empty so the number stands alone.
-- Additive only. Back up first.

ALTER TABLE leadership_challenges
  ADD COLUMN scoring TEXT NOT NULL DEFAULT 'CAPPED_AVERAGE'
    CHECK (scoring IN ('CAPPED_AVERAGE', 'TOTAL', 'PER_MEMBER'));
