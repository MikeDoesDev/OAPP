# Leadership portal — implementation status

## Available locally
- My Group navigation for every active member.
- Leadership Officer permission per semester, separate from the existing officer role. Existing officers appoint a Leadership Officer through Officer Portal > Assign Leadership Officer. Appointees use My Group > Leadership Portal.
- Create groups, assign members, create personal goals with targets/deadlines, update your own progress, comment on group goals and view recent group activity.
- Optional photos on personal goals. JPEG/PNG input only, 5 MB input and 12 megapixel limits, decoded/re-encoded PNG storage to omit source metadata. Authenticated group-only reads; uploader deletion. Photos are currently stored in PostgreSQL, not public URLs. Include these bytes in backup planning. Upload capacity/concurrency abuse limits need production review.
- Publish dated challenges with rules, target and unit. Numeric totals support counts, rounds, completions or whole distance units. Scoring is average target completion capped at 100% per participant. Participant groups are frozen at publication. Updating an entry replaces its total; does not add to it. Submission is restricted to challenge dates in Central Time. No attendance points are awarded.
- Semester challenge history and aggregate standings, without publishing individual goals/photos to other groups.

## Important behavior
Leadership management cannot read other groups' personal goals via management permission. Appointments may span multiple semesters, but grants are checked against the selected semester. Current officers retain existing attendance permissions; a complete VP/admin role migration is NOT included. Group changes move current access but do not rewrite published challenge membership. Existing goals remain with their original group.

## Remaining from the full approved plan
- Full officer-position/VP migration, appointment revocation and administrative audit UI.
- Per-day habit logs, decimal distance, dedicated round logging, alternative scoring modes, challenge correction/review history and detailed weekly summaries.
- Photos attached to challenge entries; this version supports personal goal photos only.
- Calendar-like weekly filtering, completed-week archive controls and richer group history.
- Upload moderation/abuse controls and production capacity testing.
- Badges deliberately deferred.

## Release and verification
V5 is an additive migration. Live database and running process were not modified. Back up before restarting; pending migrations apply automatically on startup. Existing source changes from prior releases remain in place. Browser fixtures do not establish a complete Google sign-in / real-photo flow; manual pilot remains necessary.
