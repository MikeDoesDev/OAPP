CREATE TABLE communication_posts (
 id UUID PRIMARY KEY, author_id UUID NOT NULL REFERENCES members(id),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
 body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 10000),
 pinned BOOLEAN NOT NULL DEFAULT FALSE, removed BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMPTZ NOT NULL, updated_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE communication_replies (
 id UUID PRIMARY KEY, post_id UUID NOT NULL REFERENCES communication_posts(id),
 author_id UUID NOT NULL REFERENCES members(id), body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 2000),
 removed BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX communication_replies_post ON communication_replies(post_id, created_at);
CREATE TABLE communication_reactions (
 post_id UUID NOT NULL REFERENCES communication_posts(id), member_id UUID NOT NULL REFERENCES members(id),
 reaction TEXT NOT NULL CHECK(reaction IN ('like','celebrate','thanks')), PRIMARY KEY(post_id,member_id)
);
CREATE TABLE communication_reads (
 post_id UUID NOT NULL REFERENCES communication_posts(id), member_id UUID NOT NULL REFERENCES members(id),
 read_at TIMESTAMPTZ NOT NULL, PRIMARY KEY(post_id,member_id)
);
CREATE TABLE communication_polls (
 id UUID PRIMARY KEY, author_id UUID NOT NULL REFERENCES members(id),
 question TEXT NOT NULL CHECK(length(trim(question)) BETWEEN 1 AND 300),
 opens_at TIMESTAMPTZ NOT NULL, closes_at TIMESTAMPTZ NOT NULL CHECK(closes_at > opens_at),
 anonymous BOOLEAN NOT NULL DEFAULT FALSE, hide_until_close BOOLEAN NOT NULL DEFAULT TRUE,
 threshold INTEGER CHECK(threshold BETWEEN 50 AND 100), created_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE communication_options (
 id UUID PRIMARY KEY, poll_id UUID NOT NULL REFERENCES communication_polls(id),
 label TEXT NOT NULL CHECK(length(trim(label)) BETWEEN 1 AND 160), position INTEGER NOT NULL,
 UNIQUE(poll_id,id), UNIQUE(poll_id,position), UNIQUE(poll_id,label)
);
CREATE TABLE communication_votes (
 poll_id UUID NOT NULL REFERENCES communication_polls(id), member_id UUID NOT NULL REFERENCES members(id),
 option_id UUID NOT NULL, created_at TIMESTAMPTZ NOT NULL,
 PRIMARY KEY(poll_id,member_id), FOREIGN KEY(poll_id,option_id) REFERENCES communication_options(poll_id,id)
);
CREATE TABLE communication_documents (
 id UUID PRIMARY KEY, title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
 category TEXT NOT NULL CHECK(length(trim(category)) BETWEEN 1 AND 80), url TEXT NOT NULL,
 updated_by UUID NOT NULL REFERENCES members(id), updated_at TIMESTAMPTZ NOT NULL
);
