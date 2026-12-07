# Leadership portal — implementation status

## Available locally
- My Group navigation for every active member.
- Leadership Officer permission per semester, separate from the existing officer role. Existing officers appoint a Leadership Officer through Officer Portal > Assign Leadership Officer. Appointees use My Group > Leadership Portal.
- Create groups, assign members, create personal goals with targets/deadlines, update your own progress, comment on group goals and view recent group activity.
- Optional photos on personal goals. See Photo handling below. Authenticated group-only reads; uploader deletion. Photos are stored in PostgreSQL, not public URLs; include them in backup planning.
- Publish dated challenges in five formats: one-time completion, daily habit (one entry per day), count, completed rounds, and distance (two decimals). Presets: nickels and dimes, no phone first 30 minutes, kind acts. Participant groups are frozen at publication; publishing requires at least one assigned member.
- Members log dated entries (between the challenge start and today, Central Time, while the challenge is open) with an optional note. Entries add up; daily habits count distinct days. Each group sees its own entry history.
- Removing an entry keeps the row with who removed it and why. Members may remove their own entries while the challenge is open; the Leadership Officer may remove any entry at any time with a required reason, from a per-challenge review table (challenge entries only, never personal goals or photos).
- Optional photo on each challenge entry (one per entry, at most 20 per member per challenge), attached when logging or afterwards while the challenge is open. Visible only to members of the entry owner's challenge group; Leadership Officer status, the review table and standings never expose photos. Same processing as goal photos (see Photo handling). Uploaders can delete their photo at any time; removing an entry deletes its photo.
- Scoring: each participant's progress toward the target capped at 100%, averaged per group. No attendance points are awarded.
- Officers list, appoint and revoke Leadership Officers per semester (Officer Portal > Leadership Officers). Appoint/revoke is recorded in leadership_audit.
- Semester challenge history and aggregate standings, without publishing individual goals/photos to other groups.

## Photo handling
All photos go through PhotoProcessor: JPEG or PNG up to 20 MB and 60 megapixels (checked from the file header before decoding). Large photos are decoded at reduced resolution, scaled to at most 1600 px on the longest edge, rotated upright using the EXIF orientation, and saved as a fresh JPEG (quality 0.85) with no metadata, so GPS location and camera details are dropped. A typical 12 MP phone photo is stored at about 220 KB. Photos uploaded before this change remain PNG; the photo endpoints send the matching content type for each.

## Important behavior
Leadership management cannot read other groups' personal goals via management permission. Appointments may span multiple semesters, but grants are checked against the selected semester. Current officers retain existing attendance permissions; a complete VP/admin role migration is NOT included. Group changes move current access but do not rewrite published challenge membership. Existing goals remain with their original group.

## Remaining from the full approved plan
- Full officer-position/VP migration and an audit-history UI (audit rows are stored but not yet displayed).
- Alternative scoring modes (e.g. group totals) and detailed weekly summaries.
- Calendar-like weekly filtering and richer group history. (Challenges are now split into active, upcoming and collapsed past.)
- Upload moderation/abuse controls and production capacity testing.
- Badges deliberately deferred.

## Release and verification
V6 converts each V5 running total into one dated entry (format 'count') and drops challenge_entries; everything else is additive. V5 is an additive migration. Live database and running process were not modified. Back up before restarting; pending migrations apply automatically on startup. Existing source changes from prior releases remain in place. Browser fixtures do not establish a complete Google sign-in / real-photo flow; manual pilot remains necessary.
