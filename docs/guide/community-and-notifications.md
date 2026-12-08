# Community and notifications

Bulletin, polls, documents, Slack links, in-app updates and the private calendar link. All of it needs active roster
membership; alumni can't reach it.

## Where it lives

The **More** tab (`/more`) on phones and in the desktop sidebar: Officer Portal first for officers (with "N decisions
waiting"), then Documents (`/more/docs`), Bulletin (`/more/bulletin`), Polls (`/more/polls`), Reimbursements
(`/more/reimbursements`) and your updates (`/notifications`). Officers with the `posts` switch manage bulletin
posts, polls and documents (decision D15).

## Bulletin

Officers create, edit and pin posts. Members mark posts read, react and reply. A member can remove their own reply;
officers can moderate replies and remove posts. Removals require a reason and are audited. Posts and replies load 20
at a time. Editing a post makes it unread again. Content is shown as plain text, never as HTML.

## Polls

Officers publish a question, 2–10 options, opening and closing times, and when results can be seen. Each member gets
one final vote, enforced by a database key and the server's time window. Published rules can't be edited. Results can
stay hidden until close, from officers too.

Anonymous results leave identities out of the API and the screens; database administrators can still link votes to
member IDs (that is how one vote each is enforced). Named results list voters only when results are visible.

**Amendment votes** use Yes/No and a threshold (default from Settings, 67%). The result says "Reached 67%" or
"Below 67%" plus "Tally complete: the amendment takes effect only once it is ratified". It is a tally tool, not a
decision about quorum or the constitutional process; amendments are parked for now (decision D4).

## Documents (the resource hub)

- Officers manage titled, categorized links; members search by title and category. Only complete `http(s)` links
  without embedded credentials are accepted, and they open in a new tab. Files stay with their provider, whose own
  sharing rules still apply. Nothing is uploaded to the app.
- **Essential** documents are pinned first, each with a short description, who looks after it (a position) and when
  it was last checked. The first category is "Constitution and bylaws" (D15).
- **Officers only** documents are never sent to members by the server.
- **Report a problem** on any document; officers see open reports and can **Mark fixed** (V32).

## Slack links

Decision D17, first step. **Copy for Slack** on events and documents copies text that links to the event's own page,
never to a check-in link. Officers set one channel link per topic (More → Documents → Slack channel links;
`POST /api/officer/slack/links/{topic}`); then **Discuss in #channel** appears. Members never receive the officers'
channel link. **Nothing is ever posted to Slack** by the app (V35).

## In-app updates

- The bell (desktop header) or the OA logo (phone top bar, with the unread count on its corner) opens recent updates
  at `/notifications`.
- Four kinds, each with its own on/off preference in Me → Settings: **request decisions** (point requests, absences
  and reimbursements, including "Reimbursement paid"), **bulletin posts**, **open polls**, and **upcoming mandatory
  events**. A fifth, **Semester recap**, comes once a semester when the recap opens and has no preference (see
  [points-and-requests.md](points-and-requests.md#semester-recap)).
- The feed is built from the source records each time, so a removed post disappears and no background job makes
  duplicates. It holds up to 200 items from the last 90 days, plus mandatory events in the next 7 days. Unread counts
  refer to that window. Read markers belong to their owner.
- **No email, SMS or push is sent.** Web Push is planned (delivery plan tasks T9 and T12).

Endpoints: `GET /api/me/notifications`, `GET`/`POST /api/me/notifications/preferences`,
`POST /api/me/notifications/read`.

## Private calendar link

Me → Settings: a secret calendar URL for the selected semester (V16), plus **Add to Google Calendar**, which
subscribes in one tap.
- Only a SHA-256 digest of the token is stored. The URL is shown once and can be copied, replaced (the old one stops
  working), hidden or revoked. One active link per member. Deactivating the member turns it off.
- Anyone holding the URL can read the schedule, so keep it private. It contains event titles, times, places and
  cancellations, never attendance, check-in tokens or passwords. Calendar apps may keep events they already
  downloaded after the link is revoked.
- Only `GET /api/calendar/feeds/<token>.ics` is public; the management routes (`/api/me/calendar-feed`,
  `.../rotate`, `.../revoke`) need sign-in and CSRF. Responses are `no-store`.
- Google has to reach the app to read the link, which works now that the app is on its public HTTPS address.

## Tests

`CommunicationTest`, `NotificationCalendarTest` and `CalendarFeedSecurityTest` on the server; `community`,
`amendment-tally`, `resource-hub`, `slack` and `notifications` in the browser.
