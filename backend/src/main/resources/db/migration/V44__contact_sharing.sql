-- V44: Contact sharing (docs/plan-wave-5.md T25, docs/decisions.md D18).
-- Each member chooses what other members and alumni see on their profile: email, phone (phone_visible, V11) and
-- the saved Venmo or Zelle (member_payout, V40). Off unless the member turns it on.
-- Additive only. Back up first.

ALTER TABLE member_profiles
  ADD COLUMN email_visible  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN payout_visible BOOLEAN NOT NULL DEFAULT false;
