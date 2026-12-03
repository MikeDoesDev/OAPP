# Phase 3: Requests by area and Gladiator Dash requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Members ask for Gladiator Dash credit (calls, Sponsorship Blitz, qualifying activities) from their GD card; officers and GD leads review them; the officer Requests screen gets tabs by area, and excused absences go to the area that owns the event.

**Architecture:** A new `gd_requests` table (V39) plus a `GdRequests` service and controller. Approval goes through existing paths: `gd_status` for calls and Blitz, `OfficerService.addAttendance` for a missed check-in at a Gladiator Dash event. Qualifying activities are counted, not stored: check-ins at Gladiator Dash events, plus approved off-calendar requests, plus completions from the old activity list. On the frontend, one `RequestsScreen` replaces the two request screens, and the member GD card gets three rows with request forms.

**Tech Stack:** Spring Boot 4 (Java 21, JdbcTemplate, Flyway), embedded Postgres tests (`TestDatabase`), React 19 + Vite, Playwright with the mocked API (`e2e/support/demo.ts`).

Spec: `docs/superpowers/specs/2026-12-02-progress-events-gd-design.md`, decisions 8–16 and "Phase 3".

---

## Ground rules (read before starting)

- Work on a new local branch `feature/phase-8-requests-gd`, cut from `feature/phase-7-event-tools`. Never push or merge without Andrew's OK.
- **Back up the local DB before the app first runs V39:** `scripts\backup.ps1`, then `scripts\restore-check.ps1`. The header must say `orgpoints`. A Supabase backup (header `dbname: postgres`) is needed before deploying.
- Flyway has no V14. Never add one. This phase adds **V39** only.
- Never run `PhotoProcessorTest` or `LeadershipChallengeTest`.
- Commit with `git commit -F <file>`. Every message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Privacy is enforced on the server. The frontend only hides what won't work.
- Phone rules: 44 px targets, WCAG AA, no colour-only states, reduced motion respected.

**Commands** (from `C:\Users\micha\MDD\org-points`):

```powershell
# one backend test class
cd backend; & C:\Users\micha\MDD\org-points-tools\apache-maven-3.9.11\bin\mvn.cmd -o -q "-Dmaven.repo.local=C:\Users\micha\MDD\org-points-tools\m2" test "-Dtest=GdRequestsTest"
# full backend run (delete target\surefire-reports first; count only this run's XML)
& C:\Users\micha\MDD\org-points-tools\apache-maven-3.9.11\bin\mvn.cmd -o -q "-Dmaven.repo.local=C:\Users\micha\MDD\org-points-tools\m2" test "-Dtest=!PhotoProcessorTest,!LeadershipChallengeTest"
# frontend
cd frontend; npx tsc -b; Remove-Item tsconfig.tsbuildinfo -ErrorAction SilentlyContinue
$env:PLAYWRIGHT_BROWSERS_PATH='C:\Users\micha\MDD\org-points-tools\browsers'; npx playwright test e2e/gd-requests.spec.ts --workers=2 --reporter=line
```

`JAVA_HOME` must point at `C:\Users\micha\MDD\org-points-tools\jdk-21.0.13+9`.

## One change from the spec (Andrew should confirm)

The spec says each old qualifying activity "becomes a Gladiator Dash event". Old activities have no date, and an event needs a start and end. Turning them into events would mean inventing dates. Instead:

- The old tables (`gd_activities`, `gd_completions`) stay. Completions already recorded **still count**.
- New activities are Gladiator Dash events on the calendar. Checking in at one counts automatically.
- The activity list editor goes away (Settings and the Workspace). Officers can still tick or untick old-list completions in the member's GD form; that fieldset only shows when the semester has an old list.

If Andrew prefers real events, a follow-up can turn each old activity into an event dated on the semester's first day.

## File map

**Backend (`backend/src/main/java/org/orgpoints/`)**

| File | Change |
|---|---|
| `resources/db/migration/V39__gd_requests.sql` | Create: the `gd_requests` table |
| `GdRequests.java` | Create: submit, withdraw, mine, queue, decide |
| `GdRequestController.java` | Create: `/api/me/gd-requests…` and `/api/gd/requests…` |
| `GladiatorDash.java` | Modify: `status` and `completeByMember` count activities the new way |
| `PointRequestService.java` | Modify: refuse EVENT requests for Gladiator Dash and Blitz events |
| `Positions.java` | Modify: `canDecideArea`, `requireAbsence`; permission descriptions mention absences |
| `MemberAccess.java` | Modify: `checkAbsence` |
| `AbsenceService.java` | Modify: queue and mine include `e.category` |
| `AbsenceController.java` | Modify: decide routes by area |
| `Semesters.java`, `PolicyController.java` | Modify: `previousSemester` so closing it no longer needs the activity copy |

**Backend tests (`backend/src/test/java/org/orgpoints/`)**: create `GdRequestsTest.java`, `AbsenceRoutingTest.java`; update `PolicyDatabaseTest.java` (Rollover gets one more argument).

**Frontend (`frontend/src/`)**

| File | Change |
|---|---|
| `features/gd/api.ts` | Create: types, paths, calls, `gdRequestSummary` |
| `features/gd/GdRequestSheet.tsx` | Create: the three request forms |
| `features/gd/GdOwnRows.tsx` | Create: the member's three rows with buttons and their requests |
| `features/gd/GdRequestQueue.tsx` | Create: reviewer queue (Officer Portal and Workspace) |
| `features/progress/api.ts` | Modify: `GdStatus.activities` new shape, `legacyActivities` |
| `features/progress/Standing.tsx` | Modify: own card uses `GdOwnRows`; drop the details sheet |
| `features/officer/GdSheet.tsx` | Modify: old-list fieldset uses `legacyActivities` |
| `app/session.tsx` | Modify: `canDecideArea`, `canReviewGd`, `decidesAnything` |
| `features/officer/requests.ts` | Create: `useRequestQueues` (rows, waiting counts by area) |
| `features/officer/RequestsScreen.tsx` | Create: area tabs |
| `features/officer/OfficerPortal.tsx` | Modify: one Requests screen at `/officer/requests/:area` |
| `features/officer/waiting.ts` | Modify: counts only decidable items plus GD requests |
| `features/officer/types.ts` | Modify: `AbsenceRow.category` |
| `features/officer/AbsenceQueue.tsx`, `PointRequestQueue.tsx` | Modify: optional `title` prop so tabs can label them |
| `features/events/PointRequests.tsx` | Modify: no Gladiator Dash or Blitz events in the event list |
| `features/me/Workspace.tsx` | Modify: GD queue above the member table; no activity list |
| `features/officer/SettingsTab.tsx` | Modify: remove `GdActivities` |
| `features/officer/SemesterTab.tsx` | Modify: drop "Carry over", send `previousSemester` |
| `styles/screens.css` | Modify: GD row and request list styles |

**Browser tests (`frontend/e2e/`)**: create `gd-requests.spec.ts`, `requests-by-area.spec.ts`; update `support/demo.ts` and every spec that used the old Requests sub-tabs, `/officer/absences`, the GD activity list or the old GD sheet.

**Docs:** `docs/phase-8-release.md`.

---

### Task 0: Branch and backup

- [ ] **Step 1: Cut the branch**

```powershell
cd C:\Users\micha\MDD\org-points
git status --short   # must be clean
git switch feature/phase-7-event-tools
git switch -c feature/phase-8-requests-gd
```

- [ ] **Step 2: Back up the local DB** (Docker Desktop running)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\backup.ps1
powershell -ExecutionPolicy Bypass -File scripts\restore-check.ps1
```

Expected: restore-check passes. Open the newest backup's first lines and confirm the header says `orgpoints`.

---

### Task 1: V39 `gd_requests`

**Files:**
- Create: `backend/src/main/resources/db/migration/V39__gd_requests.sql`
- Test: `backend/src/test/java/org/orgpoints/GdRequestsTest.java`

- [ ] **Step 1: Write the failing test** (the class grows in later tasks; start with the schema test)

```java
package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;

/** Phase 3: Gladiator Dash requests (calls, Blitz, activities) and how activities are counted. */
class GdRequestsTest {
  static TestDatabase database;
  UUID semester;
  MemberAccess.Member president, alex;
  static final Instant OPEN = Instant.parse("2026-11-03T17:00:00Z"), CLOSE = Instant.parse("2026-11-03T19:00:00Z");
  static final String BLITZ_NOTES = "We visited six shops on Northgate and two agreed to sponsor a water station. ".repeat(3);

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officerIn("Ada Admin", "admin"); // position switches only apply once an Admin exists
    president = officerIn("Pres Officer", "president");
    alex = database.member("Alex Member", "member");
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private String code(Runnable r) { return assertThrows(ApiException.class, r::run).code; }

  @Test void theTableRefusesRequestsThatDontMatchTheirKind() {
    var db = database.db();
    String insert = "INSERT INTO gd_requests (id, member_id, semester_id, kind, happened_on, contact_name, event_id, other_name, details) VALUES (?, ?, ?, ?, DATE '2026-11-05', ?, NULL, ?, ?)";
    db.update(insert, UUID.randomUUID(), alex.id(), semester, "CALL", "Jane Doe", null, "Talked for ten minutes about a table.");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update(insert, UUID.randomUUID(), alex.id(), semester, "CALL", null, null, "Talked for ten minutes about a table."), "a call names who");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update(insert, UUID.randomUUID(), alex.id(), semester, "BLITZ", null, "Downtown", "too short"), "Blitz notes are 150+");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update(insert, UUID.randomUUID(), alex.id(), semester, "ACTIVITY", null, null, null), "an activity names an event or a place");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update(insert, UUID.randomUUID(), alex.id(), semester, "PARTY", "x", null, "Talked for ten minutes about a table."));
  }
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `mvn … test "-Dtest=GdRequestsTest"`. Expected: FAIL, `relation "gd_requests" does not exist`.

- [ ] **Step 3: Write the migration**

```sql
-- V39: Gladiator Dash requests (docs/superpowers/specs/2026-12-02-progress-events-gd-design.md, Phase 3).
-- Members ask for credit for one call, the Sponsorship Blitz, or one qualifying activity; GD reviewers decide.
-- Approval updates gd_status (calls, blitz) or records a check-in at the Gladiator Dash event. Additive only.
-- Back up first.
CREATE TABLE gd_requests (
  id            UUID PRIMARY KEY,
  member_id     UUID NOT NULL REFERENCES members(id),
  semester_id   UUID NOT NULL REFERENCES semesters(id),
  kind          TEXT NOT NULL CHECK (kind IN ('CALL', 'BLITZ', 'ACTIVITY')),
  happened_on   DATE NOT NULL,
  contact_name  TEXT CHECK (length(contact_name) <= 120),
  company       TEXT CHECK (length(company) <= 120),
  event_id      UUID REFERENCES events(id),
  other_name    TEXT CHECK (length(other_name) <= 120),
  details       TEXT CHECK (length(details) <= 2000),
  status        TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'DENIED', 'WITHDRAWN')),
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by    UUID REFERENCES members(id),
  decided_at    TIMESTAMPTZ,
  decision_note TEXT CHECK (length(decision_note) <= 500),
  CONSTRAINT gd_requests_call CHECK (kind <> 'CALL'
    OR (contact_name IS NOT NULL AND event_id IS NULL AND other_name IS NULL AND length(details) BETWEEN 20 AND 1000)),
  CONSTRAINT gd_requests_blitz CHECK (kind <> 'BLITZ'
    OR ((event_id IS NOT NULL OR other_name IS NOT NULL) AND length(details) BETWEEN 150 AND 2000)),
  CONSTRAINT gd_requests_activity CHECK (kind <> 'ACTIVITY' OR ((event_id IS NOT NULL) <> (other_name IS NOT NULL))),
  CONSTRAINT gd_requests_decided CHECK ((status IN ('APPROVED', 'DENIED')) = (decided_at IS NOT NULL))
);
CREATE INDEX gd_requests_member_idx ON gd_requests (member_id, semester_id);
CREATE INDEX gd_requests_queue_idx ON gd_requests (semester_id, status);
-- One waiting request per member per Gladiator Dash event.
CREATE UNIQUE INDEX gd_requests_one_waiting_activity ON gd_requests (member_id, event_id)
  WHERE kind = 'ACTIVITY' AND status = 'PENDING' AND event_id IS NOT NULL;
```

- [ ] **Step 4: Run the test**

Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```powershell
git add backend/src/main/resources/db/migration/V39__gd_requests.sql backend/src/test/java/org/orgpoints/GdRequestsTest.java
git commit -F $env:TEMP\msg.txt   # "Add V39 gd_requests table" + Co-Authored-By line
```

---

### Task 2: Count qualifying activities the new way

**Files:**
- Modify: `backend/src/main/java/org/orgpoints/GladiatorDash.java` (`status`, `completeByMember`)
- Test: `GdRequestsTest.java`

