# The Group tab

Rebuilt November 16, 2026. Migration V17. Service: `GoalService.java`. Screens: `frontend/src/features/group/`.

## What members get

Three views, each with its own address:

- **Goals** (`/group`): your goals with a one-tap **Log 1** / **Mark done** button, then your group's goals.
- **Activity** (`/group/activity`): what the group has been doing, newest first, with one-tap cheers.
- **Challenges** (`/group/challenges`): the weekly group challenge and past results.

### Goals

- A goal needs only a title. Three kinds:
  - **Do it once**: done or not done.
  - **Reach a number**: e.g. read 3 books. The number is optional; without one it is a running count.
  - **Weekly habit**: e.g. work out 4 times a week. The count starts over every Monday (Central Time).
- A deadline is optional.
- **Log 1** adds one in a single tap. **Log more or add a note** takes a number and a note; a negative number fixes
  a mistake. Progress never goes below zero.
- Reaching the number completes the goal by itself; dropping back under it reopens it. Habits and running counts
  are completed by hand.
- Under **More**: edit, mark complete or reopen, archive, and photos.
- **Archive** hides a goal and its activity from the group. Nothing is deleted; the owner can restore it from
  Archived goals.

### Activity

Each entry shows who, what they did, the goal, the note if there was one, and when. Anyone in the group can cheer
an entry (one cheer each) or encourage a teammate's goal with a comment.

## Who sees what

- Goals, progress, notes, comments, cheers and goal photos are visible **only to members of the same group** for
  that semester.
- Officers and Leadership Officers get **no** access through their role. They see a group only if they are in it.
  The Leadership Portal manages groups and challenges and never shows goals.
- Only a goal's owner can log progress on it, edit it, complete it or archive it.
- Group members never see each other's attendance or points, unless officers turn on "Group members can see each
  other's category progress", which shares category totals only.
- Goals never affect attendance or points.

The server enforces all of this: every method in `GoalService` checks group membership in the database before it
reads or writes.

## Tests

- `GoalServiceTest` (7 tests, real PostgreSQL): title-only goals, completion and reopening, weekly counting,
  the feed and cheers, privacy against another group and against an officer, edit and archive, and goals written
  before the upgrade.
- `e2e/group.spec.ts` (5 browser tests on desktop and phone): adding a goal, one-tap logging, encouraging a
  teammate, the feed, and addresses.
