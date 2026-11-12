-- Member profiles and directory. Name and email stay on members (officer-managed roster).
CREATE TABLE member_profiles (
  member_id      UUID PRIMARY KEY REFERENCES members(id),
  major          TEXT CHECK (major IS NULL OR length(major) <= 80),
  cc_year        SMALLINT CHECK (cc_year IS NULL OR cc_year BETWEEN 0 AND 99),
  grad_month     SMALLINT CHECK (grad_month IS NULL OR grad_month BETWEEN 1 AND 12),
  grad_year      SMALLINT CHECK (grad_year IS NULL OR grad_year BETWEEN 2000 AND 2100),
  phone          TEXT CHECK (phone IS NULL OR phone ~ '^[0-9]{10,15}$'),
  phone_visible  BOOLEAN NOT NULL DEFAULT FALSE,
  birthday_month SMALLINT CHECK (birthday_month IS NULL OR birthday_month BETWEEN 1 AND 12),
  birthday_day   SMALLINT CHECK (birthday_day IS NULL OR birthday_day BETWEEN 1 AND 31),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((grad_month IS NULL) = (grad_year IS NULL)),
  CHECK ((birthday_month IS NULL) = (birthday_day IS NULL))
);

-- Socials are stored as handles only; links are built from a fixed URL per platform, so no arbitrary URLs.
CREATE TABLE member_socials (
  member_id UUID NOT NULL REFERENCES members(id),
  platform  TEXT NOT NULL CHECK (platform IN ('instagram', 'linkedin', 'snapchat', 'x', 'tiktok')),
  handle    TEXT NOT NULL CHECK (handle ~ '^[A-Za-z0-9._-]{1,60}$'),
  PRIMARY KEY (member_id, platform)
);

-- Optional profile photo (square, metadata stripped), visible to signed-in members.
CREATE TABLE member_photos (
  member_id  UUID PRIMARY KEY REFERENCES members(id),
  image      BYTEA NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