A qualifying activity is done when any of these is true:
1. a non-revoked check-in at an event typed **Gladiator Dash** in that semester (one per event);
2. an **approved** ACTIVITY request with no event ("Not on the calendar");
3. a completion from the old list (`gd_completions`).

`status` now returns `activities` as the done items only, each `{key, name, on, source}` with source `EVENT`, `OTHER` or `LIST`, plus `legacyActivities` (the old list in its old shape, for the officer form).

- [ ] **Step 1: Add the failing test**

```java
  private UUID event(String type) {
    return database.bean(EventService.class).create(president,
        new EventService.CreateEvent("E " + UUID.randomUUID(), semester, type, 0, OPEN, CLOSE, null, false, null)).id();
  }

  private void checkIn(UUID event) {
    database.bean(OfficerService.class).addAttendance(president, event,
        new OfficerService.Correction(UUID.randomUUID(), alex.id(), semester, "Checked in"));
  }

  private Map<String, Object> status() { return database.bean(GladiatorDash.class).status(alex.id(), semester); }

  @Test void activitiesCountCheckInsAtGladiatorDashEventsAndTheOldList() {
    var db = database.db();
    UUID tabling = event("Gladiator Dash"), carWash = event("Gladiator Dash"), service = event("Service");
    checkIn(tabling);
    checkIn(carWash);
    checkIn(service);
    UUID legacy = UUID.randomUUID();
    db.update("INSERT INTO gd_activities (id, semester_id, name, created_by) VALUES (?, ?, 'Old list item', ?)", legacy, semester, president.id());
    db.update("INSERT INTO gd_completions (member_id, activity_id, recorded_by) VALUES (?, ?, ?)", alex.id(), legacy, president.id());

    var s = status();
    assertEquals(3L, ((Number) s.get("activitiesDone")).longValue(), "two GD check-ins and one old completion; Service doesn't count");
    var sources = ((List<?>) s.get("activities")).stream().map(a -> ((Map<?, ?>) a).get("source")).toList();
    assertEquals(List.of("EVENT", "EVENT", "LIST"), sources.stream().sorted().toList());
    assertEquals(1, ((List<?>) s.get("legacyActivities")).size());

    UUID attendance = db.queryForObject("SELECT id FROM attendance WHERE event_id = ?", UUID.class, carWash);
    database.bean(OfficerService.class).setRevoked(president, attendance, new OfficerService.StateChange(UUID.randomUUID(), true, "Left early"));
    assertEquals(2L, ((Number) status().get("activitiesDone")).longValue(), "a revoked check-in doesn't count");

    db.update("INSERT INTO gd_status (member_id, semester_id, calls, blitz) VALUES (?, ?, 5, TRUE)", alex.id(), semester);
    checkIn(event("Gladiator Dash"));
    assertEquals(true, status().get("complete"));
    assertEquals(true, database.bean(GladiatorDash.class).completeByMember(semester).get(alex.id()), "the member list agrees");
  }
```

- [ ] **Step 2: Run it**

Expected: FAIL (`activitiesDone` is 1: only the old list counts today).

- [ ] **Step 3: Rewrite `status` and `completeByMember`**

Replace the two methods in `GladiatorDash.java` with:

```java
  /** Qualifying activities one member has done: Gladiator Dash check-ins, approved off-calendar requests, the old list. */
  private static final String DONE_ACTIVITIES = """
      SELECT 'EVENT' AS source, e.id::text AS key, e.title AS name, e.opens_at::date AS "on"
        FROM attendance a JOIN events e ON e.id = a.event_id
       WHERE a.member_id = ? AND e.semester_id = ? AND e.category = 'Gladiator Dash' AND NOT a.revoked
      UNION ALL
      SELECT 'OTHER', r.id::text, r.other_name, r.happened_on
        FROM gd_requests r
       WHERE r.member_id = ? AND r.semester_id = ? AND r.kind = 'ACTIVITY' AND r.status = 'APPROVED' AND r.event_id IS NULL
      UNION ALL
      SELECT 'LIST', ga.id::text, ga.name, NULL::date
        FROM gd_completions c JOIN gd_activities ga ON ga.id = c.activity_id
       WHERE c.member_id = ? AND ga.semester_id = ?
      ORDER BY 4 NULLS LAST, 3""";

  /** One member's checklist for a semester. Safe to show to that member, GD reviewers and officers. */
  public Map<String, Object> status(UUID member, UUID semester) {
    int callsRequired = settings.number(Settings.GD_CALLS);
    int activitiesRequired = settings.number(Settings.GD_ACTIVITIES);
    var own = db.queryForList("SELECT calls, blitz FROM gd_status WHERE member_id = ? AND semester_id = ?", member, semester);
    int calls = own.isEmpty() ? 0 : ((Number) own.getFirst().get("calls")).intValue();
    boolean blitz = !own.isEmpty() && Boolean.TRUE.equals(own.getFirst().get("blitz"));
    var activities = db.queryForList(DONE_ACTIVITIES, member, semester, member, semester, member, semester);
    // The old activity list, only for the officer form that can still tick or untick those completions.
    var legacy = db.queryForList("""
        SELECT a.id, a.name, a.active, (c.member_id IS NOT NULL) AS done
        FROM gd_activities a
        LEFT JOIN gd_completions c ON c.activity_id = a.id AND c.member_id = ?
        WHERE a.semester_id = ? AND (a.active OR c.member_id IS NOT NULL)
        ORDER BY lower(a.name)""", member, semester);
    int done = activities.size();
    var result = new LinkedHashMap<String, Object>();
    result.put("calls", calls);
    result.put("callsRequired", callsRequired);
    result.put("blitz", blitz);
    result.put("activitiesDone", done);
    result.put("activitiesRequired", activitiesRequired);
    result.put("activities", activities);
    result.put("legacyActivities", legacy);
    result.put("complete", calls >= callsRequired && blitz && done >= activitiesRequired);
    return result;
  }

  /** Whether each member has completed GD this semester, for member lists. One query per list. */
  public Map<UUID, Boolean> completeByMember(UUID semester) {
    int callsRequired = settings.number(Settings.GD_CALLS);
    int activitiesRequired = settings.number(Settings.GD_ACTIVITIES);
    var result = new HashMap<UUID, Boolean>();
    db.queryForList("""
        SELECT m.id, COALESCE(s.calls, 0) AS calls, COALESCE(s.blitz, FALSE) AS blitz,
               (SELECT count(DISTINCT a.event_id) FROM attendance a JOIN events e ON e.id = a.event_id
                 WHERE a.member_id = m.id AND e.semester_id = ? AND e.category = 'Gladiator Dash' AND NOT a.revoked)
             + (SELECT count(*) FROM gd_requests r
                 WHERE r.member_id = m.id AND r.semester_id = ? AND r.kind = 'ACTIVITY' AND r.status = 'APPROVED' AND r.event_id IS NULL)
             + (SELECT count(*) FROM gd_completions c JOIN gd_activities ga ON ga.id = c.activity_id
                 WHERE c.member_id = m.id AND ga.semester_id = ?) AS done
        FROM members m LEFT JOIN gd_status s ON s.member_id = m.id AND s.semester_id = ?""",
        semester, semester, semester, semester)
        .forEach(row -> result.put((UUID) row.get("id"),
            ((Number) row.get("calls")).intValue() >= callsRequired
                && Boolean.TRUE.equals(row.get("blitz"))
                && ((Number) row.get("done")).intValue() >= activitiesRequired));
    return result;
  }
```

`attendance` has one row per member and event, so `count(DISTINCT a.event_id)` and the per-row list agree. In `update(...)`, the `before` map is still read for `calls` and `blitz` only, so it needs no change. Update the class Javadoc: "Members ask for credit with GD requests; officers and GD leads record or approve it."

- [ ] **Step 4: Run `GdRequestsTest` and `EventRequirementsTest`** (EventRequirements uses `status(...).get("complete")`)

Expected: both PASS.

- [ ] **Step 5: Commit** ("Count Gladiator Dash activities from check-ins, requests and the old list")

---

### Task 3: `GdRequests` service and controller

**Files:**
- Create: `backend/src/main/java/org/orgpoints/GdRequests.java`
- Create: `backend/src/main/java/org/orgpoints/GdRequestController.java`
- Test: `GdRequestsTest.java`

- [ ] **Step 1: Add the failing tests**

```java
  private GdRequests requests() { return database.bean(GdRequests.class); }
  private static final GdRequests.Decision APPROVE = new GdRequests.Decision(true, null);

  private GdRequests.NewRequest call(String who) {
    return new GdRequests.NewRequest(semester, "CALL", LocalDate.parse("2026-11-05"), who, "Acme", null, null, "Talked for ten minutes about a table.");
  }

  private GdRequests.NewRequest activity(UUID event, String otherName, String on) {
    return new GdRequests.NewRequest(semester, "ACTIVITY", on == null ? null : LocalDate.parse(on), null, null, event, otherName, null);
  }

  @Test void approvingACallAddsOneAndDenyingNeedsANote() {
    UUID a = requests().submit(alex.id(), call("Jane Doe")), b = requests().submit(alex.id(), call("John Roe"));
    requests().decide(president, a, APPROVE);
    assertEquals(1, status().get("calls"));
    assertEquals("GD_REQUEST", code(() -> requests().decide(president, b, new GdRequests.Decision(false, " "))));
    requests().decide(president, b, new GdRequests.Decision(false, "Please add who you spoke to."));
    assertEquals(1, status().get("calls"));
    assertEquals("GD_REQUEST", code(() -> requests().decide(president, a, APPROVE)), "a request is decided once");
    assertEquals(2, database.db().queryForObject(
        "SELECT count(*) FROM audit_log WHERE action IN ('GD_REQUEST_APPROVED', 'GD_REQUEST_DENIED')", Integer.class));
  }

  @Test void eachKindChecksItsOwnFields() {
    var today = LocalDate.parse("2026-11-10"); // TestDatabase's clock
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(),
        new GdRequests.NewRequest(semester, "CALL", today.plusDays(1), "Jane", null, null, null, "Talked for ten minutes about a table."))), "not in the future");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(),
        new GdRequests.NewRequest(semester, "CALL", today, "Jane", null, null, null, "Short."))), "20 characters at least");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(),
        new GdRequests.NewRequest(semester, "BLITZ", today, null, null, null, "Downtown", "x".repeat(149)))), "150 characters at least");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(),
        new GdRequests.NewRequest(semester, "BLITZ", today, null, null, null, null, BLITZ_NOTES))), "which run");
    UUID tabling = event("Gladiator Dash"), service = event("Service");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(tabling, "Also this", "2026-11-05"))), "one or the other");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(service, null, null))), "only Gladiator Dash events");
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(null, "Car wash", null))), "off-calendar needs a date");
  }

  @Test void blitzApprovalMarksItDoneAndStopsNewBlitzRequests() {
    UUID run = event("Sponsorship Blitz");
    UUID r = requests().submit(alex.id(), new GdRequests.NewRequest(semester, "BLITZ", LocalDate.parse("2026-11-03"), null, null, run, null, BLITZ_NOTES));
    var other = new GdRequests.NewRequest(semester, "BLITZ", LocalDate.parse("2026-11-04"), null, null, null, "Downtown shops", BLITZ_NOTES);
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), other)), "one waiting at a time");
    requests().decide(president, r, APPROVE);
    assertEquals(true, status().get("blitz"));
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), other)), "already recorded");
  }

  @Test void activityRequestsCoverMissedCheckInsAndOffCalendarEvents() {
    var db = database.db();
    UUID tabling = event("Gladiator Dash"), cleanup = event("Gladiator Dash");
    checkIn(tabling);
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(tabling, null, null))), "already checked in");
    UUID missed = requests().submit(alex.id(), activity(cleanup, null, null));
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), activity(cleanup, null, null))), "one waiting per event");
    requests().decide(president, missed, APPROVE);
    assertEquals(1, db.queryForObject("SELECT count(*) FROM attendance WHERE member_id = ? AND event_id = ? AND NOT revoked",
        Integer.class, alex.id(), cleanup), "approval records the check-in");
    UUID other = requests().submit(alex.id(), activity(null, "Car wash at Kyle Field", "2026-11-06"));
    requests().decide(president, other, APPROVE);
    assertEquals(3L, ((Number) status().get("activitiesDone")).longValue());
  }

  @Test void approvingAfterTheMemberCheckedInAnywayStillSucceeds() {
    UUID cleanup = event("Gladiator Dash");
    UUID r = requests().submit(alex.id(), activity(cleanup, null, null));
    checkIn(cleanup);
    requests().decide(president, r, APPROVE);
    assertEquals(1L, ((Number) status().get("activitiesDone")).longValue(), "counted once");
  }

  @Test void withdrawTheWaitingLimitAndTheQueue() {
    UUID r = requests().submit(alex.id(), call("Jane Doe"));
    requests().withdraw(alex.id(), r);
    assertEquals("GD_REQUEST", code(() -> requests().withdraw(alex.id(), r)), "only waiting requests");
    for (int i = 0; i < 10; i++) requests().submit(alex.id(), call("Person " + i));
    assertEquals("GD_REQUEST", code(() -> requests().submit(alex.id(), call("One more"))), "10 waiting at most");
    assertEquals(11, requests().mine(alex.id(), semester).size(), "the member sees withdrawn ones too");
    assertEquals(10, requests().queue(semester).size(), "withdrawn requests leave the queue");
    assertEquals("Alex Member", requests().queue(semester).getFirst().get("member_name"));
  }
```

