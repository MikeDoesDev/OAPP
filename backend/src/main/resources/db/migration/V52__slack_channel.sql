-- V52: Announcements in a Slack channel (docs/plan-wave-7.md T39, docs/decisions.md D26).
-- The app posts new bulletin posts, new polls, a weekly events digest and event reminders in the Slack channel
-- officers chose. Each item is posted once: its key is written here before posting, and removed again if Slack
-- refuses, so it is tried later. Slack's last error for a channel is kept, so officers see it next to the setting and
-- the app waits before trying again. No member data.
-- Additive only (two new tables): the previous release ignores them. Back up first.

CREATE TABLE slack_channel_posts (
  source_key TEXT PRIMARY KEY CHECK (length(source_key) <= 200),
  posted_at  TIMESTAMPTZ NOT NULL
);

CREATE TABLE slack_channel_errors (
  channel_id TEXT PRIMARY KEY CHECK (channel_id ~ '^[CG][A-Z0-9]{6,}$'),
  error      TEXT NOT NULL CHECK (length(error) <= 100),
  failed_at  TIMESTAMPTZ NOT NULL
);
