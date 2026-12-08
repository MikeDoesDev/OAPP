-- V43: Web Push subscriptions (docs/delivery-plan.md T9).
-- One row per browser that turned on phone notifications. The browser's push service gives the endpoint and the two
-- keys the server encrypts each message with; nothing else about the device is kept. At most 5 per member (the
-- oldest is removed by the app), and a subscription the push service reports as gone is deleted.
-- Additive only. Back up first.

CREATE TABLE push_subscriptions (
  id              UUID PRIMARY KEY,
  member_id       UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  endpoint        TEXT NOT NULL UNIQUE CHECK (length(endpoint) <= 1000),
  p256dh          TEXT NOT NULL,
  auth            TEXT NOT NULL,
  device_label    TEXT CHECK (length(device_label) <= 80),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_success_at TIMESTAMPTZ,
  failure_count   INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX push_subscriptions_member ON push_subscriptions(member_id, created_at);