- [ ] **Step 2: Run them**

Expected: compile failure, `GdRequests` does not exist.

- [ ] **Step 3: Write `GdRequests.java`**

```java
package org.orgpoints;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Gladiator Dash requests (spec decisions 8–12). A member asks for credit for one call, the Sponsorship Blitz, or one
 * qualifying activity (a missed check-in at a Gladiator Dash event, or one not on the calendar). GD reviewers decide:
 * officers with the gd switch and holders of the GD Marketing or GD Logistics role (checked by the controller).
 *
 * <p>Approval goes through the normal records: calls +1 or Blitz done in gd_status, or a check-in at the event via
 * OfficerService.addAttendance (audited there, 0 points). Off-calendar activities count from the approved request.
 */
@Service
public class GdRequests {
  static final int MAX_PENDING = 10;
  private static final ZoneId CENTRAL = ZoneId.of("America/Chicago");

  private final JdbcTemplate db;
  private final Clock clock;
  private final AttendanceService attendance;
  private final OfficerService officers;
  private final AuditLog audit;

  public GdRequests(JdbcTemplate db, Clock clock, AttendanceService attendance, OfficerService officers, AuditLog audit) {
    this.db = db;
    this.clock = clock;
    this.attendance = attendance;
    this.officers = officers;
    this.audit = audit;
  }

  public record NewRequest(
      @NotNull UUID semesterId,
      @NotBlank @Pattern(regexp = "CALL|BLITZ|ACTIVITY") String kind,
      LocalDate happenedOn,
      @Size(max = 120) String contactName,
      @Size(max = 120) String company,
      UUID eventId,
      @Size(max = 120) String otherName,
      @Size(max = 2000) String details) {}

  public record Decision(@NotNull Boolean approve, @Size(max = 500) String note) {}

  private static ApiException bad(String message) { return new ApiException(HttpStatus.BAD_REQUEST, "GD_REQUEST", message); }
  private static ApiException conflict(String message) { return new ApiException(HttpStatus.CONFLICT, "GD_REQUEST", message); }
  private static String clean(String s) { return s == null || s.isBlank() ? null : s.trim(); }

  @Transactional
  public UUID submit(UUID member, NewRequest r) {
    var dates = attendance.semesterDates(r.semesterId()); // 404 if the semester does not exist
    Semesters.requireOpen(db, r.semesterId());
    Integer pending = db.queryForObject("SELECT count(*) FROM gd_requests WHERE member_id = ? AND status = 'PENDING'", Integer.class, member);
    if (pending != null && pending >= MAX_PENDING) throw conflict("You have " + MAX_PENDING + " Gladiator Dash requests waiting. Wait for a reviewer.");
    String contact = clean(r.contactName()), company = clean(r.company()), other = clean(r.otherName()), details = clean(r.details());
    LocalDate on = r.happenedOn();
    UUID event = r.eventId();

    switch (r.kind()) {
      case "CALL" -> {
        if (contact == null) throw bad("Say who you called.");
        if (details == null || details.length() < 20) throw bad("Tell us how the call went (at least 20 characters).");
        if (details.length() > 1000) throw bad("Keep it to 1000 characters.");
        event = null;
        other = null;
      }
      case "BLITZ" -> {
        if (Boolean.TRUE.equals(blitzDone(member, r.semesterId()))) throw conflict("Your Sponsorship Blitz is already recorded.");
        Integer waiting = db.queryForObject(
            "SELECT count(*) FROM gd_requests WHERE member_id = ? AND semester_id = ? AND kind = 'BLITZ' AND status = 'PENDING'",
            Integer.class, member, r.semesterId());
        if (waiting != null && waiting > 0) throw conflict("You already have a Blitz request waiting.");
        if (event == null && other == null) throw bad("Choose your Blitz run, or describe the run or companies.");
        if (event != null) requireEvent(event, r.semesterId(), "Sponsorship Blitz");
        if (details == null || details.length() < 150) throw bad("Notes on the run need at least 150 characters.");
        contact = null;
        company = null;
      }
      default -> { // ACTIVITY
        if ((event == null) == (other == null)) throw bad("Choose a Gladiator Dash event, or choose Not on the calendar and name it.");
        if (event != null) {
          var e = requireEvent(event, r.semesterId(), "Gladiator Dash");
          Instant opens = ((java.sql.Timestamp) e.get("opens_at")).toInstant();
          if (clock.instant().isBefore(opens)) throw conflict("That event hasn't started yet.");
          var existing = db.queryForList("SELECT revoked FROM attendance WHERE member_id = ? AND event_id = ?", member, event);
          if (!existing.isEmpty()) {
            throw conflict(Boolean.TRUE.equals(existing.getFirst().get("revoked"))
                ? "A reviewer removed your check-in for this event. Talk to them instead."
                : "You already checked in at this event; it counts.");
          }
          on = LocalDate.ofInstant(opens, CENTRAL);
        }
        contact = null;
        company = null;
      }
    }
    if (on == null) throw bad("Give the date.");
    if (on.isAfter(attendance.today())) throw bad("The date can't be in the future.");
    if (dates.startsOn() != null && dates.endsOn() != null && (on.isBefore(dates.startsOn()) || on.isAfter(dates.endsOn()))) {
      throw bad("The date must fall within the semester.");
    }

    UUID id = UUID.randomUUID();
    try {
      db.update("""
          INSERT INTO gd_requests (id, member_id, semester_id, kind, happened_on, contact_name, company, event_id, other_name, details)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
          id, member, r.semesterId(), r.kind(), on, contact, company, event, other, details);
    } catch (DuplicateKeyException ex) {
      throw conflict("You already have a request waiting for this event.");
    }
    return id;
  }

  private Boolean blitzDone(UUID member, UUID semester) {
    var rows = db.queryForList("SELECT blitz FROM gd_status WHERE member_id = ? AND semester_id = ?", Boolean.class, member, semester);
    return !rows.isEmpty() && Boolean.TRUE.equals(rows.getFirst());
  }

  /** The event must be in this semester, have this type, and not be cancelled. */
  private Map<String, Object> requireEvent(UUID event, UUID semester, String type) {
    var rows = db.queryForList("SELECT semester_id, category, opens_at, closed, closed_at FROM events WHERE id = ?", event);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Event not found.");
    var e = rows.getFirst();
    if (!semester.equals(e.get("semester_id"))) throw bad("That event is in a different semester.");
    if (!type.equals(e.get("category"))) throw bad("Choose a " + type + " event.");
    Instant opens = ((java.sql.Timestamp) e.get("opens_at")).toInstant();
    if (MemberEvents.cancelled(Boolean.TRUE.equals(e.get("closed")), e.get("closed_at"), opens)) throw conflict("That event was cancelled.");
    return e;
  }

  public void withdraw(UUID member, UUID request) {
    int n = db.update("UPDATE gd_requests SET status = 'WITHDRAWN' WHERE id = ? AND member_id = ? AND status = 'PENDING'", request, member);
    if (n != 1) throw conflict("Only your own waiting requests can be withdrawn.");
  }

  @Transactional
  public void decide(MemberAccess.Member reviewer, UUID request, Decision d) {
    String note = clean(d.note());
    if (!d.approve() && note == null) throw bad("Give the member a short reason for the denial.");
    var rows = db.queryForList("SELECT * FROM gd_requests WHERE id = ? FOR UPDATE", request);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Request not found.");
    var r = rows.getFirst();
    if (!"PENDING".equals(r.get("status"))) throw conflict("That request was already decided or withdrawn.");
    UUID member = (UUID) r.get("member_id"), semester = (UUID) r.get("semester_id"), event = (UUID) r.get("event_id");
    Semesters.requireOpen(db, semester);
    String kind = (String) r.get("kind");

    if (d.approve()) {
      switch (kind) {
        case "CALL" -> db.update("""
            INSERT INTO gd_status (member_id, semester_id, calls, blitz, updated_by) VALUES (?, ?, 1, FALSE, ?)
            ON CONFLICT (member_id, semester_id)
            DO UPDATE SET calls = gd_status.calls + 1, updated_by = EXCLUDED.updated_by, updated_at = now()""",
            member, semester, reviewer.id());
        case "BLITZ" -> db.update("""
            INSERT INTO gd_status (member_id, semester_id, calls, blitz, updated_by) VALUES (?, ?, 0, TRUE, ?)
            ON CONFLICT (member_id, semester_id)
            DO UPDATE SET blitz = TRUE, updated_by = EXCLUDED.updated_by, updated_at = now()""",
            member, semester, reviewer.id());
        default -> {
          // A missed check-in: record it like an officer correction. If they checked in since, it already counts.
          if (event != null && db.queryForList("SELECT id FROM attendance WHERE member_id = ? AND event_id = ?", member, event).isEmpty()) {
            officers.addAttendance(reviewer, event, new OfficerService.Correction(request, member, semester, "Gladiator Dash request approved"));
          }
        }
      }
    }
    db.update("UPDATE gd_requests SET status = ?, decided_by = ?, decided_at = now(), decision_note = ? WHERE id = ?",
        d.approve() ? "APPROVED" : "DENIED", reviewer.id(), note, request);
    audit.record(reviewer.id(), d.approve() ? "GD_REQUEST_APPROVED" : "GD_REQUEST_DENIED", member, semester,
        "Gladiator Dash " + describe(r) + (d.approve() ? " approved." : " denied: " + note));
  }

  private String describe(Map<String, Object> r) {
    return switch ((String) r.get("kind")) {
      case "CALL" -> "call with " + r.get("contact_name");
      case "BLITZ" -> "Sponsorship Blitz";
      default -> "activity" + (r.get("other_name") != null ? " (" + r.get("other_name") + ")" : "");
    };
  }

  private static final String COLUMNS = """
      r.id, r.kind, r.happened_on, r.contact_name, r.company, r.event_id, e.title AS event_title, r.other_name, r.details,
      r.status, r.submitted_at, r.decided_at, r.decision_note, d.display_name AS decided_by_name""";

  /** The member's own requests for the semester, newest first (withdrawn ones included). */
  public List<Map<String, Object>> mine(UUID member, UUID semester) {
    return db.queryForList("""
        SELECT %s FROM gd_requests r
        LEFT JOIN events e ON e.id = r.event_id LEFT JOIN member_public_identity d ON d.id = r.decided_by
        WHERE r.member_id = ? AND r.semester_id = ?
        ORDER BY r.submitted_at DESC""".formatted(COLUMNS), member, semester);
  }

  /** Reviewer queue: waiting first (oldest first), then decisions from the last 30 days. Names only, no contact details. */
  public List<Map<String, Object>> queue(UUID semester) {
    return db.queryForList("""
        SELECT %s, m.display_name AS member_name
        FROM gd_requests r
        JOIN member_public_identity m ON m.id = r.member_id
        LEFT JOIN events e ON e.id = r.event_id LEFT JOIN member_public_identity d ON d.id = r.decided_by
        WHERE r.semester_id = ? AND r.status <> 'WITHDRAWN'
          AND (r.status = 'PENDING' OR r.decided_at > now() - interval '30 days')
        ORDER BY (r.status = 'PENDING') DESC, CASE WHEN r.status = 'PENDING' THEN r.submitted_at END ASC, r.decided_at DESC
        LIMIT 300""".formatted(COLUMNS), semester);
  }
}
```

The queue uses `member_public_identity` so reviewers who aren't officers (GD leads) never receive emails.

- [ ] **Step 4: Write `GdRequestController.java`**

```java
package org.orgpoints;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;

/** Gladiator Dash requests: members ask; officers with the gd switch and the GD leads review. */
@RestController
@RequestMapping("/api")
public class GdRequestController {
  private final GdRequests requests;
  private final MemberAccess access;

  public GdRequestController(GdRequests requests, MemberAccess access) {
    this.requests = requests;
    this.access = access;
  }

  @PostMapping("/me/gd-requests")
  Object submit(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody GdRequests.NewRequest r) {
    return Map.of("id", requests.submit(access.require(user).id(), r));
  }

  @GetMapping("/me/gd-requests")
  Object mine(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    return requests.mine(access.require(user).id(), semesterId);
  }

  @PostMapping("/me/gd-requests/{id}/withdraw")
  Object withdraw(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    requests.withdraw(access.require(user).id(), id);
    return Map.of("status", "WITHDRAWN");
  }

  /** Same people who record Gladiator Dash (MemberAccess.gd): reading the queue needs the right to decide it. */
  @GetMapping("/gd/requests")
  Object queue(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.gd(user);
    return requests.queue(semesterId);
  }

  @PostMapping("/gd/requests/{id}/decide")
  Object decide(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody GdRequests.Decision d) {
    requests.decide(access.gd(user), id, d);
    return Map.of("status", d.approve() ? "APPROVED" : "DENIED");
  }
}
```

