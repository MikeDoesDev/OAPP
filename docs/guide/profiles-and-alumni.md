# Profiles, People and alumni

Member profiles, the Me screen, the People directory, the alumni map, and what alumni can use. Services:
`ProfileService`, `ProfileUpdate`, `Alumni`, `AlumniGate`, `Onboarding`. Screens: `frontend/src/features/me/`.

## Me

On phones, **your photo** in the top bar opens Me (`/me`); on desktop it's in the sidebar. Alumni have Me as a tab.
Four parts:
- **Profile**: your profile and **Edit profile** (`/me?edit=1`; `&field=<key>` focuses one field).
- **Work**: work details and how to reach you (folded for current members, open for alumni).
- **Settings**: **Privacy** (contact sharing, below), notification preferences, the private calendar link, install,
  and appearance (Light, Dark, System).
- **My records** links also hold the **Accountability buddy** row (`/me?buddy=1` opens it), or "Coming soon:
  accountability buddies" while officers have it off ([points-and-requests.md](points-and-requests.md#accountability-buddies-t27-decision-d19)).
- **Account**: sign out. **Your responsibilities** appears for CCAs, the Head CCA and the GD role
  ([group-and-leadership.md](group-and-leadership.md#responsibilities-cca-head-cca-and-gd)).

## What a profile has

- **Name**: the roster name, or a **preferred name** (up to 160 characters) shown everywhere members see each other.
  The officer roster keeps the roster name.
- **Photo** (optional): cropped on the phone, stored square at 512 px with metadata removed; initials when there is
  none.
- **Status** (optional): Active, Away or custom text (up to 120 characters). **Bio** up to 150 words.
- **CC class** (a two-digit year, "CC 26"), **major**, **graduation** month and year, **birthday** (month and day, no
  year).
- **Phone** and **contact emails** (an optional personal and school/work email): only the owner sees them unless they
  share them (below).
- **Contact** (others' profiles): only what the owner shares, with tap to open (mail, phone, Venmo) and **Copy**.
- **Socials**: Instagram, LinkedIn, Snapchat, X, TikTok. Usernames only (a leading @ is fine); links are built from a
  fixed address per platform, and other URLs are refused.
- **Positions** show as chips on profiles and in the directory.

Endpoints: `GET`/`POST /api/me/profile`, `POST /api/me/profile/sharing`, `POST /api/me/profile/photo`,
`POST /api/me/profile/photo/delete`, `GET /api/members`, `GET /api/members/{id}`, `GET /api/members/{id}/photo`.
Tables from V11, V25 and V44.

## Contact sharing (T25, decision D18)

Me → Settings → **Privacy** → **Share my contact info with members**: one switch for everything, and a box per item
under it. All are off until the member turns them on (V44: `email_visible`, `payout_visible`; `phone_visible` from
V11).
- **Email**: the member's contact emails if they set any, otherwise the Google sign-in email.
- **Phone**: the phone on their profile.
- **Venmo or Zelle**: their saved payout method (`member_payout`), read live. If they remove it, it simply stops
  showing; the choice is kept. Nothing from a reimbursement request is ever shared.
- **Who sees it**: signed-in members and alumni, in the **Contact** section of the profile. Officers see the same as
  members (their roster tools are unchanged). Never in the directory list, never signed out.
- The switch and the boxes stay in step: the switch is on when all three are, and partly on ("mixed" to screen
  readers, and spelled out under it) when some are. A member saves one payout method, so Venmo and Zelle are one box,
  named after the saved method.
- Each change saves at once (`POST /api/me/profile/sharing` with only the items that change) and is put back, with
  a message, if the server refuses it. Saving the profile never changes these choices.
- Screens: `ContactSharing.tsx` (the choices), `ContactSection.tsx` (the profile section), `contact.ts` (rows and
  wording). Tests: `ContactSharingTest`, `e2e/contact-sharing.spec.ts`.

## Getting started

New members see a **Getting started** list on Progress (and a link on Me) with three steps (`Onboarding`, V27):
- **Profile**: done when CC class, major, and graduation month and year are set.
- **Points**: done once the member presses **I've reviewed my points** for the semester.
- **Group**: done when assigned; "waiting" while a placement request is pending.

A member can hide the list ("hide for now"); Me still links to it.

## People (the directory)

- Every signed-in active member and alumnus can browse People (`/members`) and open profiles. Inactive members who
  aren't alumni are hidden. Nothing is public (decision D6).
- Search covers names, positions, employer and city. Filters: position, major, current members or alumni, industry,
  and "open to mentoring", with a count of matches and **Clear filters**. Filters (not the search text) are remembered
  on that device.
- **Who sees what**: email, phone and Venmo or Zelle only when the owner shares them (D18), on the profile, never in
  the directory list.

## Alumni

Decisions D6 to D7 in [decisions.md](../decisions.md).

- **Becoming alumni**: Officer Portal → Roster → **Graduates** lists everyone whose graduation month has passed;
  officers confirm them in one step at the May rollover. Officers who hold positions are refused until they hand them
  over. A personal invitation can **invite as an alumnus**. An alumnus can be returned to the active roster through
  `POST /api/officer/alumni/{id}/return` (no screen offers it yet).
- **What alumni can use**: People and Me only. Every other screen says it's for current members, and the server
  refuses every other request (`AlumniGate`, `403 ALUMNI_LIMIT`). **Alumni never receive points data of any kind**:
  no points, attendance, pace, progress, requests or rankings, for themselves or anyone else (D6d).
- **Work profile** (Me → Work and how to reach you): employer, job title, industry, a US work city (from a fixed list
  of 75 metro areas), a contact email, and the mentoring and career-question flags. Contact details default to
  visible to members and alumni unless hidden (D6c). Saving confirms the details are current.
- **Alumni map** (People → Alumni map): the United States only, one dot per city with how many alumni work there;
  choosing a dot lists them. People elsewhere are "Outside the US" (D7). A plain city list is always available. The
  map uses `us-atlas`, `topojson-client` and `d3-geo`, loaded only when the map opens. No outside service is
  contacted and nothing is geocoded.
- The existing alumni spreadsheet isn't imported in bulk; each alumnus is invited and nothing shows until they confirm
  their own profile (D6e).

Tables from V34 (`members.alumni_since`, `membership_history`, `invitations.as_alumnus`, `metros`, `member_work`).

## Tests

`ProfileIdentityTest`, `AlumniTest`, `OnboardingTest` and `MemberExperienceJourneyTest` on the server; `profile`,
`people-search`, `alumni`, `onboarding` and `member-experience-a11y` in the browser.
