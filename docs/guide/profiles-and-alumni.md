# Profiles and member directory

Modeled on the Centuries app's profile, without houses.

## What a profile has
- Who they are: name (from the officer roster, not editable here), major, optional profile photo (square, 512 px, metadata removed; initials when there is none), role chip (Member/Officer, plus Leadership Officer on your own profile when appointed).
- CC class: a two-digit year shown as "CC 26".
- Graduation: month and year, e.g. "May 2028".
- Birthday: month and day only (no year).
- Phone: stored as digits; shown to other members only if "Show my phone in the member directory" is on.
- Socials: Instagram, LinkedIn, Snapchat, X, TikTok. Members enter usernames (a leading @ is fine) and can add them any time. Links are built from a fixed address per platform; arbitrary URLs are rejected.

## Who sees what
- Every signed-in active member can browse the directory and open profiles.
- Phone: owner always; others only when opted in. Email: owner only (never in the directory).
- Inactive members are hidden from the directory.

## Where it lives
- Me tab: your profile, Edit profile (with photo upload/remove), and a Member directory button (phones reach the directory this way; the bottom tab bar is full).
- Desktop sidebar: Members.

## Technical
V11 adds member_profiles, member_socials and member_photos. Endpoints: GET/POST /api/me/profile, POST /api/me/profile/photo, POST /api/me/profile/photo/delete, GET /api/members, GET /api/members/{id}, GET /api/members/{id}/photo.
