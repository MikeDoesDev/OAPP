-- V35: Slack companion, first step (docs/decisions.md D17): "Discuss in Slack" links. No Slack account, token or
-- webhook is stored or used; members follow an ordinary link, and Slack decides whether they can see the channel.
-- Additive. Back up first (scripts\backup.ps1, then scripts\restore-check.ps1).
CREATE TABLE slack_channels (
  topic      TEXT PRIMARY KEY CHECK (topic IN ('general', 'Service', 'Brotherhood', 'Leadership', 'officers')),
  label      TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 80),
  url        TEXT NOT NULL CHECK (url ~ '^https://[A-Za-z0-9-]+\.slack\.com/' AND length(url) <= 300),
  updated_by UUID NOT NULL REFERENCES members(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
