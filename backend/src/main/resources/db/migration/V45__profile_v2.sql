-- V45: Profiles, version 2 (docs/plan-wave-5.md T26).
-- A member may pick a color for the band at the top of their profile and add their pronouns. Both are optional and
-- shown to signed-in members and alumni, like the rest of the profile. Only the preset's key is stored (the list is
-- ProfileAccents.java and frontend/src/features/me/accents.ts), so the colors can change without a migration.
-- Additive only. Back up first.

ALTER TABLE member_profiles
  ADD COLUMN accent   TEXT CHECK (accent IS NULL OR length(accent) BETWEEN 1 AND 20),
  ADD COLUMN pronouns TEXT CHECK (pronouns IS NULL OR char_length(pronouns) BETWEEN 1 AND 40);
