# Phase 1: Combined Progress Page and New Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merge My attendance into Progress (with an attendance strip on the scoreboard), restore the Requirements card,
and switch the phone navigation to Progress · Events · My Group · People · More with a fading top bar.

**Architecture:** The backend's `/api/me/events` summary gains a last-8 bar (with a WAITING state), a semester
percentage and a high-attendance flag; `AttendanceStats` stays a pure function, so most of the logic is unit-tested.
The frontend moves existing pieces rather than rewriting them: today's My attendance page becomes the **My record**
section of Progress, the Events page's attendance card becomes a strip inside the scoreboard, and the shell's tab
list changes. A small scroll hook sets one attribute that the CSS fades on.

**Tech Stack:** Spring Boot 4 (Java 21, JdbcTemplate, Flyway), React 19 + TypeScript + Vite, the project's own router
(`@/lib/router`), `useLiveQuery` polling, Playwright browser tests with `mockApi` (`frontend/e2e/support/demo.ts`).

**Spec:** `docs/superpowers/specs/2026-12-02-progress-events-gd-design.md` (decisions 1–7 and 23–25).

**Ground rules for this repo (read once):**
- Tools live outside the repo in `..\org-points-tools` (JDK, Maven, Playwright browsers).
  - Backend test: `cd backend; mvn -o -q "-Dmaven.repo.local=..\..\org-points-tools\m2" test "-Dtest=<Class>"` (set
    `JAVA_HOME` to `..\..\org-points-tools\jdk-21.0.13+9` and put Maven's `bin` on `PATH` first).
  - Browser test: `cd frontend; $env:PLAYWRIGHT_BROWSERS_PATH="..\..\org-points-tools\browsers"; npx playwright test <spec> --workers=2`.
- Never run `PhotoProcessorTest` or `LeadershipChallengeTest`.
- Never add a Flyway `V14`. This phase needs no migration.
- Commit with `git commit -F <file>` (PowerShell 5.1 breaks quoted messages).
- After `npx tsc -b`, delete `frontend/tsconfig.tsbuildinfo`.
- Ask Andrew before any push.

---

## File structure

| File | Change | Responsibility |
|---|---|---|
| `backend/src/main/java/org/orgpoints/AttendanceStats.java` | Modify | Pure summary maths: streak, last-8 bar, semester percentage |
| `backend/src/main/java/org/orgpoints/MemberEvents.java` | Modify | Marks WAITING events, builds the summary JSON, reads the threshold |
| `backend/src/main/java/org/orgpoints/Settings.java` | Modify | New setting `attendance.high_percent` |
| `backend/src/test/java/org/orgpoints/AttendanceStatsTest.java` | Modify | Unit tests for the new maths |
| `backend/src/test/java/org/orgpoints/AttendanceDatabaseTest.java` | Modify | Wiring + one database test for WAITING and the semester figures |
| `backend/src/test/java/org/orgpoints/PerformanceSmokeTest.java` | Modify | Wiring only |
| `frontend/src/features/events/api.ts` | Modify | `AttendanceSummary` type |
| `frontend/src/features/progress/AttendanceStrip.tsx` | Create | The strip inside the scoreboard |
| `frontend/src/features/progress/ProgressPage.tsx` | Modify | Strip, Requirements card, My record, scroll to `#my-record` |
| `frontend/src/features/progress/Requirements.tsx` | Modify | Plain card, upcoming only |
| `frontend/src/features/events/HistoryPage.tsx` | Modify | Becomes `MyRecord`, a section (no page header) |
| `frontend/src/features/events/EventsPage.tsx` | Modify | Attendance card and "My attendance" button removed |
| `frontend/src/features/officer/waiting.ts` | Create | Officer's waiting-decision count, shared by More and the tab bar |
| `frontend/src/features/me/MorePage.tsx` | Modify | More page: Officer Portal first, then resources |
| `frontend/src/app/App.tsx` | Modify | Tabs, sidebar list, `/attendance` redirect |
| `frontend/src/app/useScrollFade.ts` | Create | Sets `data-topbar="faded"` on scroll down |
| `frontend/src/features/notifications/NotificationCenter.tsx` | Modify | Bell shows the OA logo on phones |
| `frontend/src/styles/screens.css` | Modify | Strip, top bar layout and fade |
| `frontend/e2e/*.spec.ts` (listed in Task 10) | Modify/Create | Updated and new browser tests |
| `docs/phase-6-release.md` | Create | Release notes for Andrew |

---

### Task 1: Attendance maths: last-8 bar, WAITING, semester percentage

**Files:**
- Modify: `backend/src/main/java/org/orgpoints/AttendanceStats.java`
- Test: `backend/src/test/java/org/orgpoints/AttendanceStatsTest.java`

- [ ] **Step 1: Write the failing tests.** In `AttendanceStatsTest.java`, change the constants line and the
  `rateUsesTheLastTenAndIgnoresExcused` test, and add three tests:

```java
  static final String A = "ATTENDED", E = "EXCUSED", M = "MISSED", R = "CREDIT_REMOVED", W = "WAITING", N = "NOT_ATTENDED";

  @Test
  void rateUsesTheLastEightAndIgnoresExcusedAndWaiting() {
    var history = new ArrayList<String>(Collections.nCopies(5, M)); // old misses fall outside the window
    history.addAll(List.of(A, A, A, A, A, E, W, M));
    var s = AttendanceStats.of(history);
    assertEquals(8, s.recent().size());
    assertEquals(List.of(A, A, A, A, A, E, W, M), s.recent());
    assertEquals(83, s.ratePercent(), "5 of 6 countable");
  }

  @Test
  void waitingNeitherBreaksNorExtendsTheStreak() {
    assertEquals(2, AttendanceStats.of(List.of(A, A, W)).streak());
    assertEquals(0, AttendanceStats.of(List.of(A, M, W)).streak());
  }

  @Test
  void semesterPercentCountsEveryHeldEventAndSkipsExcusedAndWaiting() {
    var s = AttendanceStats.semester(List.of(A, A, N, M, E, W, "LATE", R), 80);
    assertEquals(6, s.counted(), "8 held minus 1 excused minus 1 waiting");
    assertEquals(3, s.attended(), "late counts as attended");
    assertEquals(50, s.percent());
    assertFalse(s.high());
    assertTrue(AttendanceStats.semester(List.of(A, A, A, A, M), 80).high(), "80% meets an 80% bar");
  }

  @Test
  void anEmptySemesterHasNoPercentAndIsNotHigh() {
    var s = AttendanceStats.semester(List.of(), 80);
    assertNull(s.percent());
    assertFalse(s.high());
    assertNull(AttendanceStats.semester(List.of(E, W), 80).percent());
  }
```

Delete the old `rateUsesTheLastTenAndIgnoresExcused` test (replaced above).

- [ ] **Step 2: Run it to make sure it fails.**

Run: `mvn -o -q "-Dmaven.repo.local=..\..\org-points-tools\m2" test "-Dtest=AttendanceStatsTest"` (in `backend`)
Expected: compilation FAILS: `cannot find symbol: method recent()` and `method semester(...)`.

- [ ] **Step 3: Implement.** Replace the body of `AttendanceStats.java` (keep the package and imports) with:

```java
/**
 * Attendance summary for one member (mobile plan, December 2026).
 *
 * <ul>
 *   <li>Streak: consecutive ATTENDED mandatory events counting back from the latest. EXCUSED and WAITING events are
 *       skipped (they neither break nor extend it); anything else (MISSED, CREDIT_REMOVED) ends it.</li>
 *   <li>Rate and recent: the last {@value #WINDOW} mandatory events (oldest first) and the share attended,
 *       excluding excused and waiting ones.</li>
 *   <li>Semester: every held event with check-in this semester; late counts as attended; excused and waiting are
 *       left out of the count.</li>
 * </ul>
 */
public final class AttendanceStats {
  private AttendanceStats() {}

  static final int WINDOW = 8;

  public record Summary(int held, int attended, int excused, int unexcused, int streak,
                        Integer ratePercent, List<String> recent) {}

  public record Semester(int counted, int attended, Integer percent, boolean high) {}

  private static boolean skipped(String s) { return s.equals("EXCUSED") || s.equals("WAITING"); }

  private static boolean attended(String s) { return s.equals("ATTENDED") || s.equals("LATE"); }

  public static Summary of(List<String> endedMandatoryOldestFirst) {
    List<String> all = endedMandatoryOldestFirst;
    int attended = 0, excused = 0, unexcused = 0;
    for (String s : all) {
      switch (s) {
        case "ATTENDED" -> attended++;
        case "EXCUSED" -> excused++;
        case "MISSED" -> unexcused++;
        default -> { }
      }
    }
    int streak = 0;
    for (int i = all.size() - 1; i >= 0; i--) {
      String s = all.get(i);
      if (s.equals("ATTENDED")) streak++;
      else if (!skipped(s)) break;
    }
    List<String> recent = List.copyOf(all.subList(Math.max(0, all.size() - WINDOW), all.size()));
    long countable = recent.stream().filter(s -> !skipped(s)).count();
    long attendedRecent = recent.stream().filter(s -> s.equals("ATTENDED")).count();
    Integer rate = countable == 0 ? null : (int) Math.round(100.0 * attendedRecent / countable);
    return new Summary(all.size(), attended, excused, unexcused, streak, rate, recent);
  }

  /** Every held event with check-in this semester (any order). {@code highPercent}: the High attendance bar. */
  public static Semester semester(List<String> endedEvents, int highPercent) {
    int counted = 0, attended = 0;
    for (String s : endedEvents) {
      if (skipped(s)) continue;
      counted++;
      if (attended(s)) attended++;
    }
    Integer percent = counted == 0 ? null : (int) Math.round(100.0 * attended / counted);
    return new Semester(counted, attended, percent, percent != null && percent >= highPercent);
  }
}
```

- [ ] **Step 4: Run the tests to make sure they pass.**

Run: same command as Step 2.
Expected: `AttendanceStatsTest` passes (7 tests).

- [ ] **Step 5: Commit.**

```powershell
git add backend/src/main/java/org/orgpoints/AttendanceStats.java backend/src/test/java/org/orgpoints/AttendanceStatsTest.java
git commit -F $env:TEMP\msg.txt   # "Attendance maths: last 8, waiting, semester percentage"
```

---

### Task 2: High-attendance setting

**Files:**
- Modify: `backend/src/main/java/org/orgpoints/Settings.java`

- [ ] **Step 1: Add the key** next to the other constants (after `STORAGE_LIMIT_MB`):

```java
  public static final String ATTENDANCE_HIGH_PERCENT = "attendance.high_percent";
```

- [ ] **Step 2: Add its definition** to the definitions list, directly before the `STORAGE_LIMIT_MB` entry:

```java
      Definition.choice(ATTENDANCE_HIGH_PERCENT, "Attendance", "High attendance starts at",
          "Members at or above this share of the semester's events see a High attendance badge on Progress. "
              + "Only they see it; nobody is ranked.",
          "80",
          new Option("70", "70% of events"),
          new Option("75", "75% of events"),
          new Option("80", "80% of events"),
          new Option("85", "85% of events"),
          new Option("90", "90% of events")),
```

- [ ] **Step 3: Compile.** Run: `mvn -o -q "-Dmaven.repo.local=..\..\org-points-tools\m2" compile` (in `backend`).
  Expected: no output (success). The Settings tests run in Task 3.

- [ ] **Step 4: Commit** ("Setting: where High attendance starts").

---

### Task 3: Events summary marks WAITING and adds the semester figures

**Files:**
- Modify: `backend/src/main/java/org/orgpoints/MemberEvents.java`
- Modify: `backend/src/test/java/org/orgpoints/AttendanceDatabaseTest.java` (wiring at line 31, plus one test)
- Modify: `backend/src/test/java/org/orgpoints/PerformanceSmokeTest.java` (wiring at line 37)

- [ ] **Step 1: Write the failing test.** In `AttendanceDatabaseTest.java`, change the bean on line 31 and add a
  `Settings` bean beside it:

```java
  @Bean Settings settings(JdbcTemplate db){return new Settings(db,new AuditLog(db));}
  @Bean MemberEvents memberEvents(JdbcTemplate db,Clock clock,Settings settings){return new MemberEvents(db,clock,settings);}
```

Then add this test after `memberEventsShowEachStatusWithoutCheckInSecrets`:

```java
 @Test
 void summaryMarksWaitingRequestsAndCountsTheWholeSemester() {
  // Clock: 2026-11-10T18:00Z. All three events ended a week earlier.
  Instant open = Instant.parse("2026-11-03T17:00:00Z"), close = Instant.parse("2026-11-03T19:00:00Z");
  java.util.function.Function<String, EventService.Created> mandatory = t -> events.create(officer,
      new EventService.CreateEvent(t, semester, "Service", 1, open, close, null, true, null));
  var went = mandatory.apply("Went");
  var asked = mandatory.apply("Asked for points");
  var optional = events.create(officer, new EventService.CreateEvent("Optional social", semester, "Brotherhood", 1, open, close, null, false, null));
  db.update("INSERT INTO attendance(id, event_id, member_id, category, awarded_points, recorded_at) SELECT gen_random_uuid(), ?, ?, 'Service', 1, ? ",
      went.id(), member, java.sql.Timestamp.from(open.plusSeconds(60)));
  db.update("INSERT INTO point_requests(id, member_id, semester_id, kind, event_id, description) VALUES (gen_random_uuid(), ?, ?, 'EVENT', ?, 'Forgot to scan')",
      member, semester, asked.id());

  var summary = (Map<?, ?>) context.getBean(MemberEvents.class).list(member, semester).get("summary");
  // Same start time, so events are ordered by title: "Asked for points" before "Went".
  assertEquals(List.of("WAITING", "ATTENDED"), summary.get("recent"), "a waiting point request shows yellow, not red");
  assertEquals(1, summary.get("streak"), "the latest attended counts; the waiting one before it is skipped");
  assertEquals(2, summary.get("semesterCounted"), "went + the skipped optional; the waiting one is left out");
  assertEquals(1, summary.get("semesterAttended"));
  assertEquals(50, summary.get("semesterPercent"));
  assertEquals(false, summary.get("highAttendance"));
  assertEquals(80, summary.get("highPercent"));
  assertNotNull(optional);
 }
```

> If `attendance` has more NOT NULL columns than the insert names, record the check-in the way
> `memberEventsShowEachStatusWithoutCheckInSecrets` does instead: use the 9-argument `CreateEvent`, take the
> `token()` from the result, set the clock inside the window, and call `attendance.checkIn(member, went.token(), null)`.

In `PerformanceSmokeTest.java` line 37, change the bean the same way (add a `Settings` bean if the file has none):

```java
    @Bean Settings settings(JdbcTemplate db) { return new Settings(db, new AuditLog(db)); }
    @Bean MemberEvents memberEvents(JdbcTemplate db, Clock c, Settings s) { return new MemberEvents(db, c, s); }
```

- [ ] **Step 2: Run it to make sure it fails.**

Run: `mvn -o -q "-Dmaven.repo.local=..\..\org-points-tools\m2" test "-Dtest=AttendanceDatabaseTest"`
Expected: compilation FAILS: constructor `MemberEvents(JdbcTemplate,Clock,Settings)` not found.

- [ ] **Step 3: Implement** in `MemberEvents.java`:

Constructor and field:

```java
  private final JdbcTemplate db;
  private final Clock clock;
  private final Settings settings;

  public MemberEvents(JdbcTemplate db, Clock clock, Settings settings) {
    this.db = db;
    this.clock = clock;
    this.settings = settings;
  }
```

Directly before `var endedMandatory = new ArrayList<String>();` add the member's waiting point requests:

```java
    // Missed events with a point request still waiting show yellow (WAITING), not red, until an officer decides.
    var waitingRequests = new java.util.HashSet<>(db.queryForList(
        "SELECT event_id FROM point_requests WHERE member_id = ? AND semester_id = ? AND kind = 'EVENT' AND status = 'PENDING'",
        UUID.class, member, semester));
    var endedAll = new ArrayList<String>();
```

Replace the two lines that compute `ended` and add to `endedMandatory` with:

```java
      boolean ended = !status.equals("UPCOMING") && !status.equals("OPEN") && !status.equals("CANCELLED");
      boolean checkInEvent = !"CALENDAR".equals(row.get("kind"));
      boolean waiting = (status.equals("MISSED") || status.equals("NOT_ATTENDED"))
          && ("PENDING".equals(absence) || waitingRequests.contains((UUID) row.get("id")));
      String forRecord = waiting ? "WAITING" : status.equals("LATE") ? "ATTENDED" : status;
      if (checkInEvent && ended) endedAll.add(forRecord);
      if (mandatory && ended) endedMandatory.add(forRecord);
```

Replace the `summary.put("lastTen", …)` line with:

```java
    summary.put("recent", stats.recent());
    int highPercent = settings.number(Settings.ATTENDANCE_HIGH_PERCENT);
    var semesterStats = AttendanceStats.semester(endedAll, highPercent);
    summary.put("semesterCounted", semesterStats.counted());
    summary.put("semesterAttended", semesterStats.attended());
    summary.put("semesterPercent", semesterStats.percent());
    summary.put("highAttendance", semesterStats.high());
    summary.put("highPercent", highPercent);
```

`CALENDAR` rows end as `ENDED`, so they are already excluded by `checkInEvent`; `HAPPENING` never reaches here for
check-in events.

- [ ] **Step 4: Run the tests to make sure they pass.**

Run: `mvn -o -q "-Dmaven.repo.local=..\..\org-points-tools\m2" test "-Dtest=AttendanceDatabaseTest,AttendanceStatsTest,PerformanceSmokeTest,SettingsTest"`
Expected: all pass. (If `SettingsTest` lists every key, add `attendance.high_percent` to its expected list.)

- [ ] **Step 5: Commit** ("Events summary: waiting events, semester percentage, high attendance").

---

### Task 4: Frontend summary type and the attendance strip

**Files:**
- Modify: `frontend/src/features/events/api.ts:36-44`
- Create: `frontend/src/features/progress/AttendanceStrip.tsx`
- Modify: `frontend/src/features/progress/ProgressPage.tsx`
- Modify: `frontend/src/styles/screens.css` (append)

- [ ] **Step 1: Update the type** in `api.ts`:

```ts
/** A square in the attendance bar: WAITING = an excuse or point request an officer hasn't decided yet. */
export type RecordStatus = EventStatus | 'WAITING';

export type AttendanceSummary = {
  mandatoryHeld: number;
  mandatoryAttended: number;
  excused: number;
  unexcused: number;
  streak: number;
  ratePercent: number | null;
  /** The last 8 mandatory events, oldest first. */
  recent: RecordStatus[];
  /** Held events with check-in this semester, minus excused and waiting ones. */
  semesterCounted: number;
  semesterAttended: number;
  semesterPercent: number | null;
  highAttendance: boolean;
  highPercent: number;
};
```

- [ ] **Step 2: Create `AttendanceStrip.tsx`:**

```tsx
import {Award, Flame} from 'lucide-react';
import type {AttendanceSummary, RecordStatus} from '@/features/events/api';

const WORDS: Partial<Record<RecordStatus, string>> = {
  ATTENDED: 'attended',
  MISSED: 'missed',
  WAITING: 'waiting for an officer',
  EXCUSED: 'excused',
  CREDIT_REMOVED: 'credit removed',
};

/**
 * The attendance strip at the bottom of the scoreboard (spec decisions 2–6): streak, this semester's percentage,
 * a High attendance badge, and the last 8 mandatory events as squares (green attended, red missed, yellow waiting,
 * gray excused). Each square's meaning is also in the bar's label, so colour is never the only signal.
 */
export function AttendanceStrip({summary}: {summary: AttendanceSummary | undefined}) {
  if (!summary) return null;
  const recent = Array.isArray(summary.recent) ? summary.recent : [];
  const percent = summary.semesterPercent;
  if (recent.length === 0 && percent === null) {
    return <p className="attendance-strip-empty">Your attendance shows here after the first event this semester.</p>;
  }
  return (
    <div className="attendance-strip" aria-label="Attendance this semester" role="group">
      <p className="attendance-strip-line">
        <Flame size={16} aria-hidden="true" />
        <span>
          <strong>{summary.streak}</strong> in a row
        </span>
        {percent !== null && (
          <span>
            · <strong>{percent}%</strong> of events this semester
          </span>
        )}
        {summary.highAttendance && (
          <span className="status success attendance-high">
            <Award size={13} aria-hidden="true" /> High attendance
          </span>
        )}
      </p>
      {recent.length > 0 && (
        <div
          className="history-bar"
          role="img"
          aria-label={`Last ${recent.length} mandatory events, oldest first: ` + recent.map((s) => WORDS[s] ?? s.toLowerCase()).join(', ')}
        >
          {recent.map((s, i) => (
            <span key={i} className={'seg seg-' + s.toLowerCase()} />
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Put it on the scoreboard.** In `ProgressPage.tsx`, import it
  (`import {AttendanceStrip} from '@/features/progress/AttendanceStrip';`) and, inside the `scoreboard` section,
  directly after the closing `</div>` of `progress-grid` (before the `)}` that closes the `!data ? … :` branch),
  add:

```tsx
            <AttendanceStrip summary={events.data?.summary} />