Check `SecurityConfig` (or whatever class lists protected paths): if it restricts `/api/**` patterns by prefix, make sure `/api/gd/**` requires sign-in like `/api/workspace/**`. Alumni are blocked by `AlumniGate`'s allowlist, so `/api/gd/**` and `/api/me/gd-requests` must not be on it.

- [ ] **Step 5: Run `GdRequestsTest`**

Expected: all PASS.

- [ ] **Step 6: Commit** ("Add Gladiator Dash requests: submit, withdraw, review")

---

### Task 4: Point requests refuse Gladiator Dash and Blitz events

**Files:** Modify `PointRequestService.java` (EVENT branch of `submit`); test in `GdRequestsTest.java`.

- [ ] **Step 1: Failing test**

```java
  @Test void pointRequestsSendGladiatorDashEventsToTheGdCard() {
    UUID tabling = event("Gladiator Dash");
    var pr = database.bean(PointRequestService.class);
    var ex = assertThrows(ApiException.class, () -> pr.submit(alex.id(),
        new PointRequestService.NewRequest(semester, "EVENT", tabling, null, null, null, "I was at the table", null)));
    assertEquals("POINT_REQUEST", ex.code);
    assertTrue(ex.getMessage().contains("Gladiator Dash card"));
  }
```

- [ ] **Step 2: Run** — expected FAIL (the request is accepted).

- [ ] **Step 3: Implement.** In the EVENT branch, add `category` to the select and refuse after the CALENDAR check:

```java
      var rows = db.queryForList("SELECT semester_id, opens_at, closes_at, closed, closed_at, kind, category FROM events WHERE id = ?", r.eventId());
      …
      if ("CALENDAR".equals(e.get("kind"))) throw conflict("That event is on the calendar only and has no points.");
      if ("Gladiator Dash".equals(e.get("category")) || "Sponsorship Blitz".equals(e.get("category"))) {
        throw conflict("Gladiator Dash and Blitz events don't earn points. Ask for credit on the Gladiator Dash card in Progress.");
      }
```

If `ApiException` keeps the message in a field rather than `getMessage()`, assert on that field instead (look at `ApiException.java`).

- [ ] **Step 4: Run `GdRequestsTest` and `PolicyDatabaseTest`** — PASS.

- [ ] **Step 5: Commit** ("Point requests send Gladiator Dash events to the GD card")

---

### Task 5: Absences go to the event's area

**Files:**
- Modify: `Positions.java`, `MemberAccess.java`, `AbsenceController.java`, `AbsenceService.java`
- Create: `backend/src/test/java/org/orgpoints/AbsenceRoutingTest.java`

Rule (spec decision 16): `requests_all` decides every absence. Otherwise a Service, Brotherhood or Leadership event needs that area's `requests_…` switch; Gladiator Dash and Blitz events need `gd`; an event with no type goes to `requests_all` only.

- [ ] **Step 1: Failing test**

```java
package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.*;

/** Phase 3, decision 16: excused absences are decided by the event's area, plus President and VP. */
class AbsenceRoutingTest {
  static TestDatabase database;
  UUID semester;
  MemberAccess.Member president, service, social, alex;
  static final Instant OPEN = Instant.parse("2026-11-20T17:00:00Z"), CLOSE = Instant.parse("2026-11-20T19:00:00Z");

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officerIn("Ada Admin", "admin");
    president = officerIn("Pres Officer", "president");
    service = officerIn("Sam Service", "service");
    social = officerIn("Sol Social", "social");
    alex = database.member("Alex Member", "member");
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private UUID absenceFor(String type) {
    UUID event = database.bean(EventService.class).create(president,
        new EventService.CreateEvent("E " + UUID.randomUUID(), semester, type, type == null || type.contains(" ") ? 0 : 1, OPEN, CLOSE, null, true, null)).id();
    return database.bean(AbsenceService.class).submit(alex.id(), new AbsenceService.NewRequest(event, "Exam that night"));
  }

  private String code(Runnable r) { return assertThrows(ApiException.class, r::run).code; }

  @Test void eachAbsenceGoesToItsArea() {
    var db = database.db();
    UUID serviceAbsence = absenceFor("Service"), meeting = absenceFor(null), dash = absenceFor("Gladiator Dash"), brotherhood = absenceFor("Brotherhood");
    Positions.requireAbsence(db, service, serviceAbsence);
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireAbsence(db, service, meeting)), "no type: President and VP");
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireAbsence(db, service, brotherhood)));
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireAbsence(db, service, dash)));
    assertEquals("POSITION_LIMIT", code(() -> Positions.requireAbsence(db, social, serviceAbsence)), "Social decides nothing");
    for (UUID a : new UUID[] {serviceAbsence, meeting, dash, brotherhood}) Positions.requireAbsence(db, president, a);
  }

  @Test void theQueueSaysWhichAreaEachAbsenceBelongsTo() {
    absenceFor("Service");
    assertEquals("Service", database.bean(AbsenceService.class).queue(semester).getFirst().get("category"));
  }
}
```

The events are mandatory and on 20 November, after the test clock (10 November), so members may ask to be excused.

- [ ] **Step 2: Run** — expected compile failure (`requireAbsence` missing).

- [ ] **Step 3: Implement**

In `Positions.java`, next to `requirePointRequest`:

```java
  /** May decide requests in this area: requests_all; a point type's own switch; Gladiator Dash and Blitz with gd. */
  static boolean canDecideArea(java.util.Set<String> perms, String category) {
    if (perms.contains("requests_all")) return true;
    if (category == null) return false;
    if (category.equals("Gladiator Dash") || category.equals("Sponsorship Blitz")) return perms.contains("gd");
    return perms.contains("requests_" + category.toLowerCase());
  }

  /** May decide this excused absence: by the event's area (spec decision 16). No type: requests_all only. */
  static void requireAbsence(JdbcTemplate db, MemberAccess.Member member, UUID request) {
    var rows = db.queryForList("SELECT e.category FROM absence_requests r JOIN events e ON e.id = r.event_id WHERE r.id = ?", String.class, request);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Absence request not found.");
    String category = rows.getFirst();
    if (canDecideArea(permissions(db, member), category)) return;
    throw notInPosition(category == null ? "deciding absences for meetings" : "deciding " + category + " absences");
  }
```

Update the descriptions (around line 269):

```java
      Map.entry("requests_all", "decide every point request and excused absence"),
      Map.entry("requests_brotherhood", "decide Brotherhood point requests and absences"),
      Map.entry("requests_service", "decide Service point requests and absences"),
      Map.entry("requests_leadership", "decide Leadership point requests and absences"),
```

Find the `gd` description in the same map and make it "record Gladiator Dash, review GD requests and decide absences for Gladiator Dash events".

In `MemberAccess.java`, beside `checkPointRequest`:

```java
 public void checkAbsence(Member member,UUID request){Positions.requireAbsence(db,member,request);}
```

In `AbsenceController.decide`:

```java
  @PostMapping("/officer/absences/{id}/decide")
  Object decide(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody AbsenceService.Decision d) {
    var officer = access.officer(user);
    access.checkAbsence(officer, id);
    absences.decide(officer.id(), id, d);
    return Map.of("status", d.approve() ? "APPROVED" : "DENIED");
  }
```

In `AbsenceService.COLUMNS` add `e.category`:

```java
  private static final String COLUMNS = """
      r.id, r.event_id, e.title, e.category, e.opens_at, e.closes_at, r.reason, r.status, r.submitted_at,
      r.decided_at, r.decision_note, d.display_name AS decided_by_name""";
```

Update the class Javadoc ("Any officer approves" → "The event's area decides: that chair, or President and VP; GD events, the gd switch").

- [ ] **Step 4: Run `AbsenceRoutingTest`, `PositionPermissionsTest`, `PositionsTest`, `AttendancePolicyTest`**

If `PositionPermissionsTest` asserts the description text, update its expected strings to match. Expected: all PASS.

- [ ] **Step 5: Commit** ("Route excused absences to the event's area")

---

### Task 6: Closing the previous semester without the activity copy

**Files:** Modify `Semesters.java` (`Rollover`, `rollover`), `PolicyController.java` (`RolloverInput`, `rollover`); update `PolicyDatabaseTest.java`; test in `GdRequestsTest.java`.

Today "Also close {previous}" only works when the GD activity copy is ticked (`Semesters.java`: `if (input.closePrevious() && input.copyGdActivitiesFrom() != null)`). The copy checkbox goes away in Task 11, so the previous semester is named on its own.

- [ ] **Step 1: Failing test**

```java
  @Test void closingThePreviousSemesterNoLongerNeedsTheActivityCopy() {
    database.bean(Semesters.class).rollover(president, new Semesters.Rollover("Spring 2027", "2026–2027",
        LocalDate.parse("2027-01-19"), LocalDate.parse("2027-05-10"), null, true, semester));
    assertEquals(true, database.db().queryForObject("SELECT closed FROM semesters WHERE id = ?", Boolean.class, semester));
  }
```

- [ ] **Step 2: Run** — compile failure (Rollover has 6 fields).

- [ ] **Step 3: Implement**

```java
  /**
   * @param copyGdActivitiesFrom copy that semester's old activity list (older clients only), or null
   * @param closePrevious also close the previous semester so it becomes read-only
   * @param previousSemester the semester to close; falls back to copyGdActivitiesFrom for older clients
   */
  public record Rollover(String name, String academicYear, LocalDate startsOn, LocalDate endsOn,
      UUID copyGdActivitiesFrom, boolean closePrevious, UUID previousSemester) {}
```

and at the end of `rollover`:

```java
    UUID previous = input.previousSemester() != null ? input.previousSemester() : input.copyGdActivitiesFrom();
    if (input.closePrevious() && previous != null) setClosed(actor, previous, true);
```

In `PolicyController`, add `UUID previousSemester` as the last field of `RolloverInput` and pass `input.previousSemester()` as the last argument. In `PolicyDatabaseTest` (lines ~273–290) add `, null` as the last argument to each `new Semesters.Rollover(…)`.

- [ ] **Step 4: Run `GdRequestsTest` and `PolicyDatabaseTest`** — PASS.

- [ ] **Step 5: Commit** ("Close the previous semester without copying the GD activity list")

---
### Task 7: Frontend types, calls and permission helpers

**Files:**
- Create: `frontend/src/features/gd/api.ts`
- Modify: `frontend/src/features/progress/api.ts`, `frontend/src/app/session.tsx`, `frontend/src/features/officer/types.ts`

- [ ] **Step 1: Create `features/gd/api.ts`**

```ts
import {api, withQuery} from '@/lib/api';

export type GdKind = 'CALL' | 'BLITZ' | 'ACTIVITY';

/** One Gladiator Dash request, as the member and the reviewers see it. Dates come from the DB: read them with dateOnly. */
export type GdRequest = {
  id: string;
  kind: GdKind;
  happened_on: string;
  contact_name: string | null;
  company: string | null;
  event_id: string | null;
  event_title: string | null;
  other_name: string | null;
  details: string | null;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'WITHDRAWN';
  submitted_at: string;
  decided_at: string | null;
  decision_note: string | null;
  decided_by_name: string | null;
  /** Reviewer queue only. */
  member_name?: string;
};

export type NewGdRequest = {
  semesterId: string;
  kind: GdKind;
  happenedOn?: string | null;
  contactName?: string | null;
  company?: string | null;
  eventId?: string | null;
  otherName?: string | null;
  details?: string | null;
};

export const gdRequestPaths = {
  mine: (semesterId: string) => withQuery('/api/me/gd-requests', {semesterId}),
  queue: (semesterId: string) => withQuery('/api/gd/requests', {semesterId}),
};

export const submitGdRequest = (body: NewGdRequest) => api.post<{id: string}>('/api/me/gd-requests', body);
export const withdrawGdRequest = (id: string) => api.post<unknown>(`/api/me/gd-requests/${id}/withdraw`, {});
export const decideGdRequest = (id: string, approve: boolean, note: string | null) =>
  api.post<unknown>(`/api/gd/requests/${id}/decide`, {approve, note});

/** One line naming a request, for the member's list and the reviewer queue. */
export function gdRequestSummary(r: GdRequest): string {
  if (r.kind === 'CALL') return `Call with ${r.contact_name}${r.company ? ` (${r.company})` : ''}`;
  if (r.kind === 'BLITZ') return `Sponsorship Blitz: ${r.event_title ?? r.other_name}`;
  return `Activity: ${r.event_title ?? r.other_name}`;
}

export const GD_STATUS_LABEL: Record<GdRequest['status'], string> = {
  PENDING: 'Waiting',
  APPROVED: 'Approved',
  DENIED: 'Denied',
  WITHDRAWN: 'Withdrawn',
};
```

