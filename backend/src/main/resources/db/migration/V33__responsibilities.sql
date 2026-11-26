-- V33: scoped responsibilities (docs/product-plan.md B8, decisions D1-D1d).
-- Additive. Back up first (scripts\backup.ps1, then scripts\restore-check.ps1).
--
-- These are NOT positions and never change members.role, so holding one gives no Officer Portal access:
--   head_cca      Head Class Candidate Advisor: everything a CCA can see, for every advisor; appoints CCAs and
--                 assigns members to them.
--   cca           Class Candidate Advisor: their assigned members' names, class, points and attendance.
--   gd_marketing, gd_logistics
--                 One Gladiator Dash role with two titles (D1b): record GD calls, the Blitz and activities.
-- Each ends at the May election handover (D1c); ends_on is the last day it works.
CREATE TABLE responsibilities (
  id         UUID PRIMARY KEY,
  member_id  UUID NOT NULL REFERENCES members(id),
  role       TEXT NOT NULL CHECK (role IN ('head_cca', 'cca', 'gd_marketing', 'gd_logistics')),
  ends_on    DATE NOT NULL,
  granted_by UUID NOT NULL REFERENCES members(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES members(id)
);
CREATE UNIQUE INDEX responsibilities_one_open ON responsibilities(member_id, role) WHERE revoked_at IS NULL;

-- Which advisor looks after which member. One advisor per member; the Head CCA changes it.
CREATE TABLE cca_assignments (
  member_id   UUID PRIMARY KEY REFERENCES members(id),
  cca_id      UUID NOT NULL REFERENCES members(id),
  assigned_by UUID NOT NULL REFERENCES members(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (member_id <> cca_id)
);
CREATE INDEX cca_assignments_cca_idx ON cca_assignments(cca_id);
