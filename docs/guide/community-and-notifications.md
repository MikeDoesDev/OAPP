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
channel link. The app posts in **one** Slack channel only if officers turn on announcements
([below](#announcements-in-a-slack-channel)); otherwise the only thing it sends is a member's own direct messages,
once they connect Slack ([below](#slack-direct-messages)).

## In-app updates

- The bell (desktop header) or the OA logo (phone top bar, with the unread count on its corner) opens recent updates
  at `/notifications`.
- Updates show as cards, like a phone's notification center (T44): a colored icon for the kind, the title in bold,
  the kind underneath, a short time ("2 min", "1 h", "Yesterday", then the date; "Tomorrow" or "In 2 h" for an
  upcoming event) and a dot while unread. Tapping anywhere on a card opens its screen. Cards sit under **Coming up**
  (mandatory events on a later day), **Today**, **Yesterday** and **Earlier**, by Central Time. **Mark all as read**
  is at the top; one card is marked read with its check button, or on a phone by swiping it left.
- Five kinds, each with its own on/off preference in Me → Settings: **request decisions** (point requests, absences
  and reimbursements, including "Reimbursement paid"), **bulletin posts**, **open polls**, **upcoming mandatory
  events** (shown until the event starts), and the **semester recap**, once a semester when the recap opens (see
  [points-and-requests.md](points-and-requests.md#semester-recap); it can be turned off since T12, D23). A sixth,
  **Accountability buddy**, appears only while buddies are switched on: an invitation waiting for you, or your
  buddy's check-in. It has no preference; ending the pair stops it
  ([points-and-requests.md](points-and-requests.md#accountability-buddies-t27-decision-d19)).
- The same preferences decide what reaches the member's phone and Slack (below).
- The feed is built from the source records each time, so a removed post disappears and no background job makes
  duplicates. It holds up to 200 items from the last 90 days, plus mandatory events in the next 7 days. Unread counts
  refer to that window. Read markers belong to their owner.
- **No email or SMS is sent.** Phone notifications (below) can be turned on per device, and Slack direct messages
  per member.

Endpoints: `GET /api/me/notifications`, `GET`/`POST /api/me/notifications/preferences`,
`POST /api/me/notifications/read`.

## Phone notifications (Web Push)

Delivery plan T9 (part 1): a member turns notifications on for a device and sends themselves a test. T12 (part 2)
sends the real updates, following the member's own preferences above.
- **Where:** Me → Settings → Notifications → **Phone notifications**. One plain line says the state of this device:
  on, off, blocked in the browser, not available in this browser, or (on iPhone) add the app to the Home Screen
  first (iOS 16.4+ only delivers push to Home Screen apps). Buttons: **Turn on**, **Send a test**, **Turn off on this
  device**. Alumni can use it too; nothing sent carries points.
- **Off until configured.** The server needs `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (both base64url) and
  `VAPID_SUBJECT` (`mailto:` or the site's `https://` address). If any is missing or the two keys don't match, push
  is off, `GET /api/push/config` answers `{"enabled": false}`, the block is hidden and the app runs normally.
  Make a key pair with `cd backend && mvn -q compile && java -cp target/classes org.orgpoints.notifications.VapidKeys`.
  A new pair means every device must turn notifications on again.
- **What's stored (V43 `push_subscriptions`):** the push service's endpoint for the device, the two keys the server
  encrypts with, a label such as "Chrome on Android", when it was saved, the last success and a failure count. At most
  5 devices per member (the oldest is removed). A device the push service reports as gone (404/410) is deleted, and so
  is one that fails 5 times in a row. A browser shared by two members belongs to whoever turned it on last.
- **Safety:** the server only POSTs to known push services over HTTPS (Google, Mozilla, Apple, Microsoft); any other
  endpoint is refused with 422. Messages hold only a title, a short line, a path on this site and a tag (no points,
  no other members' names), are encrypted (RFC 8291) and signed (VAPID, RFC 8292) with the JDK alone, and are sent
  from a small background pool with a 10-second timeout. Tapping a notification only ever opens a path on this site.
- A message's `tag` is also sent as the `Topic` header (a newer message with the same topic replaces one still
  waiting at the push service), so a tag must be 32 characters or fewer from the base64url alphabet (`A–Z a–z 0–9 - _`).
- **What arrives (T12):** request decisions, new bulletin posts, new polls and the semester recap, each once, and
  **one reminder before each mandatory event**. Each goes to every device the member turned on, says something
  specific ("Absence excused: Your absence for Chapter meeting on Wednesday, Nov 11 was excused.", "Mandatory: Chapter
  meeting, Today at 7:00 pm in Rudder 601") and opens the right screen when tapped. Buddy items stay in the app.
- **Officer settings** (Officer Portal → Settings → Phone notifications):
  - **Send phone notifications** (`push.enabled`, off by default): the master switch. Only items from after it was
    switched on are sent, so turning it on (or off and on again) never sends a flood of old ones.
  - **Quiet hours, 10 pm to 7 am** (`push.quiet_hours`, on by default): Central time. Items wait until 7 am, except a
    reminder for an event that starts before 7 am, which goes at its time.
  - **Remind members of mandatory events** (`push.reminder_hours`, 2 by default, 1 to 48): hours before the event
    starts. Only to active members who haven't checked in or been excused; never for a cancelled event.
- **Who gets them:** only active members, and only items their notification center shows: the same query
  (`NotificationService.SOURCE`), the same preferences and privacy rules. Alumni get nothing but the test (D6d). A
  member's first device sets their start: items from before they turned notifications on aren't sent.
- **How (`PushNotifications`):** a job every 2 minutes picks what is due for every member with a device in one
  query, writes each (member, item key) to `push_deliveries` (V49; per channel since V50) in that same statement and then sends, so a
  notification goes out at most once even across restarts or two servers. After the free server sleeps, the next
  run sends what is due and skips reminders for events that already started. Request decisions, posts, polls and
  the recap go out only within a day of happening (`Deliveries.FRESH`, T17 review), so turning a type back on or a
  long sleep never sends a backlog. Messages live a day at the push service
  (a reminder until its event starts). The tag is a short hash of the item key.
- Endpoints: `GET /api/push/config`; `POST` and `DELETE /api/me/push-subscriptions`; `POST
  /api/me/push-subscriptions/test` (3 an hour per member). Writes need sign-in and CSRF. Code: `WebPushSender`,
  `PushSubscriptions`, `PushController`, `PushNotifications`, `PushCopy`, `public/sw.js` (`push`, `notificationclick`),
  `frontend/src/features/notifications/PhoneNotifications.tsx`.

## Slack direct messages

Delivery plan T17, decision D24. The same notifications as phones, as direct messages from the **One Army Points**
Slack app in the One Army workspace.
- **Where:** Me → Settings → Notifications → **Slack messages**, under Phone notifications. **Connect Slack** looks
  the member up by their app email (`users.lookupByEmail`), only when they tap it, and shows "Connected as
  alex@…" or, plainly, "No Slack account with alex@… in the One Army workspace." Once connected, **Also send to
  Slack** has a box per type (all on to start) to keep single types out of Slack while they still reach the app and
  phone. **Disconnect Slack** forgets the Slack user ID. Only active members can connect; alumni don't see it (D6d).
- **Hidden unless set up and switched on.** The server needs `SLACK_BOT_TOKEN` (the app's bot token, scopes
  `chat:write`, `users:read`, `users:read.email`); without it the block is hidden, `GET /api/me/slack` answers
  `{"available": false}` and the job does nothing. Officers then turn on **Send Slack direct messages**
  (`slack.enabled`, Officer Portal → Settings → Slack direct messages, off by default). While it is off the block is hidden,
  except for a member still connected, who sees "Officers have paused Slack messages for now." and can disconnect.
- **What arrives:** exactly what the member's phone would get: request decisions, new posts and polls, the recap and
  one reminder before each mandatory event, with the same wording, plus a link to the screen it opens. Same rules:
  active members only, the member's own preferences, buddy items stay in the app, quiet hours and the reminder time
  from the phone settings above, and nothing from before the switch went on or before the member connected.
- **What's stored (V50):** `slack_accounts` holds the member's Slack user ID and when they connected (nothing else from
  Slack); `notification_preferences.slack` holds the per-type choice; `push_deliveries.channel` makes each item go
  once per channel (`push` or `slack`).
- **How (`SlackNotifications`):** a job every 2 minutes uses the phone's own query (`Deliveries`), records each
  (member, item, `slack`) and hands the messages to one sending thread, so Slack never holds up a request or another
  job. `chat.postMessage` with the member's Slack user ID as the channel opens the app's DM with them. On 429 it waits
  the `Retry-After` time (at most a minute) and tries up to 3 times. If Slack says the account is gone
  (`user_not_found`, `channel_not_found`, `user_disabled` and similar) the member is disconnected; errors about the
  token itself (`invalid_auth`, `account_inactive`, `token_revoked`) are logged by code and nobody is disconnected.
  A type turned off for Slack only is marked handled without sending, so turning it back on never sends old items.
  JDK `HttpClient` only, no Slack SDK. The token is only ever in the Authorization header, never logged.
- Endpoints: `GET`, `POST` (connect) and `DELETE` (disconnect) `/api/me/slack`; `POST /api/me/slack/preferences`.
  Only ever the signed-in member's own; writes need CSRF. Code: `SlackApi`, `SlackAccounts`, `SlackController`,
  `SlackNotifications`, `frontend/src/features/notifications/SlackMessages.tsx`.

## Announcements in a Slack channel

Wave 7 T39 and Wave 8 T47, decision D26. Organization-wide news posted by the **One Army Points** app in one Slack
channel.
- **What is posted:** new bulletin posts (title, the first 300 characters, a link) and new polls ("New poll:
  <question>" and when it closes, a link to vote), as text. The three event messages are Slack blocks, with a short
  preview for notifications. Times are Central, as "6:00–7:30 pm":
  - **New event** (once, when an event is created; never calendar-only, cancelled or already started events): header
    "📅 New event added", the name ("· Mandatory" if mandatory), "Wednesday, Nov 18 · 6:00–7:30 pm" (or "· All
    day"), the place if set, and an **Open in app** button. Preview: "New event: Chapter meeting, Wednesday at 6:00 pm".
  - **Morning update** (every day at 8 am, in place of Wave 7's Monday digest): header "☀️ Today, Wednesday Nov 18",
    then each of today's events by start time (name, "· Mandatory", time or "All day", place), calendar-only events
    included as in the digest and cancelled ones left out, at most 8 and then "…and N more". On Mondays a "📆 Rest of
    the week" part follows with Tuesday to Sunday ("• *Food bank* · Wed 9:00 am", also at most 8). A plain link to
    Events ends it. Preview: "Today: 3 events", or "This week: 4 events" on a Monday with nothing today. A day with
    nothing to list posts nothing.
  - **Alert before an event** ("Remind members of mandatory events (hours before)", 2 hours by default): header
    "⏰ Starting in 2 hours" ("1 hour" when set to one), the name, "6:00 pm · Rudder 601" and an **Open event**
    button. Preview: "Chapter meeting starts at 6:00 pm". For every event by default, or only mandatory events, or
    none (**Event reminders in the channel**).

  **Never** group posts, request decisions, points or anything about one member: alumni and people outside the
  organization may be in the workspace (D6d, D14). Every message links to the app (`app.public-url`).
- **Officer setup** (Officer Portal → Settings → Slack channel posts; Admins only, like every setting, and every change is
  in the activity log):
  1. In Slack, open the channel (for example #oapp), click its name, and copy the **Channel ID** at the bottom of
     **About** (it looks like `C0123ABCD`; private channels start with `G` or `C`).
  2. In that channel, type `/invite @One Army Points`. The app only posts in channels it was invited to (it has no
     `chat:write.public` scope).
  3. Paste the ID into **Slack channel ID** and press Save. It must look like `C0123ABCD`.
  4. Choose **Event reminders in the channel**: None, Mandatory events or Every event (the default since T47; a server
     that saved "Mandatory events" before keeps it until an officer changes it).
  5. Turn on **Post announcements in a Slack channel** (off by default). Only items from after this moment are posted.
- **Hidden unless set up.** The three settings appear only while the server has `SLACK_BOT_TOKEN`, and nothing is
  posted until the switch is on and a channel is set. They are independent of **Send Slack direct messages** (`slack.enabled`), which can stay off.
- **Rules:** each item is posted once (the next run, within 2 minutes). Posts, polls and new events wait for quiet
  hours (10 pm to 7 am, "Quiet hours" under Phone notifications) and are never posted more than a day late. A new
  event is announced once, when it is created; editing it later posts nothing new. Alerts go at their time, and never
  for calendar-only, all-day, cancelled or already started events, nor for an event created less than the reminder
  time before it starts (its new-event post covers it). An alert posted more than 15 minutes late (after the server
  slept or Slack's back-off) says "⏰ Starting soon" instead of the hours. A moved event gets a fresh alert. If the
  server was asleep at 8 am, the morning update goes out later that day without the events that have already ended,
  never twice in a day and never on another day.
- **When Slack refuses:** the item is tried again later and the error shows under **Slack channel ID** ("Last try …
  failed: The app isn't in that channel: invite it with /invite @One Army Points" for `not_in_channel` or
  `channel_not_found`; otherwise Slack's error code). The app waits 15 minutes before trying again, or tries at once
  when the channel ID changes. A post that works clears the error. On 429 it waits the `Retry-After` time (at most a
  minute), up to 3 tries.
- **What's stored (V52, V53):** `events.created_at` (V53; events from before it have none and are never announced),
  `slack_channel_posts` (each posted key: `post:<id>`, `poll:<id>`, `new-event:<id>`, `channel-event:<id>:<start>`,
  `morning:<date>`, and when; Wave 7's weekly `digest:<ISO week>` keys stay) and `slack_channel_errors` (the last
  error per channel). No member data.
- Code: `SlackChannel` (the job, and the settings' status line through `Settings.Owner`), `SlackEventMessages` (the
  three event messages' blocks and previews), `SlackApi`; the screen is
  the generic Settings tab (a `TEXT` setting with a Save button).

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

`CommunicationTest`, `NotificationCalendarTest`, `CalendarFeedSecurityTest`, `WebPushSenderTest` (the RFC 8291
Appendix A example), `PushSubscriptionsTest`, `PushNotificationsTest`, `PushSecurityTest`, `SlackNotificationsTest`, `SlackChannelTest` (against a fake Slack on
localhost) and `SlackEventMessagesTest`, `SlackSecurityTest` and `SlackChannelSettingsPermissionTest` on the server; `push.test.ts` and `sw.test.ts`
as unit tests; `community`, `amendment-tally`, `resource-hub`, `slack`, `notifications`, `phone-notifications` and
`slack-messages` and `slack-channel` in the browser.
