-- Leadership position (November 17, 2026): the Leadership Officer becomes a position like Brotherhood and Service.
-- It brings Officer Portal access, runs Leadership events and decides Leadership point requests, and holds the new
-- "challenges" switch: groups, publishing challenges and reviewing entries in every semester (what a per-semester
-- Leadership Officer appointment gives, which still works on its own).

-- Show Leadership after Service: move Social and Fundraising down one (via a free range to keep sort unique).
UPDATE positions SET sort = sort + 100 WHERE key IN ('social', 'fundraising');
UPDATE positions SET sort = 8 WHERE key = 'social';
UPDATE positions SET sort = 9 WHERE key = 'fundraising';
INSERT INTO positions (key, title, sort) VALUES ('leadership', 'Leadership', 7);

ALTER TABLE position_permissions DROP CONSTRAINT position_permissions_permission_check;
ALTER TABLE position_permissions ADD CONSTRAINT position_permissions_permission_check CHECK (permission IN (
  'events_all', 'events_brotherhood', 'events_service', 'events_leadership',
  'requests_all', 'requests_brotherhood', 'requests_service', 'requests_leadership',
  'points_correct', 'gd', 'posts', 'challenges', 'roster', 'semesters', 'positions'));

INSERT INTO position_permissions (position_key, permission) VALUES
  ('leadership', 'events_leadership'),
  ('leadership', 'requests_leadership'),
  ('leadership', 'challenges'),
  ('president', 'challenges'),
  ('vice_president', 'challenges');
