ALTER TABLE events ADD COLUMN share_token TEXT UNIQUE;
ALTER TABLE semesters ADD COLUMN starts_on DATE;
ALTER TABLE semesters ADD COLUMN ends_on DATE;
ALTER TABLE semesters ADD COLUMN academic_year TEXT;
