# One Army Points docs: start here

How the app works **today**. If a page here disagrees with the code, the code wins: fix the page. History (release
notes, hand-offs, old plans) is in [archive/](archive/README.md).

## For everyone who uses the app

- [guide/member-guide.md](guide/member-guide.md): **the member guide**: every feature, what it does and how to use it,
  for members, officers and alumni, and what the app posts in Slack.

## Plan and decisions

- [launch-plan.md](launch-plan.md): the dated checklist to launch to members in January 2027.
- [../CONTRIBUTING.md](../CONTRIBUTING.md): for new contributors: running the app, branches, pull requests, the
  Definition of Done and the privacy rules.
- [delivery-plan.md](delivery-plan.md): the December 2026 delivery plan: how we work, the deploy checklist, the
  PR template, and every task.
- [plan-wave-5.md](plan-wave-5.md): Wave 5, "feels like a real app": Mike's list, the lead's view on each idea,
  the order of work and the task specs (T19–T27).
- [plan-wave-6.md](plan-wave-6.md): Wave 6 inputs, "group and goals": Mike's ideas, answers and the lead's
  suggestions, to become a plan with the Wave 6 lead.
- [lead-playbook.md](lead-playbook.md): how the lead engineer works, how to hand off to a new lead each wave,
  and the current handoff.
- [decisions.md](decisions.md): the decision log. Every organizational decision, who made it and when.
- [officer-decisions.md](officer-decisions.md): the officer decision sheet: every rule still waiting on officers,
  what the app does today, and a recommendation.

## How it works

- [guide/architecture.md](guide/architecture.md): the stack, how a request flows, sessions, migrations, scheduled
  jobs, settings, who can do what, and environment variables.

## Areas

- [guide/events-and-check-in.md](guide/events-and-check-in.md): event types, the Events tab, QR check-in, editing
  events, excused absences, the Google Calendar sync.
- [guide/points-and-requests.md](guide/points-and-requests.md): how points add up, Progress, pace, point requests,
  Gladiator Dash, restricted events, late check-ins, closed semesters, and every setting.
- [guide/group-and-leadership.md](guide/group-and-leadership.md): the Group tab, joining a group, the Leadership
  Portal and challenges, CCA and GD responsibilities, photos.
- [guide/community-and-notifications.md](guide/community-and-notifications.md): bulletin, polls, documents, Slack
  links, in-app updates, the private calendar link.
- [guide/profiles-and-alumni.md](guide/profiles-and-alumni.md): Me, profiles, Getting started, People, alumni and
  the alumni map.
- [guide/finance.md](guide/finance.md): reimbursements for members and the Treasurer.
- [guide/privacy-notice.md](guide/privacy-notice.md): the public privacy notice at `/privacy`: where its text lives,
  keeping it true when the code changes, and the Google sign-in link.
- [guide/officer-portal-and-positions.md](guide/officer-portal-and-positions.md): the Officer Portal, corrections,
  positions and switches, Admin, the audit history, and running the app year to year.

## Operations

- [guide/deploy-render.md](guide/deploy-render.md): **how production runs today** (Render free plus Supabase free;
  `main` deploys automatically after CI passes).
- [guide/deploy-heroku.md](guide/deploy-heroku.md): Heroku on the GitHub Student credit. **Prepared, not in use.**
- [guide/backup-restore.md](guide/backup-restore.md): backing up and restoring the database.
- [guide/roster.md](guide/roster.md): adding members and officers, invitations, the first officer.

## Development

- [guide/frontend-guide.md](guide/frontend-guide.md): where the screen code lives, addresses, loading data, adding
  things, running locally.
- [guide/design-system.md](guide/design-system.md): Navy & Gold, tokens, parts, patterns, accessibility.
- [guide/testing.md](guide/testing.md): the test suites, how to run them, and what they don't prove.
- [../CHANGELOG.md](../CHANGELOG.md): what changed, newest first.

## Other folders

- [brand/](brand/): the original One Army logos (they use `#030048`; the app's navy is `#070552`). Never redraw them.
- [archive/](archive/README.md): everything historical, kept with its git history.