- [ ] **Step 2: Update `GdStatus` in `features/progress/api.ts`**

```ts
/** A qualifying activity already done: a Gladiator Dash check-in, an approved off-calendar request, or the old list. */
export type GdDoneActivity = {key: string; name: string; on: string | null; source: 'EVENT' | 'OTHER' | 'LIST'};
/** The old activity list (before December 2026). Only the officer form uses it. */
export type GdActivity = {id: string; name: string; active: boolean; done: boolean};

/** Gladiator Dash checklist. Members ask for credit; reviewers approve. */
export type GdStatus = {
  calls: number;
  callsRequired: number;
  blitz: boolean;
  activitiesDone: number;
  activitiesRequired: number;
  activities: GdDoneActivity[];
  legacyActivities: GdActivity[];
  complete: boolean;
};
```

- [ ] **Step 3: Add the helpers to `permissionChecks` in `app/session.tsx`**

```ts
  /** Same rule as the server (Positions.canDecideArea): decides requests and absences in this area. */
  const canDecideArea = (category: string | null | undefined) => {
    if (can('requests_all')) return true;
    if (!category) return false;
    if (category === 'Gladiator Dash' || category === 'Sponsorship Blitz') return can('gd');
    return perms.includes('requests_' + category.toLowerCase());
  };
  const canReviewGd = can('gd') || (member.responsibilities ?? []).some((r) => r === 'gd_marketing' || r === 'gd_logistics');
  return {
    …existing entries…,
    canDecideArea,
    /** Reviews Gladiator Dash requests (server: MemberAccess.gd): the gd switch, or the GD Marketing or Logistics role. */
    canReviewGd,
  };
```

- [ ] **Step 4: Add `category: string | null;` to `AbsenceRow` in `features/officer/types.ts`** (after `title`).

- [ ] **Step 5: Typecheck**

Run: `npx tsc -b` (then delete `tsconfig.tsbuildinfo`). Expected: errors only where `gd.activities[…].done`/`.active`/`.id` is used (`Standing.tsx`, `GdSheet.tsx`). Those are fixed in Task 8. Don't commit yet.

---

### Task 8: The member's Gladiator Dash card

**Files:**
- Create: `frontend/src/features/gd/GdRequestSheet.tsx`, `frontend/src/features/gd/GdOwnRows.tsx`
- Modify: `features/progress/Standing.tsx`, `features/officer/GdSheet.tsx`, `features/events/PointRequests.tsx`, `styles/screens.css`
- Test: `frontend/e2e/gd-requests.spec.ts`, `frontend/e2e/support/demo.ts`

- [ ] **Step 1: Mock data in `e2e/support/demo.ts`**

Replace the `gd` constant (line ~20) with the new shape, and add the two new paths to `demoData`:

```ts
const gd = {calls: 3, callsRequired: 5, blitz: false, activitiesDone: 1, activitiesRequired: 3, complete: false,
  activities: [{key: 'e-gd1', name: 'Tabling at the MSC', on: '2026-11-03', source: 'EVENT'}], legacyActivities: []};
```

In the member section of `demoData`:

```ts
    '/api/me/gd-requests': [
      {id: 'g1', kind: 'CALL', happened_on: '2026-11-05', contact_name: 'Jane Doe', company: 'Acme', event_id: null, event_title: null,
        other_name: null, details: 'Talked for ten minutes about a table.', status: 'PENDING', submitted_at: daysAgo(2), decided_at: null,
        decision_note: null, decided_by_name: null},
      {id: 'g2', kind: 'CALL', happened_on: '2026-11-01', contact_name: 'John Roe', company: null, event_id: null, event_title: null,
        other_name: null, details: 'He said to call back in spring.', status: 'DENIED', submitted_at: daysAgo(6), decided_at: daysAgo(5),
        decision_note: 'Please add who you spoke to.', decided_by_name: 'Pres Officer'},
    ],
```

In the officer section:

```ts
    '/api/gd/requests': [
      {id: 'g3', kind: 'BLITZ', happened_on: '2026-11-04', contact_name: null, company: null, event_id: null, event_title: null,
        other_name: 'Northgate shops', details: 'We visited six shops on Northgate and two agreed to sponsor a water station. '.repeat(3),
        status: 'PENDING', submitted_at: daysAgo(1), decided_at: null, decision_note: null, decided_by_name: null, member_name: 'Alex Member'},
    ],
```

Add two events to the member events list in `demoData` (use the existing `ev` helper and the same shape as its neighbours): `ev('gd1', 'Tabling at the MSC', daysAgo(5), 'ATTENDED', {category: 'Gladiator Dash', points: 0})` and `ev('gd2', 'Kyle Field cleanup', daysAgo(3), 'NOT_ATTENDED', {category: 'Gladiator Dash', points: 0})`, plus `ev('bz1', 'Downtown Blitz run', daysAgo(4), 'NOT_ATTENDED', {category: 'Sponsorship Blitz', points: 0})`. If the extra events break counts asserted in other specs, give these three their own `overrides` in `gd-requests.spec.ts` instead.

- [ ] **Step 2: Write the failing browser test `e2e/gd-requests.spec.ts`**

```ts
import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// Phase 3 (spec decisions 8–12): the GD card has three rows, each with its own request and the member's requests.
test('a member logs a call and sees their requests on the card', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role: 'member', onWrite: (path, body) => { writes.push({path, body}); return {id: 'new'}; }});
  await page.goto('/progress');
  const card = page.getByRole('region', {name: 'Gladiator Dash'});
  await expect(card.getByText('Calls · 3 of 5')).toBeVisible();
  await expect(card.getByText('Waiting')).toBeVisible();
  await expect(card.getByText('Please add who you spoke to.')).toBeVisible();

  await card.getByRole('button', {name: 'Log a call'}).click();
  const sheet = page.getByRole('dialog', {name: 'Log a call'});
  await sheet.getByLabel('Who did you call?').fill('Pat Lee');
  await sheet.getByLabel('Company').fill('Lee Hardware');
  await sheet.getByLabel('When').fill('2026-11-06');
  await sheet.getByLabel('How did it go?').fill('Good call, they want to sponsor a table.');
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect(sheet).toHaveCount(0);
  expect(writes[0]).toEqual({path: '/api/me/gd-requests', body: expect.objectContaining({kind: 'CALL', contactName: 'Pat Lee', company: 'Lee Hardware', happenedOn: '2026-11-06'})});
  await expectNoSidewaysScroll(page);
});

test('Blitz notes show a counter and need 150 characters', async ({page}) => {
  await mockApi(page, {role: 'member', onWrite: () => ({id: 'new'})});
  await page.goto('/progress');
  await page.getByRole('region', {name: 'Gladiator Dash'}).getByRole('button', {name: 'Request Sponsorship Blitz credit'}).click();
  const sheet = page.getByRole('dialog', {name: 'Sponsorship Blitz'});
  await sheet.getByLabel('Which run?').selectOption({label: 'Downtown Blitz run'});
  await sheet.getByLabel('Notes on the run').fill('Too short');
  await expect(sheet.getByText('9 / 2000 · at least 150')).toBeVisible();
  await expect(sheet.getByRole('button', {name: 'Send request'})).toBeDisabled();
  await sheet.getByLabel('Notes on the run').fill('x'.repeat(150));
  await expect(sheet.getByRole('button', {name: 'Send request'})).toBeEnabled();
});

test('an activity request offers Gladiator Dash events or one not on the calendar', async ({page}) => {
  const bodies: unknown[] = [];
  await mockApi(page, {role: 'member', onWrite: (_path, body) => { bodies.push(body); return {id: 'new'}; }});
  await page.goto('/progress');
  await page.getByRole('region', {name: 'Gladiator Dash'}).getByRole('button', {name: 'Request a qualifying activity'}).click();
  const sheet = page.getByRole('dialog', {name: 'Qualifying activity'});
  const which = sheet.getByLabel('Which event?');
  await expect(which.getByRole('option', {name: /Kyle Field cleanup/})).toHaveCount(1);
  await expect(which.getByRole('option', {name: /Tabling at the MSC/})).toHaveCount(0); // already checked in
  await which.selectOption({label: 'Not on the calendar'});
  await sheet.getByLabel('Event name').fill('Car wash at Kyle Field');
  await sheet.getByLabel('Date').fill('2026-11-06');
  await sheet.getByRole('button', {name: 'Send request'}).click();
  expect(bodies[0]).toEqual(expect.objectContaining({kind: 'ACTIVITY', eventId: null, otherName: 'Car wash at Kyle Field', happenedOn: '2026-11-06'}));
});

test('a waiting request can be withdrawn', async ({page}) => {
  const paths: string[] = [];
  await mockApi(page, {role: 'member', onWrite: (path) => { paths.push(path); return {status: 'WITHDRAWN'}; }});
  await page.goto('/progress');
  await page.getByRole('region', {name: 'Gladiator Dash'}).getByRole('button', {name: 'Withdraw Call with Jane Doe (Acme)'}).click();
  expect(paths).toContain('/api/me/gd-requests/g1/withdraw');
});
```

- [ ] **Step 3: Run it** — expected FAIL (no "Log a call" button).

- [ ] **Step 4: Create `features/gd/GdRequestSheet.tsx`**

```tsx
import {useState, type FormEvent} from 'react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {eventPaths, type MemberEvent} from '@/features/events/api';
import {submitGdRequest, type GdKind, type NewGdRequest} from '@/features/gd/api';
import {shortDate, todayCentral} from '@/lib/format';
import {useLiveQuery} from '@/lib/useLiveQuery';

const TITLES: Record<GdKind, string> = {CALL: 'Log a call', BLITZ: 'Sponsorship Blitz', ACTIVITY: 'Qualifying activity'};
const DESCRIPTIONS: Record<GdKind, string> = {
  CALL: 'One call per request. A Gladiator Dash reviewer approves it and your calls go up by one.',
  BLITZ: 'Tell the reviewers about your run. They mark the Blitz done once they approve.',
  ACTIVITY: 'Checked in at the event? It already counts. Ask here for a missed check-in or an event not on the calendar.',
};
const OTHER = 'other';

/** The three Gladiator Dash request forms (spec Phase 3). Limits match the server: GdRequests.submit. */
export function GdRequestSheet({kind, semester, onClose, onSent}: {kind: GdKind; semester: string; onClose: () => void; onSent: () => void}) {
  const toast = useToast();
  const events = useLiveQuery<{events: MemberEvent[]}>(kind === 'CALL' ? null : eventPaths.list(semester));
  const [choice, setChoice] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = todayCentral();
  const now = Date.now();
  const type = kind === 'BLITZ' ? 'Sponsorship Blitz' : 'Gladiator Dash';
  const choices = (events.data?.events ?? []).filter(
    (e) => e.category === type && new Date(e.opens_at).getTime() <= now && (kind === 'BLITZ' || e.status !== 'ATTENDED'),
  );
  const tooShort = kind === 'BLITZ' && notes.trim().length < 150;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (name: string) => ((f.get(name) as string | null) ?? '').trim() || null;
    const picked = choice && choice !== OTHER ? choice : null;
    const body: NewGdRequest =
      kind === 'CALL'
        ? {semesterId: semester, kind, contactName: text('contactName'), company: text('company'), happenedOn: text('happenedOn'), details: text('details')}
        : kind === 'BLITZ'
          ? {semesterId: semester, kind, happenedOn: text('happenedOn'), eventId: picked, otherName: picked ? null : text('otherName'), details: notes.trim()}
          : {semesterId: semester, kind, eventId: picked, otherName: picked ? null : text('otherName'), happenedOn: picked ? null : text('happenedOn')};
    setBusy(true);
    setError('');
    try {
      await submitGdRequest(body);
      toast.success('Request sent. A Gladiator Dash reviewer will look at it.');
      onSent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={TITLES[kind]} description={DESCRIPTIONS[kind]}>
      <form className="form-stack" onSubmit={submit}>
        {kind === 'CALL' && (
          <>
            <Field label="Who did you call?">
              <input name="contactName" required maxLength={120} autoComplete="off" />
            </Field>
            <Field label="Company" optional>
              <input name="company" maxLength={120} autoComplete="off" />
            </Field>
            <Field label="When">
              <input name="happenedOn" type="date" required max={today} />
            </Field>
            <Field label="How did it go?" hint="20 to 1000 characters.">
              <textarea name="details" required minLength={20} maxLength={1000} rows={4} />
            </Field>
          </>
        )}
        {kind === 'BLITZ' && (
          <>
            <Field label="When did you go?">
              <input name="happenedOn" type="date" required max={today} />
            </Field>
            <Field label="Which run?">
              <select value={choice} onChange={(e) => setChoice(e.target.value)} required>
                <option value="" disabled>Choose a run</option>
                {choices.map((e) => (
                  <option key={e.id} value={e.id}>{e.title}</option>
                ))}
                <option value={OTHER}>Other run or companies</option>
              </select>
            </Field>
            {choice === OTHER && (
              <Field label="Run or companies">
                <input name="otherName" required maxLength={120} />
              </Field>
            )}
            <Field label="Notes on the run" hint={`${notes.length} / 2000 · at least 150`}>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} required minLength={150} maxLength={2000} rows={6} />
            </Field>
          </>
        )}
        {kind === 'ACTIVITY' && (
          <>
            <Field label="Which event?">
              <select value={choice} onChange={(e) => setChoice(e.target.value)} required>
                <option value="" disabled>Choose an event</option>
                {choices.map((e) => (
                  <option key={e.id} value={e.id}>{e.title} · {shortDate(e.opens_at)}</option>
                ))}
                <option value={OTHER}>Not on the calendar</option>
              </select>
            </Field>
            {choice === OTHER && (
              <>
                <Field label="Event name">
                  <input name="otherName" required maxLength={120} />
                </Field>
                <Field label="Date">
                  <input name="happenedOn" type="date" required max={today} />
                </Field>
              </>
            )}
          </>
        )}
        {events.error && <ErrorMessage message={events.error} />}
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || tooShort}>{busy ? 'Sending…' : 'Send request'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
```