```

(`events` is the existing `useLiveQuery<EventsResponse>(eventPaths.list(semester))` at the top of the component.)

- [ ] **Step 4: Style it.** Append to `screens.css`:

```css
/* ---------- Attendance strip on the scoreboard (Phase 1, spec decisions 2–6) ---------- */
.attendance-strip{margin-top:4px;padding-top:14px;border-top:1px solid var(--board-line)}
.attendance-strip-line{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0 0 10px;color:var(--board-muted);font-size:.9rem}
.attendance-strip-line strong{color:var(--board-text);font-variant-numeric:tabular-nums}
.attendance-strip-line svg{color:var(--pace-mark)}
.attendance-strip .history-bar .seg{min-height:10px}
.attendance-high{background:rgba(143,209,158,.18);color:#bfe9c8}
.attendance-strip-empty{margin:14px 0 0;padding-top:14px;border-top:1px solid var(--board-line);color:var(--board-muted);font-size:.9rem}
.seg-waiting{background:var(--earth)}
.seg-excused{background:var(--seg-removed)}
```

(`.history-bar` and `.seg-attended` / `.seg-missed` already exist in `styles.css`; this makes excused gray and adds
waiting yellow.)

- [ ] **Step 5: Typecheck.** Run: `cd frontend; npx tsc -b; Remove-Item tsconfig.tsbuildinfo`.
  Expected: errors only in `EventsPage.tsx` (it still reads `lastTen`); Task 7 removes that code.

- [ ] **Step 6: Commit** ("Progress: attendance strip on the scoreboard").

---

### Task 5: Requirements as a plain card, upcoming only

**Files:**
- Modify: `frontend/src/features/progress/Requirements.tsx` (`RequirementsSection`)

- [ ] **Step 1: Replace `RequirementsSection`** (it is wrapped in `Fold` today) with:

```tsx
/**
 * Upcoming events with a point or attendance requirement (spec decision 7): a plain card, one link per event,
 * each with Met or Not yet. Past events drop off; the card hides when there are none.
 */
export function RequirementsSection({items}: {items: MyRequirement[]}) {
  const now = Date.now();
  const upcoming = items.filter((r) => Date.parse(r.opensAt) > now);
  if (upcoming.length === 0) return null;
  return (
    <section className="panel" aria-labelledby="requirements-title">
      <h2 id="requirements-title">Requirements</h2>
      <ul className="req-list">
        {upcoming.map((r) => (
          <li key={r.eventId}>
            <Link to={'/events/' + r.eventId} className="req-link">
              <span className="req-head">
                <span>
                  <strong>{r.title}</strong>
                  <span className="muted small"> · {datePart(r.opensAt, {month: 'short', day: 'numeric'})}</span>
                </span>
                <StatusBadge r={r} />
              </span>
              <span className="req-sentence">{requirementSentence(r)}</span>
              <Bars standing={r.standing} />
              <ChevronRight className="req-chevron" size={18} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
```

Remove `Fold` from this file's `@/components/kit` import if nothing else uses it.

- [ ] **Step 2: Typecheck** as in Task 4 Step 5.
- [ ] **Step 3: Commit** ("Progress: Requirements is a plain card of upcoming events").

---

### Task 6: My attendance becomes the My record section of Progress

**Files:**
- Modify: `frontend/src/features/events/HistoryPage.tsx`
- Modify: `frontend/src/features/progress/ProgressPage.tsx`
- Modify: `frontend/src/app/App.tsx` (route `/attendance`)

- [ ] **Step 1: Turn the page into a section.** In `HistoryPage.tsx`:
  1. Rename `export function HistoryPage(` to `export function MyRecord(`.
  2. Replace the `<PageHeader … />` block with an opening section and heading:

```tsx
    <section id="my-record" aria-labelledby="my-record-title" className="my-record">
      <h2 id="my-record-title">My record</h2>
      <p className="muted small">Request points, follow your requests, and see every check-in and correction.</p>
```

  3. Replace the component's final `</>` with `</section>` (the fragment's opening `<>` becomes unnecessary; delete
     it).
  4. Remove `PageHeader` from the kit import if unused.

- [ ] **Step 2: Show it on Progress.** In `ProgressPage.tsx`, import `MyRecord` from
  `@/features/events/HistoryPage`. Replace the `<nav className="panel quick-links" aria-label="More about your
  points">…</nav>` block (the My attendance link) with:

```tsx
          <MyRecord semester={semester} />
```

Add this effect at the top of `ProgressPage` (import `useEffect` from `react`):

```tsx
  // /attendance (old links, notifications) lands here scrolled to My record.
  useEffect(() => {
    if (window.location.hash !== '#my-record') return;
    const timer = window.setTimeout(() => document.getElementById('my-record')?.scrollIntoView({block: 'start'}), 300);
    return () => window.clearTimeout(timer);
  }, []);
```

- [ ] **Step 3: Redirect the old address.** In `App.tsx`, replace
  `if (path === '/attendance') return <HistoryPage semester={semester} />;` with:

```tsx
  if (path === '/attendance') return <ToMyRecord />;
```

Remove the `HistoryPage` import. Add this component near `Screen`:

```tsx
/** My attendance moved onto Progress (Phase 1); old links still land on it. */
function ToMyRecord() {
  useEffect(() => {
    navigate('/progress#my-record', {replace: true});
  }, []);
  return null;
}
```

Check `navigate` in `@/lib/router` keeps the `#my-record` part (it passes the string to `history.replaceState`). If it
strips it, call `window.history.replaceState(null, '', '/progress#my-record')` followed by `navigate('/progress',
{replace: true})`.

- [ ] **Step 4: Typecheck** as in Task 4 Step 5.
- [ ] **Step 5: Commit** ("Progress: My attendance becomes My record").

---

### Task 7: Events page drops its attendance card

**Files:**
- Modify: `frontend/src/features/events/EventsPage.tsx`

- [ ] **Step 1:** Delete the line `{live.data && <AttendanceCard summary={live.data.summary} events={events} />}`.
  Delete the `AttendanceCard` function, `SEGMENT_LABEL`, and any import that is now unused (`Flame`, `longDay` if
  unused).
- [ ] **Step 2:** Remove the `actions={…}` prop (the "My attendance" button) from the page's `PageHeader`, and
  `ClipboardList` from the imports if unused.
- [ ] **Step 3: Typecheck.** Expected: clean.
- [ ] **Step 4: Commit** ("Events: attendance moved to Progress").

---

### Task 8: Officer waiting count and the More page

**Files:**
- Create: `frontend/src/features/officer/waiting.ts`
- Modify: `frontend/src/features/me/MorePage.tsx`

- [ ] **Step 1: Create `waiting.ts`:**

```ts
import {officerPaths} from '@/features/officer/api';
import {useLiveQuery} from '@/lib/useLiveQuery';

/** How many decisions are waiting for this officer (point requests + absences). 0 for members. */
export function useOfficerWaiting(semester: string | null, officer: boolean): number {
  const enabled = officer && !!semester;
  const absences = useLiveQuery<Array<{status: string}>>(enabled ? officerPaths.absences(semester!) : null);
  const requests = useLiveQuery<Array<{status: string}>>(enabled ? officerPaths.pointRequests(semester!) : null);
  const pending = (rows: unknown) => (Array.isArray(rows) ? rows.filter((r) => r?.status === 'PENDING').length : 0);
  return pending(absences.data) + pending(requests.data);
}
```

(Check that `officerPaths` is exported from `@/features/officer/api`; `OfficerPortal.tsx` imports it from there.)

- [ ] **Step 2: Rewrite `MorePage.tsx`:**

```tsx
import {Bell, BookOpen, ChevronRight, MessageSquare, UserCog, Vote} from 'lucide-react';
import {useSession} from '@/app/session';
import {PageHeader} from '@/components/kit';
import {useOfficerWaiting} from '@/features/officer/waiting';
import {Link} from '@/lib/router';

/** The More tab (spec decision 23): Officer Portal first for officers, then resources and notifications. */
export function MorePage() {
  const {isOfficer, semester} = useSession();
  const waiting = useOfficerWaiting(semester || null, isOfficer);
  return (
    <>
      <PageHeader title="More" description="Officer tools, documents, the bulletin, polls and your updates." />
      <nav className="panel quick-links" aria-label="More">
        {isOfficer && (
          <Link to="/officer">
            <UserCog aria-hidden="true" />
            <span>
              <strong>Officer Portal</strong>
              <span className="muted small">{waiting > 0 ? `${waiting} ${waiting === 1 ? 'decision' : 'decisions'} waiting` : 'Events, requests, members and settings'}</span>
            </span>
            {waiting > 0 && <span className="count" aria-hidden="true">{waiting}</span>}
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        )}
        <Link to="/more/docs">
          <BookOpen aria-hidden="true" />
          <span><strong>Documents</strong><span className="muted small">Constitution, forms and useful links</span></span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/more/bulletin">
          <MessageSquare aria-hidden="true" />
          <span><strong>Bulletin</strong><span className="muted small">Announcements, replies, and updates</span></span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/more/polls">
          <Vote aria-hidden="true" />
          <span><strong>Polls</strong><span className="muted small">Have your say in organization decisions</span></span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
        <Link to="/notifications">
          <Bell aria-hidden="true" />
          <span><strong>Notifications</strong><span className="muted small">Your requests and upcoming events</span></span>
          <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </nav>
    </>
  );
}
```

- [ ] **Step 3: Typecheck.** **Step 4: Commit** ("More page: Officer Portal first, with waiting count").

---

### Task 9: Tab bar, sidebar and the fading top bar

**Files:**
- Modify: `frontend/src/app/App.tsx` (`MEMBER_NAV`, `tabs`, `Shell`)
- Create: `frontend/src/app/useScrollFade.ts`
- Modify: `frontend/src/features/notifications/NotificationCenter.tsx` (`NotificationBell`)
- Modify: `frontend/src/styles/screens.css`

- [ ] **Step 1: Sidebar list.** In `MEMBER_NAV`, delete the `/attendance` entry and relabel `/more` as `More`.

- [ ] **Step 2: Tabs.** Replace the `tabs` array in `Shell` with:

```tsx
  const waiting = useOfficerWaiting(semester || null, isOfficer);
  const tabs: Tab[] = [
    {to: '/progress', label: 'Progress', name: 'My progress', Icon: ShieldCheck, active: path === '/' || isWithin('/progress', path)},
    {to: eventsHome(), label: 'Events', name: 'Events', Icon: CalendarDays, active: isWithin('/events', path)},
    {to: '/group', label: 'Group', name: 'My Group', Icon: Users, active: isWithin('/group', path), dot: groupUnread},
    {to: '/members', label: 'People', name: 'People', Icon: Contact, active: isWithin('/members', path)},
    {to: '/more', label: 'More', name: 'More', Icon: Menu, active: isWithin('/more', path) || isWithin('/officer', path) || isWithin('/notifications', path), badge: waiting},
  ];
```

Import `Menu` from `lucide-react` and `useOfficerWaiting` from `@/features/officer/waiting`. `UserRound` and
`UserCog` may become unused in the tabs; keep them only if used elsewhere in the file.

- [ ] **Step 3: Create `useScrollFade.ts`:**

```ts
import {useEffect} from 'react';

/**
 * Phone top bar (spec decision 24): after scrolling down 64 px, sets data-topbar="faded" on <html>, so CSS fades the
 * bar to just the photo and the logo; any scroll up removes it. Passive listener, one rAF per frame.
 */
export function useScrollFade() {
  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const root = document.documentElement;
      if (y < 64 || y < last - 4) root.removeAttribute('data-topbar');
      else if (y > last + 4) root.setAttribute('data-topbar', 'faded');
      last = y;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      document.documentElement.removeAttribute('data-topbar');
    };
  }, []);
}
```

Call `useScrollFade();` at the top of `Shell`.

- [ ] **Step 4: The logo opens notifications on phones.** In `NotificationBell`, replace
  `<Bell size={20} aria-hidden="true" />` with:

```tsx
        <Bell size={20} aria-hidden="true" className="desktop-only" />
        <img src="/oa-mark.png" alt="" width={36} height={36} className="phone-only notification-logo" />
```

- [ ] **Step 5: CSS.** Append to `screens.css`:

```css
/* ---------- Phone top bar: photo left, semester centre, OA logo right; fades on scroll (Phase 1) ---------- */
@media(max-width:760px){
  .sidebar .brand{display:none}
  .topbar{left:68px;right:12px;justify-content:space-between}
  .topbar .semester-label{margin-inline:auto}
  .notification-logo{display:block;width:36px;height:36px;border-radius:9px}
  .notification-bell{padding:0;min-width:44px;position:relative}
  .sidebar,.topbar .semester-label{transition:background-color .15s,border-color .15s,opacity .15s}
  html[data-topbar="faded"] .sidebar{background:transparent;border-bottom-color:transparent}
  html[data-topbar="faded"] .topbar .semester-label{opacity:0;pointer-events:none}
}
@media(max-width:760px) and (prefers-reduced-motion:reduce){
  .sidebar,.topbar .semester-label{transition:none}
}
```

- [ ] **Step 6: Typecheck** and look at it: `cd frontend; npm run dev`, open `http://127.0.0.1:5173/progress` in a
  375 px wide window (devtools), scroll down and up. Expected: the bar fades to the photo and logo, and returns on
  scroll up.

- [ ] **Step 7: Commit** ("Navigation: More tab, Me from your photo, fading top bar").

---

### Task 10: Browser tests

**Files:**
- Modify: every fixture that uses `lastTen` (`frontend/e2e/a11y.spec.ts`, `absences.spec.ts`,
  `attendance-card.spec.ts`, `event-pages.spec.ts`, `events.spec.ts`), `frontend/e2e/support/demo.ts`
- Modify: specs that use the old navigation (`routing.spec.ts`, `account-nav.spec.ts`,
  `people-resources-nav.spec.ts`, `app-shell.spec.ts`, `a11y.spec.ts`, `events.spec.ts`, `portal.spec.ts`,
  `tour.spec.ts`)
- Create: `frontend/e2e/progress-record.spec.ts`

- [ ] **Step 1: Fixtures.** In every summary mock, rename `lastTen` to `recent` and add the new fields, for example:

```ts
summary: {mandatoryHeld: 2, mandatoryAttended: 1, excused: 0, unexcused: 1, streak: 0, ratePercent: 50, recent: ['ATTENDED', 'MISSED'],
  semesterCounted: 4, semesterAttended: 3, semesterPercent: 75, highAttendance: false, highPercent: 80},
```

In `demo.ts`, give `/api/me/events`'s summary `recent: ['ATTENDED','ATTENDED','WAITING','EXCUSED','MISSED','ATTENDED','ATTENDED','ATTENDED']`,
`semesterPercent: 86`, `highAttendance: true`, `highPercent: 80`.

- [ ] **Step 2: Move the attendance-card tests to Progress.** In `attendance-card.spec.ts` and `absences.spec.ts`,
  change `page.goto('/events')` (or the Events tab click) to `page.goto('/progress')` and look for the strip
  (`page.getByRole('group', {name: 'Attendance this semester'})`) instead of the old `Mandatory attendance` region.

- [ ] **Step 3: Navigation tests.** Wherever a test clicks the `My attendance` link, use
  `page.goto('/progress#my-record')` or the `My record` region instead. Wherever a phone test expects the `Me` tab,
  click the photo (`page.getByRole('link', {name: /^Me:/})`). Expected phone tabs: `Progress, Events, Group, People,
  More`.

- [ ] **Step 4: New spec `progress-record.spec.ts`:**

```ts
import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

test('Progress shows the attendance strip, the Requirements card and My record', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const strip = page.getByRole('group', {name: 'Attendance this semester'});
  await expect(strip).toContainText('86% of events this semester');
  await expect(strip).toContainText('High attendance');
  await expect(strip.getByRole('img')).toHaveAttribute('aria-label', /waiting for an officer, excused, missed/);
  await expect(page.getByRole('region', {name: 'Requirements'}).getByRole('link').first()).toBeVisible();
  await expect(page.getByRole('region', {name: 'My record'})).toContainText('Missing points?');
});

test('the old My attendance address lands on My record', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/attendance');
  await expect(page).toHaveURL(/\/progress#my-record$/);
  await expect(page.getByRole('region', {name: 'My record'})).toBeInViewport();
});

test('phones get Progress, Events, Group, People and More; officers find the portal in More', async ({page}) => {
  test.skip(test.info().project.name !== 'mobile', 'phone tab bar');
  await mockApi(page, {role: 'officer'});
  await page.goto('/progress');
  await expect(page.locator('.tabbar').getByRole('link')).toHaveText(['Progress', 'Events', 'Group', 'People', 'More']);
  await page.locator('.tabbar').getByRole('link', {name: /^More/}).click();
  await page.getByRole('link', {name: /Officer Portal/}).click();
  await expect(page.getByRole('heading', {name: 'Officer Portal', level: 1})).toBeVisible();
});

test('the phone top bar fades on scroll down and returns on scroll up', async ({page}) => {
  test.skip(test.info().project.name !== 'mobile', 'phone top bar');
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await page.mouse.wheel(0, 600);
  await expect(page.locator('html')).toHaveAttribute('data-topbar', 'faded');
  await expect(page.getByRole('link', {name: /^Me:/})).toBeVisible();
  await page.mouse.wheel(0, -200);
  await expect(page.locator('html')).not.toHaveAttribute('data-topbar', 'faded');
});
```

- [ ] **Step 5: Run the affected specs, then the full suite.**

Run: `npx playwright test e2e/progress-record.spec.ts e2e/attendance-card.spec.ts e2e/absences.spec.ts e2e/routing.spec.ts e2e/account-nav.spec.ts --workers=2`
Expected: all pass. Then `npx playwright test --workers=2`. Expected: 0 failed. Re-run any accessibility-sweep
timeout alone before treating it as a failure.

- [ ] **Step 6: Commit** ("Tests: combined Progress page and new navigation").

---

### Task 11: Full check, notes, hand-off

- [ ] **Step 1: Backend full suite** (without the photo suites):
  `mvn -o -q "-Dmaven.repo.local=..\..\org-points-tools\m2" test "-Dtest=!PhotoProcessorTest,!LeadershipChallengeTest"`.
  Delete `backend/target/surefire-reports` first and count only this run's reports.
- [ ] **Step 2: Screenshots** of Progress (light and dark, phone and desktop) and the More page, for Andrew.
- [ ] **Step 3: Release notes** `docs/phase-6-release.md` in the style of `docs/mobile-ux-release.md`: what changed,
  how to check it locally, and the test results.
- [ ] **Step 4: Commit**, then ask Andrew before pushing.

---

## Self-review

- **Spec coverage (decisions 1–7, 23–25):**
  - 1 → Task 6 (My record) and Task 7 (Events)
  - 2 → Task 4
  - 3 → Tasks 1, 3 and 4 (WAITING yellow, excused gray)
  - 4–6 → Tasks 1–3
  - 7 → Task 5
  - 23 → Tasks 8 and 9
  - 24–25 → Task 9
  - Decisions 8–22 belong to Phases 2–3 (separate plans).
- **Placeholders:** none. Two steps name a fallback (Task 3's check-in insert, Task 6's hash handling) with the
  exact alternative to use.
- **Names:** `recent`, `semesterCounted`, `semesterAttended`, `semesterPercent`, `highAttendance` and `highPercent`
  match across Tasks 1, 3, 4 and 10. `MyRecord` (Task 6) is used in `ProgressPage`. `useOfficerWaiting` (Task 8)
  is used in Task 9.
