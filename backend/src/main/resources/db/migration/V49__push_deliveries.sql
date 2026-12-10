-- V49: Phone notifications, part 2 (docs/delivery-plan.md T12).
-- One row per notification sent to a member's phones. The key is the same source key the notification center uses
-- (for example point:<id>:<decided_at>), so each notification goes out exactly once, even across restarts.
-- Also lets members turn the semester recap off (D23): the preference check now allows RECAP.
-- Additive only (a new table and a wider check). Back up first.

CREATE TABLE push_deliveries (
  member_id  UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL CHECK (length(source_key) <= 180),
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, source_key)
);

ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check
  CHECK (type IN ('REQUEST_DECISION', 'POST', 'POLL', 'MANDATORY_EVENT', 'RECAP'));