Check `MemberEvent` has `status` with an `'ATTENDED'` value (it's used in `PointRequests.tsx` as `'MISSED' | 'NOT_ATTENDED' | 'EXCUSED'`); use whatever value means "checked in". The `Field` `hint` text is announced with the input, so the counter is read out.

- [ ] **Step 5: Create `features/gd/GdOwnRows.tsx`**

```tsx
import {useState, type ReactNode} from 'react';
import {Check, CircleDashed} from 'lucide-react';
import {useSession} from '@/app/session';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {GD_STATUS_LABEL, gdRequestPaths, gdRequestSummary, withdrawGdRequest, type GdKind, type GdRequest} from '@/features/gd/api';
import {GdRequestSheet} from '@/features/gd/GdRequestSheet';
import type {GdStatus} from '@/features/progress/api';
import {calendarDay, dateOnly} from '@/lib/format';
import {useLiveQuery} from '@/lib/useLiveQuery';

const TONE = {PENDING: 'warning', APPROVED: 'success', DENIED: 'danger', WITHDRAWN: 'neutral'} as const;

function MyGdRequests({rows, onChange}: {rows: GdRequest[]; onChange: () => void}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  async function withdraw(r: GdRequest) {
    setBusy(r.id);
    try {
      await withdrawGdRequest(r.id);
      toast.success('Request withdrawn');
      onChange();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return (
    <ul className="gd-request-list">
      {rows.map((r) => (
        <li key={r.id}>
          <span>
            <Badge tone={TONE[r.status]}>{GD_STATUS_LABEL[r.status]}</Badge> {gdRequestSummary(r)}, {calendarDay(dateOnly(r.happened_on))}
            {r.status === 'DENIED' && r.decision_note && <span className="muted small"> · {r.decision_note}</span>}
          </span>
          {r.status === 'PENDING' && (
            <Button variant="ghost" disabled={busy === r.id} onClick={() => withdraw(r)}>
              Withdraw<span className="sr-only"> {gdRequestSummary(r)}</span>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function GdRow({done, title, detail, action, requests, onChange}: {
  done: boolean; title: string; detail?: ReactNode; action?: ReactNode; requests: GdRequest[]; onChange: () => void;
}) {
  return (
    <li className={done ? 'check-row gd-row done' : 'check-row gd-row'}>
      <span className="check-mark" aria-hidden="true">{done ? <Check size={15} /> : <CircleDashed size={15} />}</span>
      <span className="check-text">
        <strong>{title}</strong>
        <span className="sr-only">{done ? 'Done' : 'Not done yet'}</span>
        {detail && <span className="muted small">{detail}</span>}
        {requests.length > 0 && <MyGdRequests rows={requests} onChange={onChange} />}
      </span>
      {action && <span className="gd-row-action">{action}</span>}
    </li>
  );
}

/** The member's own Gladiator Dash rows: progress, a request button each, and their requests (spec decision 8). */
export function GdOwnRows({gd}: {gd: GdStatus}) {
  const {semester, semesterClosed} = useSession();
  const mine = useLiveQuery<GdRequest[]>(semester ? gdRequestPaths.mine(semester) : null);
  const [form, setForm] = useState<GdKind | null>(null);
  const rows = (Array.isArray(mine.data) ? mine.data : []).filter((r) => r.status !== 'WITHDRAWN');
  const of = (kind: GdKind) => rows.filter((r) => r.kind === kind);
  const ask = (kind: GdKind, label: ReactNode) =>
    semesterClosed ? undefined : <Button variant="outline" onClick={() => setForm(kind)}>{label}</Button>;
  const doneNames = gd.activities.map((a) => a.name);
  return (
    <>
      <ul className="check-list">
        <GdRow
          done={gd.calls >= gd.callsRequired}
          title={`Calls · ${gd.calls} of ${gd.callsRequired}`}
          action={ask('CALL', 'Log a call')}
          requests={of('CALL')}
          onChange={mine.refresh}
        />
        <GdRow
          done={gd.blitz}
          title={`Sponsorship Blitz · ${gd.blitz ? 'done' : 'not yet'}`}
          action={gd.blitz ? undefined : ask('BLITZ', <>Request<span className="sr-only"> Sponsorship Blitz credit</span></>)}
          requests={of('BLITZ')}
          onChange={mine.refresh}
        />
        <GdRow
          done={gd.activitiesDone >= gd.activitiesRequired}
          title={`Qualifying activities · ${gd.activitiesDone} of ${gd.activitiesRequired}`}
          detail={doneNames.length > 0 ? `Done: ${doneNames.join(', ')}.` : 'Check in at a Gladiator Dash event and it counts.'}
          action={ask('ACTIVITY', <>Request<span className="sr-only"> a qualifying activity</span></>)}
          requests={of('ACTIVITY')}
          onChange={mine.refresh}
        />
      </ul>
      {mine.error && <ErrorMessage message={mine.error} />}
      {form && semester && (
        <GdRequestSheet kind={form} semester={semester} onClose={() => setForm(null)} onSent={() => { setForm(null); mine.refresh(); }} />
      )}
    </>
  );
}
```

The sr-only "Done"/"Not done yet" sits inside `check-text`, right after the title, so a screen reader hears it with the row and not after the button.

- [ ] **Step 6: Change `GladiatorDashCard` in `features/progress/Standing.tsx`**

- Remove the `card-open` button, the `open` state and the details `Sheet` (rows now hold their own buttons; a whole-card button around them would nest controls).
- Replace the `own ? <p className="gd-summary">…</p> : <ul className="check-list">…</ul>` block with:

```tsx
      {own ? (
        <GdOwnRows gd={gd} />
      ) : (
        <ul className="check-list">
          <CheckRow
            done={gd.calls >= gd.callsRequired}
            title={`Calls: ${gd.calls} of ${gd.callsRequired}`}
            detail={callsLeft === 0 ? 'All calls made.' : `${callsLeft} more ${callsLeft === 1 ? 'call' : 'calls'} to go.`}
          />
          <CheckRow done={gd.blitz} title="Sponsorship Blitz" detail={gd.blitz ? 'Completed.' : 'Not completed yet.'} />
          <CheckRow
            done={gd.activitiesDone >= gd.activitiesRequired}
            title={`Qualifying activities: ${gd.activitiesDone} of ${gd.activitiesRequired}`}
            detail={doneNames.length > 0 ? <>Done: {doneNames.join(', ')}.</> : 'None yet.'}
          />
        </ul>
      )}
```

- `doneNames` becomes `gd.activities.map((a) => a.name)`; delete `openNames`, `activitiesLeft`, the `Sheet`, `ChevronRight` and `useState` imports if unused.
- The section class becomes just `'panel gd-card'`. Remove the `gd-card-opens` and `gd-open` rules from `screens.css`.
- Update the component comment: "On Progress each row has its request button and the member's requests; on the officer member page it's read-only with the Update button."

- [ ] **Step 7: Change the old-list fieldset in `features/officer/GdSheet.tsx`**

```tsx
  const [done, setDone] = useState<Set<string>>(() => new Set(gd.legacyActivities.filter((a) => a.done).map((a) => a.id)));
  …
        {gd.legacyActivities.length > 0 && (
          <fieldset className="check-group">
            <legend>Old activity list</legend>
            <p className="muted small">Activities now come from Gladiator Dash check-ins and approved requests. These are from the list used before.</p>
            {gd.legacyActivities.map((a) => (
              <label key={a.id} className="checkbox-label">
                <input type="checkbox" checked={done.has(a.id)} disabled={!a.active && !a.done} onChange={(e) => toggle(a.id, e.target.checked)} />
                {a.name}
                {!a.active && <span className="muted small"> (retired)</span>}
              </label>
            ))}
          </fieldset>
        )}
```

Change the Sheet description to: ``Needs ${gd.callsRequired} calls, the Sponsorship Blitz and ${gd.activitiesRequired} qualifying activities. Approving members' requests updates this for you.``

- [ ] **Step 8: Keep Gladiator Dash events out of Request points (`features/events/PointRequests.tsx`, the filter near line 69)**

Add `&& e.category !== 'Gladiator Dash' && e.category !== 'Sponsorship Blitz'` to the eligible-events filter, and under the event select add:

```tsx
<p className="muted small">Gladiator Dash events: ask on the Gladiator Dash card in Progress.</p>
```

- [ ] **Step 9: Styles in `styles/screens.css`** (next to the existing `.check-row` rules)

```css
/* Phase 3: GD rows carry a request button and the member's requests. */
.gd-row { grid-template-columns: auto 1fr auto; align-items: start; }
.gd-row-action { align-self: center; }
.gd-request-list { list-style: none; margin: 0.4rem 0 0; padding: 0; display: grid; gap: 0.25rem; }
.gd-request-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.25rem 0.5rem; font-size: 0.9rem; }
@media (max-width: 560px) {
  .gd-row { grid-template-columns: auto 1fr; }
  .gd-row-action { grid-column: 2; justify-self: start; }
}
```

Check `.check-row`'s current `display`; if it isn't a grid, set `.gd-row { display: grid; … }`. Buttons keep the kit's 44 px minimum on phones.

- [ ] **Step 10: Typecheck and run the browser test**

`npx tsc -b` → 0 errors. Then `npx playwright test e2e/gd-requests.spec.ts --workers=2 --reporter=line` → 8 passed (4 tests × desktop and phone).

- [ ] **Step 11: Commit** ("Gladiator Dash card: log calls, Blitz and activity requests")

---

### Task 9: Reviewer queue for Gladiator Dash requests

**Files:**
- Create: `frontend/src/features/gd/GdRequestQueue.tsx`
- Modify: `features/me/Workspace.tsx`, `features/officer/SettingsTab.tsx`
- Test: add to `e2e/gd-requests.spec.ts`

- [ ] **Step 1: Failing test** (append)

```ts
test('a GD lead approves and denies from the Workspace', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role: 'member', overrides: {
    '/api/me': {id: 'm', displayName: 'Gina Lead', role: 'member', responsibilities: ['gd_marketing']},
  }, onWrite: (path, body) => { writes.push({path, body}); return {status: 'APPROVED'}; }});
  await page.goto('/me/workspace');
  const queue = page.getByRole('region', {name: 'Gladiator Dash requests'});
  await expect(queue.getByText('Alex Member')).toBeVisible();
  await expect(queue.getByText('Sponsorship Blitz: Northgate shops')).toBeVisible();
  await queue.getByRole('button', {name: 'Deny Alex Member: Sponsorship Blitz: Northgate shops'}).click();
  await queue.getByLabel('Reason for the member').fill('Which shops?');
  await queue.getByRole('button', {name: 'Send denial'}).click();
  expect(writes[0]).toEqual({path: '/api/gd/requests/g3/decide', body: {approve: false, note: 'Which shops?'}});
  await expect(page.getByRole('region', {name: 'Qualifying activities list'})).toHaveCount(0); // the old list editor is gone
});
```

Use the Workspace's real route (check `Screen` in `App.tsx`; it may be `/workspace`). If `/api/me/workspace` in `demo.ts` doesn't return `gd: true` for this member, add an override `'/api/me/workspace': {gd: true}` with whatever other fields the page needs.

- [ ] **Step 2: Run** — expected FAIL.

- [ ] **Step 3: Create `features/gd/GdRequestQueue.tsx`**

```tsx
import {useState} from 'react';
import {Inbox} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Badge, EmptyState, Field, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {GD_STATUS_LABEL, decideGdRequest, gdRequestSummary, type GdRequest} from '@/features/gd/api';
import {calendarDay, dateOnly, relativeTime} from '@/lib/format';

/** Gladiator Dash requests to review: waiting first, then the last 30 days. Officers (gd switch) and the GD leads. */
export function GdRequestQueue({rows, error, refresh}: {rows: GdRequest[] | null; error: string; refresh: () => void}) {
  const toast = useToast();
  const [denying, setDenying] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const pending = (rows ?? []).filter((r) => r.status === 'PENDING');
  const decided = (rows ?? []).filter((r) => r.status !== 'PENDING');

  async function decide(r: GdRequest, approve: boolean) {
    setBusy(true);
    setActionError('');
    try {
      await decideGdRequest(r.id, approve, approve ? null : note);
      toast.success(`${approve ? 'Approved' : 'Denied'}: ${r.member_name}, ${gdRequestSummary(r)}.`);
      setDenying(null);
      setNote('');
      refresh();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const label = (r: GdRequest) => `${r.member_name}: ${gdRequestSummary(r)}`;

  return (
    <section className="panel" aria-labelledby="gd-request-queue">
      <div className="section-heading">
        <h2 id="gd-request-queue">Gladiator Dash requests</h2>
        {pending.length > 0 && <Badge tone="warning">{pending.length} waiting</Badge>}
      </div>
      {error && <ErrorMessage message={error} />}
      {!rows && !error && <SkeletonRows count={3} label="Loading Gladiator Dash requests" />}
      {rows && pending.length === 0 && <EmptyState icon={Inbox} title="Nothing waiting">New calls, Blitz runs and activities show up here.</EmptyState>}
      <ul className="queue-list">
        {pending.map((r) => (
          <li key={r.id} className="queue-item">
            <p><strong>{r.member_name}</strong> · {gdRequestSummary(r)} · {calendarDay(dateOnly(r.happened_on))}</p>
            {r.details && <p className="queue-detail">{r.details}</p>}
            <p className="muted small">Sent {relativeTime(r.submitted_at)}</p>
            {denying === r.id ? (
              <div className="form-stack">
                <Field label="Reason for the member">
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} required />
                </Field>
                <span className="button-row">
                  <Button variant="outline" onClick={() => { setDenying(null); setNote(''); }}>Cancel</Button>
                  <Button disabled={busy || !note.trim()} onClick={() => decide(r, false)}>Send denial</Button>
                </span>
              </div>
            ) : (
              <span className="button-row">
                <Button disabled={busy} onClick={() => decide(r, true)}>Approve<span className="sr-only"> {label(r)}</span></Button>
                <Button variant="outline" disabled={busy} onClick={() => setDenying(r.id)}>Deny<span className="sr-only"> {label(r)}</span></Button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {actionError && <ErrorMessage message={actionError} />}
      {decided.length > 0 && (
        <>
          <h3>Decided in the last 30 days</h3>
          <ul className="queue-list">
            {decided.map((r) => (
              <li key={r.id} className="queue-item">
                <Badge tone={r.status === 'APPROVED' ? 'success' : 'danger'}>{GD_STATUS_LABEL[r.status]}</Badge> {label(r)}
                {r.decided_by_name && <span className="muted small"> · by {r.decided_by_name}</span>}
                {r.decision_note && <span className="muted small"> · {r.decision_note}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
```

Match the class names (`queue-list`, `queue-item`, `queue-detail`) to the ones `AbsenceQueue.tsx` and `PointRequestQueue.tsx` actually use; copy their markup if it differs so the three queues look alike. Use `aria-labelledby` so the section is a named region.

- [ ] **Step 4: Workspace (`features/me/Workspace.tsx`, `GdWork`)**

Add the queue above the member table and remove `<GdActivities semester={semester} />` and its import:

```tsx
function GdWork({semester}: {semester: string}) {
  const live = useLiveQuery<Array<{id: string; display_name: string; gd: GdStatus}>>(withQuery('/api/workspace/gd', {semesterId: semester}));
  const queue = useLiveQuery<GdRequest[]>(gdRequestPaths.queue(semester));
  …
  return (
    <>
      <GdRequestQueue
        rows={Array.isArray(queue.data) ? queue.data : null}
        error={queue.error}
        refresh={() => { queue.refresh(); live.refresh(); }}
      />
      <Section title="Gladiator Dash">…unchanged table…</Section>
      {open && <GdSheet …unchanged… />}
    </>
  );
}
```

- [ ] **Step 5: Settings (`features/officer/SettingsTab.tsx`)**

Delete the `GdActivities` component and the line `{settings && <GdActivities semester={semester} />}`. Remove `addGdActivity`, `setGdActivityActive` and `gdPaths.activities` from `features/officer/api.ts` only if nothing else imports them (grep first). The server routes stay for now so an older open tab doesn't break.

- [ ] **Step 6: Typecheck and run `gd-requests.spec.ts`** — 0 type errors; 10 passed.

- [ ] **Step 7: Commit** ("Review Gladiator Dash requests in the Workspace; retire the activity list editor")

---

### Task 10: Requests by area in the Officer Portal

**Files:**
- Create: `frontend/src/features/officer/requests.ts`, `frontend/src/features/officer/RequestsScreen.tsx`
- Modify: `features/officer/OfficerPortal.tsx`, `features/officer/waiting.ts`, `features/officer/AbsenceQueue.tsx`, `features/officer/PointRequestQueue.tsx`
- Test: `frontend/e2e/requests-by-area.spec.ts`

- [ ] **Step 1: Failing test `e2e/requests-by-area.spec.ts`**

```ts
import {test, expect} from '@playwright/test';
import {daysAgo, mockApi} from './support/demo';

// Phase 3 (spec decisions 13–16): tabs by area with waiting counts; officers see only the areas they decide.
const absence = (id: string, title: string, category: string | null) => ({id, title, category, opens_at: daysAgo(5), reason: 'Exam',
  status: 'PENDING', submitted_at: daysAgo(4), decided_at: null, decision_note: null, decided_by_name: null,
  member_name: 'Alex Member', member_email: 'alex@example.com', attended: false});
const overrides = {
  '/api/officer/absences': [absence('a1', 'Food Bank', 'Service'), absence('a2', 'Chapter Meeting', null), absence('a3', 'Brotherhood Night', 'Brotherhood')],
};
const serviceChair = {id: 'm', displayName: 'Sam Service', role: 'officer', positions: ['service'], permissions: ['events_service', 'requests_service'], adminExists: true};

test('President sees every area with counts', async ({page}) => {
  await mockApi(page, {overrides});
  await page.goto('/officer/requests');
  const tabs = page.getByRole('navigation', {name: 'Request areas'});
  for (const name of ['All', 'Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Absences']) {
    await expect(tabs.getByRole('link', {name: new RegExp('^' + name)})).toBeVisible();
  }
  await tabs.getByRole('link', {name: /^Absences/}).click();
  await expect(page).toHaveURL(/\/officer\/requests\/absences$/);
  await expect(page.getByText('Chapter Meeting')).toBeVisible();
});

test('a Service chair sees Service and its absences only', async ({page}) => {
  await mockApi(page, {overrides: {...overrides, '/api/me': serviceChair}});
  await page.goto('/officer/requests/absences');
  const tabs = page.getByRole('navigation', {name: 'Request areas'});
  await expect(tabs.getByRole('link')).toHaveText([/^All/, /^Service/, /^Absences/]);
  await expect(page.getByText('Food Bank')).toBeVisible();
  await expect(page.getByText('Chapter Meeting')).toHaveCount(0);
  await expect(page.getByText('Brotherhood Night')).toHaveCount(0);
});

test('Social has no request tabs', async ({page}) => {
  await mockApi(page, {overrides: {...overrides,
    '/api/me': {id: 'm', displayName: 'Sol Social', role: 'officer', positions: ['social'], permissions: ['posts'], adminExists: true}}});
  await page.goto('/officer/requests');
  await expect(page.getByRole('link', {name: /^Requests/})).toHaveCount(0);
  await expect(page.getByRole('heading', {name: 'Officer Portal'})).toBeVisible(); // falls back to Overview
});

test('the old Absences address still works', async ({page}) => {
  await mockApi(page, {overrides});
  await page.goto('/officer/absences');
  await expect(page).toHaveURL(/\/officer\/requests\/absences$/);
});
```

- [ ] **Step 2: Run** — expected FAIL.

- [ ] **Step 3: Create `features/officer/requests.ts`**

```ts
import type {PermissionChecks} from '@/app/session';
import {officerPaths, type AbsenceRow} from '@/features/officer/api';
import type {QueueRequest} from '@/features/officer/PointRequestQueue';
import {gdRequestPaths, type GdRequest} from '@/features/gd/api';
import {useLiveQuery} from '@/lib/useLiveQuery';

export type RequestArea = 'all' | 'service' | 'brotherhood' | 'leadership' | 'gd' | 'absences';
export const AREA_LABELS: Record<RequestArea, string> = {
  all: 'All', service: 'Service', brotherhood: 'Brotherhood', leadership: 'Leadership', gd: 'Gladiator Dash', absences: 'Absences',
};
export const POINT_AREAS = {service: 'Service', brotherhood: 'Brotherhood', leadership: 'Leadership'} as const;
export const isGdCategory = (c: string | null | undefined) => c === 'Gladiator Dash' || c === 'Sponsorship Blitz';

/** The tabs this officer sees (spec decision 13). Empty means they decide nothing, e.g. Social. */
export function visibleAreas(perms: PermissionChecks): RequestArea[] {
  const areas: RequestArea[] = [];
  for (const [area, category] of Object.entries(POINT_AREAS)) if (perms.canDecide(category)) areas.push(area as RequestArea);
  if (perms.canReviewGd) areas.push('gd');
  if (perms.can('requests_all') || perms.can('gd') || areas.some((a) => a in POINT_AREAS)) areas.push('absences');
  return areas.length > 0 ? ['all', ...areas] : [];
}

const list = <T,>(data: unknown): T[] | null => (Array.isArray(data) ? (data as T[]) : null);
const waiting = (rows: Array<{status: string}> | null) => (rows ?? []).filter((r) => r.status === 'PENDING').length;

/** The three queues, trimmed to what this officer may decide, with waiting counts per area. */
export function useRequestQueues(semester: string | null, perms: PermissionChecks, officer: boolean) {
  const areas = visibleAreas(perms);
  const on = officer && !!semester && areas.length > 0;
  const points = useLiveQuery<QueueRequest[]>(on ? officerPaths.pointRequests(semester!) : null);
  const absences = useLiveQuery<AbsenceRow[]>(on && areas.includes('absences') ? officerPaths.absences(semester!) : null);
  const gd = useLiveQuery<GdRequest[]>(on && perms.canReviewGd ? gdRequestPaths.queue(semester!) : null);
  const pointRows = list<QueueRequest>(points.data)?.filter((r) => perms.canDecide(r.category)) ?? null;
  const absenceRows = list<AbsenceRow>(absences.data)?.filter((r) => perms.canDecideArea(r.category)) ?? null;
  const gdRows = list<GdRequest>(gd.data);
  const inArea = (category: string) => (pointRows ?? []).filter((r) => r.category === category);
  const counts: Record<RequestArea, number> = {
    service: waiting(inArea('Service')),
    brotherhood: waiting(inArea('Brotherhood')),
    leadership: waiting(inArea('Leadership')),
    gd: waiting(gdRows) + waiting((pointRows ?? []).filter((r) => isGdCategory(r.category))),
    absences: waiting(absenceRows),
    all: waiting(pointRows) + waiting(gdRows) + waiting(absenceRows),
  };
  return {areas, points, absences, gd, pointRows, absenceRows, gdRows, counts};
}
export type RequestQueues = ReturnType<typeof useRequestQueues>;
```

- [ ] **Step 4: Give the two existing queues an optional title**

In `PointRequestQueue.tsx` add `title = 'Point requests'` to the props and render `<h2 id="request-queue">{title}</h2>`; in `AbsenceQueue.tsx` add `title = 'Excused absence requests'` the same way. In `PointRequestQueue`, the "locked" branch (`!perms.canDecide(r.category)`) can stay; rows arriving here are already decidable.

- [ ] **Step 5: Create `features/officer/RequestsScreen.tsx`**

```tsx
import {TabLinks} from '@/components/kit';
import {AbsenceQueue} from '@/features/officer/AbsenceQueue';
import {PointRequestQueue} from '@/features/officer/PointRequestQueue';
import {AREA_LABELS, POINT_AREAS, isGdCategory, type RequestArea, type RequestQueues} from '@/features/officer/requests';
import {GdRequestQueue} from '@/features/gd/GdRequestQueue';

/** Officer Portal → Requests: one tab per area this officer decides (spec decisions 13–16). */
export function RequestsScreen({area, queues}: {area: RequestArea; queues: RequestQueues}) {
  const {areas, points, absences, gd, pointRows, absenceRows, gdRows, counts} = queues;
  const pointsIn = (keep: (category: string | null) => boolean) => (pointRows ? pointRows.filter((r) => keep(r.category)) : null);
  const refreshAll = () => { points.refresh(); absences.refresh(); gd.refresh(); };
  const showPoints = area === 'all' || area in POINT_AREAS;
  const showGd = (area === 'all' || area === 'gd') && areas.includes('gd');
  const showAbsences = area === 'all' || area === 'absences';
  const gdPointRows = pointsIn(isGdCategory);
  return (
    <>
      <TabLinks
        label="Request areas"
        variant="sub"
        tabs={areas.map((a) => ({to: '/officer/requests/' + a, label: AREA_LABELS[a], active: a === area, count: counts[a]}))}
      />
      {showPoints && (
        <PointRequestQueue
          title={area === 'all' ? 'Point requests' : AREA_LABELS[area] + ' point requests'}
          rows={area === 'all' ? pointRows : pointsIn((c) => c === POINT_AREAS[area as keyof typeof POINT_AREAS])}
          error={points.error}
          refresh={points.refresh}
        />
      )}
      {showGd && <GdRequestQueue rows={gdRows} error={gd.error} refresh={refreshAll} />}
      {area === 'gd' && gdPointRows && gdPointRows.length > 0 && (
        <PointRequestQueue title="Older point requests for Gladiator Dash events" rows={gdPointRows} error={points.error} refresh={points.refresh} />
      )}
      {showAbsences && <AbsenceQueue rows={absenceRows} error={absences.error} refresh={absences.refresh} />}
    </>
  );
}
```

- [ ] **Step 6: Wire it into `OfficerPortal.tsx`**

- `OfficerTab` loses `'absences'`; SECTIONS' Requests entry becomes `{label: 'Requests', screens: [['requests', 'Requests']]}`.
- Replace the two `useLiveQuery` queue loads and the `waiting` map with:

```tsx
  const {canAdmin, perms, isOfficer} = useSession();
  const queues = useRequestQueues(semester, perms, isOfficer);
  const waiting: Partial<Record<OfficerTab, number>> = {requests: queues.counts.all};
```

- Hide Requests when the officer decides nothing:

```tsx
  const hidden: OfficerTab[] = [...(canAdmin ? [] : ADMIN_ONLY), ...(queues.areas.length === 0 ? ['requests' as OfficerTab] : [])];
  const sections = SECTIONS.map((s) => ({...s, screens: s.screens.filter(([id]) => !hidden.includes(id))})).filter((s) => s.screens.length > 0);
  const parts = path.split('/');
  const requested = parts[2] as OfficerTab | 'absences' | undefined;
```

- Redirect the old address once, keeping history clean (`navigate` is the router helper `App.tsx` uses; import it from `@/lib/router`):

```tsx
  useEffect(() => {
    if (requested === 'absences') navigate('/officer/requests/absences', {replace: true, keepScroll: true});
  }, [requested]);
```

- The tab: `const tab: OfficerTab = requested && requested !== 'absences' && ALL_TABS.includes(requested) && !hidden.includes(requested) ? requested : requested === 'absences' && !hidden.includes('requests') ? 'requests' : 'dashboard';`
- The area: `const wanted = (requested === 'absences' ? 'absences' : parts[3]) as RequestArea | undefined; const area: RequestArea = wanted && queues.areas.includes(wanted) ? wanted : 'all';`
- Replace the two queue lines in the JSX with `{tab === 'requests' && <RequestsScreen area={area} queues={queues} />}`.
- Remove the now-unused imports (`AbsenceQueue`, `PointRequestQueue`, `QueueRequest`, `AbsenceRow`, `officerPaths`, `useLiveQuery` if unused).

Hooks (`useRequestQueues`, `useEffect`) must run before the early `return`s for an open event or member.

- [ ] **Step 7: `features/officer/waiting.ts`**

```ts
import {useSession} from '@/app/session';
import {useRequestQueues} from '@/features/officer/requests';

/** How many decisions are waiting for this officer: only areas they decide, plus GD requests they review. 0 for members. */
export function useOfficerWaiting(semester: string | null, officer: boolean): number {
  const {perms} = useSession();
  return useRequestQueues(semester, perms, officer).counts.all;
}
```

Both callers (`Shell` in `App.tsx`, `MorePage.tsx`) already run inside the session provider. `useLiveQuery` shares one fetch per path, so the portal and the shell don't double the requests; check `lib/useLiveQuery.ts` and, if it doesn't, accept the duplicate (three small GETs).

- [ ] **Step 8: Typecheck and run `requests-by-area.spec.ts`** — 0 errors; 8 passed.

- [ ] **Step 9: Commit** ("Officer Requests by area; absences routed to the event's area")

---

### Task 11: Semester form without the activity copy

**Files:** Modify `features/officer/SemesterTab.tsx`; test: the existing semester spec (grep `e2e` for `Carry over`).

- [ ] **Step 1: Update the test that ticks "Carry over"** to expect no such checkbox, and to see `previousSemester` in the body when "Also close" is ticked:

```ts
  expect(body).toEqual(expect.objectContaining({copyGdActivitiesFrom: null, previousSemester: 's', closePrevious: true}));
  await expect(page.getByLabel(/Carry over/)).toHaveCount(0);
```

(Use the spec's existing semester id instead of `'s'` if it differs.)

- [ ] **Step 2: Run it** — FAIL.

- [ ] **Step 3: Implement.** Delete the `copyGd` checkbox label; build the body as:

```ts
        copyGdActivitiesFrom: null,
        previousSemester: semester || null,
        closePrevious: !!semester && f.get('closePrevious') === 'on',
```

Remove the `copy` variable.

- [ ] **Step 4: Run it** — PASS.

- [ ] **Step 5: Commit** ("New semester form: closing the previous one no longer needs the activity copy")

---
### Task 12: Bring the other browser tests up to date, then run everything

**Files:** any spec under `frontend/e2e/` that still uses the old screens.

- [ ] **Step 1: Find them**

```powershell
cd frontend
Select-String -Path e2e\*.ts -Pattern "officer/absences","Point requests","Excused absence","activitiesDone","Qualifying activities","Carry over","gd-open","See what each part means" | Select-Object Path, LineNumber, Line
```

- [ ] **Step 2: Update each hit**

- `/officer/absences` → `/officer/requests/absences`; the sub-tab link "Absences" now lives in the "Request areas" navigation.
- The "Point requests" sub-tab is gone: go to `/officer/requests/service` (or `/all`) and find the `Point requests` / `Service point requests` heading.
- Old GD card tests that opened the details sheet: the card now has three rows with buttons; assert the row titles instead.
- `a11y.spec.ts`: add `/officer/requests/gd` and `/progress` with the GD form open to the scanned pages if the sweep lists pages explicitly.
- `tap-targets.spec.ts`: add `/progress` (GD row buttons and Withdraw) if it lists pages explicitly.

- [ ] **Step 3: Full browser run**

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH='C:\Users\micha\MDD\org-points-tools\browsers'; npx playwright test --workers=2 --reporter=line
```

Expected: 0 failed. If an accessibility sweep times out while both projects run, rerun that file alone (known). Fix real failures before moving on.

- [ ] **Step 4: Full backend run**

```powershell
cd ..\backend; Remove-Item -Recurse -Force target\surefire-reports -ErrorAction SilentlyContinue
& C:\Users\micha\MDD\org-points-tools\apache-maven-3.9.11\bin\mvn.cmd -o -q "-Dmaven.repo.local=C:\Users\micha\MDD\org-points-tools\m2" test "-Dtest=!PhotoProcessorTest,!LeadershipChallengeTest"
```

Total the XML files written by this run only (tests, failures, errors, skipped). Expected: about 230 tests, 0 failures, 2 skipped by design.

- [ ] **Step 5: Production build**

`npm run build` → succeeds (no CSP-breaking inline scripts were added; no CDN).

- [ ] **Step 6: Commit** ("Update browser tests for Requests by area and the GD card")

---

### Task 13: Local database and release notes

- [ ] **Step 1: Apply V39 locally**

The backup from Task 0 must exist and have passed restore-check. Andrew restarts the app (the auto-mode classifier has refused my restarts before), so give him:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\restart.ps1
```

Then check, read-only, in the local container:

```powershell
docker exec org-points-db-1 psql -U orgpoints -d orgpoints -c "SELECT version, success FROM flyway_schema_history ORDER BY installed_rank DESC LIMIT 2;" -c "SELECT count(*) FROM gd_requests;"
```

Expected: V39 `t`, 0 rows. `curl http://localhost:8080/api/health` → `UP`.

- [ ] **Step 2: Write `docs/phase-8-release.md`** in the same shape as `docs/phase-7-release.md`:

  - Title: "Phase 3 of the December plan: requests by area and Gladiator Dash requests (December 2026)".
  - Branch `feature/phase-8-requests-gd`, built from this plan; nothing pushed or deployed.
  - **This phase changes the database (V39).** Back up first (local header `orgpoints`; Supabase header `dbname: postgres`).
  - "What changed" table, one row each: Gladiator Dash card rows; Log a call; Blitz request (150-character notes, counter); Qualifying activity request (GD event or Not on the calendar); check-ins at Gladiator Dash events count automatically; withdraw; GD reviewers (gd switch, GD Marketing, GD Logistics) review in the Officer Portal and in the Workspace; Requests tabs by area with counts; absences go to the event's area (no type → President and VP); Social sees no Requests section; Request points no longer lists Gladiator Dash events; Settings no longer edits an activity list; the New semester form no longer has "Carry over", and "Also close" works on its own.
  - "Database change (V39)": the new table, nothing else changes; old activity completions still count.
  - "Decision for Andrew": old activities stay as they are rather than becoming dated events (see the top of this plan).
  - "Found while building": anything that came up.
  - "Tests run": the real numbers from Task 12 and Step 1, plus "Real phones: not run" and "Signed-in screens: needs Andrew's Google sign-in".

- [ ] **Step 3: Update `docs/PROJECT-PLAN.md`** status line for the December plan: Phase 3 built locally on `feature/phase-8-requests-gd`, not pushed.

- [ ] **Step 4: Commit** ("Phase 3 release notes")

- [ ] **Step 5: Stop.** Don't push, merge or deploy. Show Andrew the release notes and ask.

---

## Self-review (done while writing this plan)

**Spec coverage (Phase 3 section and decisions 8–16):**

| Spec item | Task |
|---|---|
| GD card: three rows, progress, own request button, waiting requests (8) | 8 |
| Call form: name, company optional, date not in future, 20–1000 characters; one call per request (9) | 3 (server), 8 (form) |
| Activities from Gladiator Dash events; form lists them plus Not on the calendar (10) | 2, 3, 8 (old list kept: flagged above) |
| Check-in at a GD event counts automatically (11) | 2 |
| Blitz always a request; date, which run (Blitz event or other), 150–2000 notes with counter (12) | 3, 8 |
| Withdraw like point requests; Waiting / Approved / Denied with note | 3, 8 |
| V39 `gd_requests` with kind, status, decider, note, timestamps | 1 |
| Approval: calls +1, Blitz done, activity completion | 3 |
| Requests tabs All · Service · Brotherhood · Leadership · Gladiator Dash · Absences with counts (13) | 10 |
| Officers see only the tabs they can decide; President and VP see all | 10 |
| GD reviewers: gd switch plus GD Marketing and GD Logistics (14) | 3 (controller uses `access.gd`), 7 (`canReviewGd`), 9 |
| Social, Treasurer, Fundraising: no request tabs unless granted (15) | 10 (`visibleAreas` is empty) |
| Absences routed by area; no area → President and VP (16) | 5, 10 |
| GD tab shows all request fields; approve or deny with a note; audited | 3, 9 |
| At most 10 waiting GD requests | 3 |

Extra work the spec implies: point requests refuse Gladiator Dash events (Task 4) so there's one way to ask; the semester form's close option is decoupled from the removed activity copy (Tasks 6, 11).

**Placeholder scan:** no TBDs. Where the plan says "check", it names the file and the exact thing to compare (class names in the existing queues, the Workspace route, `MemberEvent.status` values) because those are small facts better read than guessed.

**Type consistency:** `GdRequests.NewRequest(semesterId, kind, happenedOn, contactName, company, eventId, otherName, details)` matches the tests and the frontend `NewGdRequest` field names (Jackson maps camelCase). Responses are snake_case (`happened_on`, `event_title`, `member_name`), matching `GdRequest`. `GdStatus.activities` / `legacyActivities` match `GladiatorDash.status`. `Semesters.Rollover` gains `previousSemester` last, matching `RolloverInput` and the tests. `canDecideArea` has the same rule on both sides (`Positions.canDecideArea`, `permissionChecks.canDecideArea`).
