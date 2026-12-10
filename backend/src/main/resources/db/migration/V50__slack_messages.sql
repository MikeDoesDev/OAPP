-- V50: Slack direct messages (docs/delivery-plan.md T17, docs/decisions.md D24).
-- A member who connects Slack in Me is looked up in the One Army workspace by their app email. Only the Slack user ID
-- is kept, and disconnecting deletes the row. Each notification goes once per channel: push_deliveries gains a
-- channel column ('push' for every existing row) and its key widens to include it. Members also choose, per type,
-- whether it goes to Slack (on unless they turn it off).
-- Additive only (a new table, new columns with defaults, a wider key): the previous release writes 'push' rows as
-- before. Back up first.

CREATE TABLE slack_accounts (
  member_id     UUID PRIMARY KEY REFERENCES members(id) ON DELETE CASCADE,
  slack_user_id TEXT NOT NULL CHECK (slack_user_id ~ '^[UW][A-Z0-9]{2,30}$'),
  linked_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE push_deliveries ADD COLUMN channel TEXT NOT NULL DEFAULT 'push' CHECK (channel IN ('push', 'slack'));
ALTER TABLE push_deliveries DROP CONSTRAINT push_deliveries_pkey, ADD PRIMARY KEY (member_id, source_key, channel);

ALTER TABLE notification_preferences ADD COLUMN slack BOOLEAN NOT NULL DEFAULT true;
