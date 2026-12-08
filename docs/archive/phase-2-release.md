# Phase 2: roles and resources (November 2026)

Phase 2 of `docs/product-plan.md`, on branch `feature/phase-0-audit`, after Phase 1. Decisions: D1–D1d, D10 and D15 in
`docs/decisions.md`.

## What changed

| Area | Members see | Officers see |
|---|---|---|
| Navigation (D10) | A **People** tab: Progress · Events · Group · People · Me. "More" is now **Resources**, with Documents first. | They keep Progress · Events · Group · Officer · Me; People and Resources are at the top of Me. |
| People | Filters for position and major, search that also covers positions, a count of matches, and **Clear filters** | Same |
| Resource hub (D15) | Pinned **Essential** documents come first, each with a short description, who looks after it and when it was last checked. **Report a problem** on every document. | They can mark a document **Officers only**: the server never sends it to members. They also see open reports on each document and can **Mark fixed**. |
| Scoped roles (D1) | A Class Candidate Advisor sees their assigned members' names, class, points and attendance under **Me → Your responsibilities**. The Head CCA also sees every advisor's group, appoints advisors and assigns members. The GD role records Gladiator Dash and manages its activities. | **Roles → Responsibilities**: give or remove a role, with a preview of exactly what it grants. Admins and the "positions" switch can give any role; a Head CCA can give CCA only. |

**None of the new roles makes anyone an officer.** They don't open the Officer Portal, roster, exports, settings, or
other groups' goals. Each role ends on May 31 (the elections) unless given another date, and a lapsed role gives
nothing. Every grant, removal and assignment is audited.

## Database changes: back up first

| Version | What it adds |
|---|---|
| V32 | Document description, pinned, audience, steward position and last-checked date, plus `document_reports` |
| V33 | `responsibilities` and `cca_assignments` |

Both are additive. Before deploying, back up Supabase (not your local database) with the command in
`docs/phase-1-release.md`. The backup header should say `dbname: postgres`.

## Not in Phase 2

- An "open to questions" flag in People. It needs new profile fields, so it comes with the alumni profiles (Phase 3).
- A "candidate" flag for new members: a Head CCA can assign any active member to an advisor.

## Tests run

| Kind | Result |
|---|---|
| Backend: new `ResponsibilitiesTest` (4) and resource hub test in `CommunicationTest` | Passed |
| Backend full suite | 190 tests in 26 classes: 0 failures, 2 skipped (the real-data checks, by design). An earlier count of 214 wrongly included 24 old photo-suite results. |
| Browser: people-resources-nav, people-search, resource-hub, responsibilities (new), plus positions, profile, community, account-nav, app-shell, routing | Passed |
| Browser full suite (desktop and simulated iPhone, run on the Phases 3–5 code, which includes Phase 2) | 336 passed, 0 failed, 16 skipped (desktop-only or phone-only cases) |
| Real phones, hosted site | Not run |
