CREATE TABLE notification_preferences (
 member_id UUID NOT NULL REFERENCES members(id),
 type TEXT NOT NULL CHECK (type IN ('REQUEST_DECISION','POST','POLL','MANDATORY_EVENT')),
 enabled BOOLEAN NOT NULL DEFAULT TRUE,
 PRIMARY KEY(member_id, type)
);
-- Stable source identities also allow a future push delivery ledger without changing preferences/read state.
CREATE TABLE notification_reads (
 member_id UUID NOT NULL REFERENCES members(id),
 notification_key TEXT NOT NULL CHECK (length(notification_key) <= 180),
 read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(member_id, notification_key)
);
CREATE TABLE calendar_feeds (
 member_id UUID PRIMARY KEY REFERENCES members(id),
 semester_id UUID NOT NULL REFERENCES semesters(id),
 token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) = 64),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
