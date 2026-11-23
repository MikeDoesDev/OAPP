ALTER TABLE member_profiles
  ADD COLUMN preferred_name VARCHAR(160),
  ADD COLUMN bio TEXT,
  ADD COLUMN status_kind TEXT CHECK (status_kind IN ('ACTIVE', 'AWAY', 'CUSTOM')),
  ADD COLUMN status_text VARCHAR(120),
  ADD COLUMN personal_email VARCHAR(254),
  ADD COLUMN school_work_email VARCHAR(254),
  ADD CHECK ((status_kind IS NOT DISTINCT FROM 'CUSTOM') = (status_text IS NOT NULL));

-- Existing photos also receive a revision, without re-encoding their contents.
ALTER TABLE member_photos ADD COLUMN revision UUID NOT NULL DEFAULT gen_random_uuid();

CREATE VIEW member_public_identity AS
SELECT m.id, COALESCE(NULLIF(trim(p.preferred_name), ''), m.display_name) AS display_name,
       m.role, m.active, ph.member_id IS NOT NULL AS has_photo, ph.revision AS photo_revision
FROM members m
LEFT JOIN member_profiles p ON p.member_id = m.id
LEFT JOIN member_photos ph ON ph.member_id = m.id;
