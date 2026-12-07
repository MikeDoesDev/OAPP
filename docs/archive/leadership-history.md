# Leadership history and group progress

Leadership Portal includes a paginated activity history for the selected semester. Only appointed Leadership Officers can read it. It records appointments/revocations and, from this release onward, challenge publication and entry removal. Each new history row commits in the same transaction as its change. Earlier publications/removals are not fabricated as new audit events.

My Group includes an expandable results history for ended challenges. Scores use the existing normalized group scoring and include later audited corrections; they are not immutable snapshots. Change the semester selector to view previous semesters. No personal goal text, entry photos, or individual attendance events are included in results.

Officers may enable **Group members can see each other's category progress** in Settings. The default is off. When enabled, members see only active members of their current group in the selected semester, with Service/Brotherhood/Leadership totals including corrections. Individual attendance and excuses remain private. Users without a group receive no totals.

Endpoints (all require active roster membership):
- `GET /api/leadership/{semester}/audit?offset=0` — Leadership Officer only, 50 rows per page.
- `GET /api/leadership/{semester}/results` — ended challenge group standings.
- `GET /api/leadership/{semester}/group-progress` — privacy-gated totals for the caller's group.

Regression coverage lives in LeadershipChallengeTest and leadership-history.spec.ts.
