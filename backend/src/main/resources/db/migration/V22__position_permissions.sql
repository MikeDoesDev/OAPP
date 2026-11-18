-- What each position can do (docs/next-plan.md item 4, step two). A row means the switch is on. Admin holds every
-- permission and has no rows. Officers with no position keep every officer tool, and nothing here is enforced until
-- an Admin exists (see Positions). Viewing the Officer Portal stays open to every officer; these switches cover actions.
CREATE TABLE position_permissions (
  position_key TEXT NOT NULL REFERENCES positions(key) CHECK (position_key <> 'admin'),
  permission   TEXT NOT NULL CHECK (permission IN (
    'events_all', 'events_brotherhood', 'events_service',
    'requests_all', 'requests_brotherhood', 'requests_service',
    'points_correct', 'gd', 'posts', 'roster', 'semesters', 'positions')),
  PRIMARY KEY (position_key, permission)
);

-- Starting point Andrew approved on November 17, 2026.
INSERT INTO position_permissions (position_key, permission)
SELECT 'president', p FROM unnest(ARRAY['events_all', 'requests_all', 'points_correct', 'gd', 'posts', 'roster', 'semesters', 'positions']) AS p
UNION ALL
SELECT 'vice_president', p FROM unnest(ARRAY['events_all', 'requests_all', 'points_correct', 'gd', 'posts', 'roster', 'semesters']) AS p
UNION ALL
SELECT 'brotherhood', p FROM unnest(ARRAY['events_brotherhood', 'requests_brotherhood']) AS p
UNION ALL
SELECT 'service', p FROM unnest(ARRAY['events_service', 'requests_service']) AS p
UNION ALL
SELECT 'social', p FROM unnest(ARRAY['events_all', 'posts']) AS p
UNION ALL
SELECT 'fundraising', 'gd';
-- Treasurer has no switches: they see member points and exports but change nothing.
