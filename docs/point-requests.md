# Point requests

QR check-in stays the normal way to earn credit. Point requests cover what it can't capture, always with officer review.

## Members (Progress page > "Missing points?")
- **I didn't check in**: choose an event from the last 14 days that you have no credit for. Not allowed before the event starts, for cancelled events, if you already have credit, or if an officer removed your credit (talk to an officer instead).
- **Other activity** (e.g. off-site service): category, 1-10 points, the date (today or earlier, within the semester when dates are set) and what you did.
- Optional: name an officer who can confirm, and attach one proof photo (same processing as other photos: resized, upright, metadata removed). Proof photos are visible to the requester and officers only.
- One pending request per event; at most 10 pending per member. Pending requests can be withdrawn.

## Officers (Officer Portal > Requests, with pending count)
- See the member, what the request is for, the description, the named officer and the proof photo.
- **Approve**: a missed check-in adds normal attendance with the event's points; other activity adds a point adjustment, and the officer can lower the points before approving.
- **Deny**: a short reason is required and shown to the member.
- Approval runs through the same code as manual corrections (OfficerService.addAttendance / adjust) with the request id as the idempotency key, so credit is audited (point_audit) and can never be applied twice. Requests are decided once.

## Technical
V10 adds point_requests and point_request_photos (photo bytes kept apart so lists never load images). Endpoints: POST/GET /api/me/point-requests, POST /api/me/point-requests/{id}/photo, POST /api/me/point-requests/{id}/withdraw, GET /api/me/point-requests/officers, GET /api/point-requests/{id}/photo, GET /api/officer/point-requests, POST /api/officer/point-requests/{id}/decide.
