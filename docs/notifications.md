# Notifications and private calendars

The header bell opens recent in-app updates. Me provides per-type preferences: request decisions, bulletin posts, open polls, and upcoming mandatory events. Preferences and read markers belong to the signed-in member.

The feed derives from current source records, so removed posts disappear and duplicate notifications are not created by a background job. It includes up to 200 items from the last 90 days, plus mandatory events in the next seven days. Unread counts refer to that displayed window. Read markers only accept keys visible to their owner. No email, SMS, or push is sent. Stable source keys and per-type preferences can support a future delivery channel; Web Push would still need subscription storage and delivery implementation.

## Calendar subscription
Me can create a secret calendar URL for the selected semester. Only a SHA-256 token digest is stored. The raw URL is shown once, can be copied, replaced (invalidating the old URL), hidden, or revoked. Each member has one active subscription. Deactivating the member also disables the feed.

Anyone holding the URL can read the event schedule, so keep it private. It contains event titles, times, locations, and cancellation status, never attendance records, check-in tokens, or passwords. Calendar applications may retain previously downloaded events after revocation. The exact GET token route is public; management routes remain authenticated and CSRF-protected. Responses are no-store.

A localhost subscription works only where that computer is reachable. Use an accessible HTTPS deployment before expecting an iPhone calendar app to refresh it away from this computer. Hosting is not part of this release.

Tests cover private ownership, preferences, read state, token rotation/revocation, deactivation, escaping/folding ICS lines, and the actual security filter route boundary.
