-- Leadership positions (docs/next-plan.md item 4, step one). A position is a named seat; a member can hold several.
-- Every position comes with officer access (members.role stays the base check). Admin is the top level: once an
-- Admin exists, only Admins assign positions, grant or revoke officer access, change settings, close semesters and
-- read the audit history. Positions are held until an Admin changes them.
CREATE TABLE positions (
  key   TEXT PRIMARY KEY CHECK (key ~ '^[a-z_]{2,40}$'),
  title TEXT NOT NULL UNIQUE CHECK (length(title) BETWEEN 1 AND 60),
  sort  SMALLINT NOT NULL UNIQUE
);

INSERT INTO positions (key, title, sort) VALUES
  ('admin', 'Admin', 1),
  ('president', 'President', 2),
  ('vice_president', 'Vice President', 3),
  ('treasurer', 'Treasurer', 4),
  ('brotherhood', 'Brotherhood', 5),
  ('service', 'Service', 6),
  ('social', 'Social', 7),
  ('fundraising', 'Fundraising', 8);

CREATE TABLE member_positions (
  member_id    UUID NOT NULL REFERENCES members(id),
  position_key TEXT NOT NULL REFERENCES positions(key),
  granted_by   UUID REFERENCES members(id),
  granted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, position_key)
);
CREATE INDEX member_positions_by_position ON member_positions (position_key);
