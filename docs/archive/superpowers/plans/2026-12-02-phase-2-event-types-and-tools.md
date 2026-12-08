# Phase 2: Event Types, Mandatory Without Points, Bulk Edit and Officer Tools Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every event one type (Service, Brotherhood, Leadership, Gladiator Dash, Sponsorship Blitz, or none),
let any event be mandatory with or without points, let officers set the type and points of many events at once, and
put QR, points, edit and check-in-count tools on the event pages members already use.

**Architecture:**
- One migration (V38) widens the category rules. It allows the two new types and a check-in event with no type
  (attendance only), and it updates two permission defaults.
- `EventService` gains a **type** rule (points only for the three point types) and a `bulkType` method behind one new
  officer route.
- Permissions map the new types: Gladiator Dash and Sponsorship Blitz events to the `gd` switch, typeless check-in
  events to `events_all`.
- The frontend replaces "Earns points" with a **Type** choice. It adds a select mode to the officer events list,
  pulls the QR and link block out of the officer event page into a shared `SharePanel`, and shows an
  `OfficerEventTools` card on the member event page.
- Progress totals already add up only Service, Brotherhood and Leadership (`PacePolicy.REQUIREMENTS`), so the new
  types never change anyone's points.

**Tech Stack:** Spring Boot 4 (Java 21, JdbcTemplate, Flyway), React 19 + TypeScript + Vite, Playwright with `mockApi`.

**Spec:** `docs/superpowers/specs/2026-12-02-progress-events-gd-design.md` (decisions 15 and 17–22; "Phase 2").

**Ground rules (same as Phase 1):**
- Tools in `..\org-points-tools`.
- Backend: `mvn -o -q "-Dmaven.repo.local=..\..\org-points-tools\m2" test "-Dtest=<Class>"` with `JAVA_HOME` set.
- Browser: `$env:PLAYWRIGHT_BROWSERS_PATH="..\..\org-points-tools\browsers"; npx playwright test <spec> --workers=2`.
- Never run `PhotoProcessorTest` or `LeadershipChallengeTest`. Never add `V14`.
- Commit with `git commit -F <file>`. Delete `frontend/tsconfig.tsbuildinfo` after `npx tsc -b`.
- **This phase changes the database (V38): back up the local database before running the app, and Supabase before
  deploying.** Ask Andrew before any push.
- Build on a new branch from `feature/phase-6-progress-nav`: `git switch -c feature/phase-7-event-tools`.

**Vocabulary used below:**
- *Point types:* Service, Brotherhood, Leadership. They carry points.
- *Other types:* Gladiator Dash, Sponsorship Blitz. Always 0 points.
- *None:* no type.
- *Check-in event:* `kind = 'POINTS'` (the existing name), meaning it has a QR code and check-in. Any typed event is
  one, and so is any mandatory event. Only an untyped, non-mandatory event is calendar-only (`kind = 'CALENDAR'`).

---

## File structure

| File | Change | Responsibility |
|---|---|---|
| `backend/src/main/resources/db/migration/V38__event_types.sql` | Create | Category rules, attendance category, permission defaults |
| `backend/src/main/java/org/orgpoints/EventService.java` | Modify | Type rules in create/edit/make-points; new `bulkType` |
| `backend/src/main/java/org/orgpoints/Positions.java` | Modify | New types map to `gd`; typeless check-in events need `events_all` |
| `backend/src/main/java/org/orgpoints/PolicyController.java` | Modify | `POST /api/officer/events/bulk-type`; edit checks the type's permission |
| `backend/src/test/java/org/orgpoints/EventTypesTest.java` | Create | Database rules, edit, bulk and permissions |
| `frontend/src/features/events/types.ts` | Create | `EVENT_TYPES`, `POINT_TYPES`, `isPointType` |
| `frontend/src/app/session.tsx` | Modify | Frontend mirror of the permission mapping |
| `frontend/src/features/officer/api.ts` | Modify | `bulkType` call; `NewEvent.category` may be null |
| `frontend/src/features/officer/EditEventSheet.tsx` | Modify | Type select replaces "Earns points"; Mandatory always offered |
| `frontend/src/features/officer/EventManager.tsx` | Modify | Type in the create form; select mode; bulk bar |
| `frontend/src/features/officer/BulkTypeSheet.tsx` | Create | The bulk "Edit events" form |
| `frontend/src/features/officer/SharePanel.tsx` | Create | Show link and QR (moved out of `EventAttendance.tsx`) |
| `frontend/src/features/officer/EventAttendance.tsx` | Modify | Uses `SharePanel` |
| `frontend/src/features/events/OfficerEventTools.tsx` | Create | Officer card on the member event page |
| `frontend/src/features/events/EventDetail.tsx` | Modify | Shows `OfficerEventTools` |
| `frontend/e2e/event-types.spec.ts`, `bulk-edit.spec.ts`, `officer-event-tools.spec.ts` | Create | Browser tests |
| `docs/phase-7-release.md` | Create | Release notes |

---

### Task 1: Migration V38

**Files:**
- Create: `backend/src/main/resources/db/migration/V38__event_types.sql`
- Test: `backend/src/test/java/org/orgpoints/EventTypesTest.java`

- [ ] **Step 1: Write the failing test** (`EventTypesTest.java`, same style as `GroupPostsTest`):

```java
package org.orgpoints;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;

/** Phase 2: one type per event, mandatory without points, bulk type, and who may do it. */
class EventTypesTest {
  static TestDatabase database;
  EventService events;
  UUID semester;
  MemberAccess.Member president, service, fundraising, social;
  static final Instant OPEN = Instant.parse("2026-11-20T17:00:00Z"), CLOSE = Instant.parse("2026-11-20T19:00:00Z");

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    events = database.bean(EventService.class);
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    president = officerIn("Pres Officer", "president");
    service = officerIn("Sam Service", "service");
    fundraising = officerIn("Fran Funds", "fundraising");
    social = officerIn("Sol Social", "social");
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private UUID event(String category, int points, boolean mandatory) {
    return events.create(president, new EventService.CreateEvent("E " + UUID.randomUUID(), semester, category, points, OPEN, CLOSE, null, mandatory, null)).id();
  }

  @Test void theDatabaseAcceptsTheNewTypesAndKeepsThemPointless() {
    var db = database.db();
    UUID gd = event("Gladiator Dash", 0, false);
    assertEquals("Gladiator Dash", db.queryForObject("SELECT category FROM events WHERE id = ?", String.class, gd));
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update("UPDATE events SET points = 2 WHERE id = ?", gd), "only point types carry points");
    assertThrows(DataIntegrityViolationException.class,
        () -> db.update("UPDATE events SET category = 'Social' WHERE id = ?", gd), "unknown types are refused");
    UUID meeting = event(null, 0, true);
    assertEquals("POINTS", db.queryForObject("SELECT kind FROM events WHERE id = ?", String.class, meeting), "a mandatory event has check-in");
  }

  @Test void defaultsNoLongerGiveSocialAllEventsOrFundraisingGladiatorDash() {
    var db = database.db();
    assertEquals(0, db.queryForObject("SELECT count(*) FROM position_permissions WHERE position_key='social' AND permission='events_all'", Integer.class));
    assertEquals(0, db.queryForObject("SELECT count(*) FROM position_permissions WHERE position_key='fundraising' AND permission='gd'", Integer.class));
  }
}
```

(`member_positions(member_id, position_key)` is the real table from V21. `TestDatabase.reset()` keeps `positions`,
so the position rows exist.)

- [ ] **Step 2: Run it.** `mvn … test "-Dtest=EventTypesTest"`. Expected: FAIL. `CreateEvent` refuses
  "Gladiator Dash" (validation), or the database refuses the category.

- [ ] **Step 3: Create `V38__event_types.sql`:**

```sql
-- V38: event types (docs/superpowers/specs/2026-12-02-progress-events-gd-design.md, Phase 2).
-- One type per event: Service, Brotherhood or Leadership (with points), Gladiator Dash or Sponsorship Blitz
-- (never points), or none. Any check-in event can be mandatory, typed or not. Check-ins snapshot the type as their
-- category; category totals still count only the three point types. Additive except two permission defaults.
-- Back up first.

-- The original column checks ('Service','Brotherhood','Leadership') on events and attendance, whatever their names.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname, conrelid::regclass AS tbl FROM pg_constraint
    WHERE contype = 'c' AND conrelid IN ('events'::regclass, 'attendance'::regclass)
      AND pg_get_constraintdef(oid) LIKE '%Leadership%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
END $$;

ALTER TABLE events ADD CONSTRAINT events_type_check
  CHECK (category IS NULL OR category IN ('Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Sponsorship Blitz'));
-- Points only for the three point types (an untyped or Gladiator Dash/Blitz event is worth 0).
ALTER TABLE events DROP CONSTRAINT events_points_need_category;
ALTER TABLE events ADD CONSTRAINT events_points_need_a_point_type
  CHECK (points = 0 OR category IN ('Service', 'Brotherhood', 'Leadership'));

ALTER TABLE attendance ALTER COLUMN category DROP NOT NULL;
ALTER TABLE attendance ADD CONSTRAINT attendance_type_check
  CHECK (category IS NULL OR category IN ('Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Sponsorship Blitz'));

-- Andrew, 2 Dec 2026: Social oversees no other area; Gladiator Dash is President, VP and the GD leads.
DELETE FROM position_permissions WHERE position_key = 'social' AND permission = 'events_all';
DELETE FROM position_permissions WHERE position_key = 'fundraising' AND permission = 'gd';
```

(`events_calendar_has_no_points` stays: a calendar-only event still has no points and isn't mandatory, because a
mandatory event now becomes a check-in event.)

- [ ] **Step 4:** Continue to Task 2 (the test also needs the service change), then run it.

---

### Task 2: Type rules in `EventService`, and permissions

**Files:**
- Modify: `backend/src/main/java/org/orgpoints/EventService.java` (records at lines 16–26 and 45–49; `makePoints`
  around 29–40; `edit` around 78–110; `create` around 135–145)
- Modify: `backend/src/main/java/org/orgpoints/Positions.java:187-207`

- [ ] **Step 1: Add the type vocabulary** at the top of `EventService`:

```java
 /** Every event type (spec decision 18). Only the first three carry points. */
 static final String TYPE_PATTERN="Service|Brotherhood|Leadership|Gladiator Dash|Sponsorship Blitz";
 static final java.util.Set<String> POINT_TYPES=java.util.Set.of("Service","Brotherhood","Leadership");
 static int pointsFor(String type,Integer points){return type!=null&&POINT_TYPES.contains(type)&&points!=null?points:0;}
```

- [ ] **Step 2: Widen the records.**
  - In `CreateEvent`, replace `@NotBlank @Pattern(regexp="Service|Brotherhood|Leadership") String category` with
    `@Pattern(regexp=TYPE_PATTERN) String category` (null now means "no type").
  - In `MakePoints`, replace the category's pattern with `TYPE_PATTERN`.
  - In `EditEvent`, replace `@Pattern(regexp="Service|Brotherhood|Leadership") String category` with
    `@Pattern(regexp=TYPE_PATTERN) String category`.

- [ ] **Step 3: `create` stores the type's points.** In `create`, wherever `input.points()` is written, use
  `pointsFor(input.category(),input.points())`. A typeless event that is not mandatory is still a check-in event when
  created here (officers created it with a QR on purpose). Calendar-only events come from the calendar import, as
  today.

- [ ] **Step 4: `makePoints` (Assign points on a calendar event)** writes `pointsFor(input.category(),input.points())`
  instead of `input.points()`, and its audit text says
  `input.category()+(POINT_TYPES.contains(input.category())?" event worth "+…:" event")`.

- [ ] **Step 5: `edit`: any check-in event can be mandatory.** Replace the block from
  `boolean points=Boolean.TRUE.equals(in.earnsPoints());` to the line before `db.update("UPDATE events SET …` with:

```java
  // Spec decisions 18 and 20: earnsPoints now means "has a type"; mandatory works with or without one.
  boolean typed=Boolean.TRUE.equals(in.earnsPoints());
  boolean mandatoryIn=Boolean.TRUE.equals(in.mandatory());
  boolean checkIn=typed||mandatoryIn;
  if(typed){
   if(in.category()==null)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"POINTS_REQUIRED","Choose the event's type.");
   if(POINT_TYPES.contains(in.category())&&in.points()==null)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"POINTS_REQUIRED","Choose how many points it's worth.");
  }
  if(checkIn)checkLateAfter(in.lateAfter(),in.opensAt(),in.closesAt());
  else if("POINTS".equals(e.get("kind"))){
   if(checkIns>0)throw new ApiException(HttpStatus.CONFLICT,"HAS_ATTENDANCE",checkIns+(checkIns==1?" member has":" members have")+" already checked in, so this event has to keep its check-in. Close check-in instead.");
   int pending=db.queryForObject("SELECT count(*) FROM point_requests WHERE event_id=? AND status='PENDING'",Integer.class,id);
   if(pending>0)throw new ApiException(HttpStatus.CONFLICT,"HAS_POINT_REQUESTS","Decide the "+pending+" pending point "+(pending==1?"request":"requests")+" for this event first.");
  }
  String title=in.title().trim(),location=cleanLocation(in.location()),category=typed?in.category():null,kind=checkIn?"POINTS":"CALENDAR";
  int value=typed?pointsFor(category,in.points()):0;
  boolean mandatory=checkIn&&mandatoryIn,allDay=Boolean.TRUE.equals(in.allDay());
  Instant late=checkIn?in.lateAfter():null;
```

and in the change-summary line below it, replace `if(points&&(` with `if(typed&&(`.

> Keep every other line of `edit` as it is. Rename any later use of the old `points` variable to `typed` (or
> `checkIn` where it decides check-in behaviour); the compiler lists them.

- [ ] **Step 6: Add `bulkType`** to `EventService`:

```java
 public record BulkType(@jakarta.validation.constraints.NotEmpty @Size(max=300) java.util.List<UUID> eventIds,
   @NotBlank @Pattern(regexp=TYPE_PATTERN) String type,@Min(0) @Max(1000) Integer points){}

 /**
  * Bulk "Edit events" (spec decisions 17–19): the same type and points on every chosen event, in one transaction,
  * audited per event. Members who already checked in keep what they got. Mandatory, times and everything else stay.
  */
 @org.springframework.transaction.annotation.Transactional
 public Map<String,Object> bulkType(MemberAccess.Member actor,BulkType in,AuditLog audit){
  int value=pointsFor(in.type(),in.points());
  if(POINT_TYPES.contains(in.type())&&in.points()==null)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"POINTS_REQUIRED","Choose how many points each event is worth.");
  Positions.requireEventCategory(db,actor,in.type());
  int withCheckIns=0;
  for(UUID id:new java.util.LinkedHashSet<>(in.eventIds())){
   Positions.requireEvent(db,actor,id);
   var rows=db.queryForList("SELECT title,semester_id FROM events WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
   UUID semester=(UUID)rows.getFirst().get("semester_id");
   Semesters.requireOpen(db,semester);
   if(db.queryForObject("SELECT count(*) FROM attendance WHERE event_id=?",Integer.class,id)>0)withCheckIns++;
   db.update("UPDATE events SET kind='POINTS',category=?,points=?,edited_at=now(),edited_by=? WHERE id=?",in.type(),value,actor.id(),id);
   audit.record(actor.id(),"EVENT_TYPE_SET",null,semester,rows.getFirst().get("title")+": "+in.type()+(POINT_TYPES.contains(in.type())?", "+value+(value==1?" point":" points"):"")+" (bulk edit).");
  }
  return Map.of("updated",new java.util.LinkedHashSet<>(in.eventIds()).size(),"withCheckIns",withCheckIns);
 }
```

(`AuditLog.record(UUID actor, String action, UUID member, UUID semester, String detail)`, as used by `EVENT_MADE_POINTS`.)

- [ ] **Step 7: Permissions.** In `Positions.java`, replace `canEventCategory` and the decision line in
  `requireEvent`:

```java
  /**
   * May run events of this type: events_all; a point type's own switch (Service, Brotherhood, Leadership);
   * Gladiator Dash and Sponsorship Blitz with the gd switch (spec decision 14). Typeless: events_all only.
   */
  static boolean canEventCategory(java.util.Set<String> perms, String category) {
    if (perms.contains("events_all")) return true;
    if (category == null) return false;
    if (category.equals("Gladiator Dash") || category.equals("Sponsorship Blitz")) return perms.contains("gd");
    return perms.contains("events_" + category.toLowerCase());
  }
```

`requireEvent` keeps its shape: calendar-only events still open to any events switch; check-in events go through
`canEventCategory` (so a typeless mandatory meeting needs `events_all`).

- [ ] **Step 8: Run the tests.** Run: `mvn … test "-Dtest=EventTypesTest,AttendanceDatabaseTest,EventRequirementsTest,PositionsTest"`.
  Expected: all pass. If a test asserts the old "keeps its points" message, update it to "keeps its check-in".

- [ ] **Step 9: Commit** ("Event types: Gladiator Dash, Sponsorship Blitz, none; mandatory without points").

---

### Task 3: Bulk route, edit permission, and tests for both

**Files:**
- Modify: `backend/src/main/java/org/orgpoints/PolicyController.java:160-166`
- Modify: `backend/src/test/java/org/orgpoints/EventTypesTest.java`

- [ ] **Step 1: Add tests** to `EventTypesTest`:

```java
  @Test void editMakesAMeetingMandatoryWithoutPointsAndTypedEventsCarryTheirRules() {
    var audit = new AuditLog(database.db());
    UUID e = event("Service", 2, false);
    events.edit(president, e, new EventService.EditEvent("Chapter meeting", OPEN, CLOSE, false, null, false, null, null, true, null), audit);
    var row = database.db().queryForMap("SELECT kind, category, points, mandatory FROM events WHERE id = ?", e);
    assertEquals("POINTS", row.get("kind"), "mandatory keeps check-in");
    assertNull(row.get("category"));
    assertEquals(0, row.get("points"));
    assertEquals(true, row.get("mandatory"));

    events.edit(president, e, new EventService.EditEvent("GD tabling", OPEN, CLOSE, false, null, true, "Gladiator Dash", 5, false, null), audit);
    assertEquals(0, database.db().queryForObject("SELECT points FROM events WHERE id = ?", Integer.class, e), "Gladiator Dash never carries points");
  }

  @Test void bulkTypeUpdatesEveryChosenEventAndCountsThoseWithCheckIns() {
    var audit = new AuditLog(database.db());
    UUID a = event(null, 0, true), b = event("Brotherhood", 1, false);
    var result = events.bulkType(president, new EventService.BulkType(List.of(a, b, a), "Service", 1), audit);
    assertEquals(2, result.get("updated"), "a repeated id counts once");
    assertEquals(0, result.get("withCheckIns"));
    for (UUID id : List.of(a, b)) {
      assertEquals("Service", database.db().queryForObject("SELECT category FROM events WHERE id = ?", String.class, id));
      assertEquals(1, database.db().queryForObject("SELECT points FROM events WHERE id = ?", Integer.class, id));
    }
    assertEquals(true, database.db().queryForObject("SELECT mandatory FROM events WHERE id = ?", Boolean.class, a), "bulk edit leaves mandatory alone");
  }

  @Test void chairsOnlyTouchTheirAreaAndGladiatorDashNeedsTheGdSwitch() {
    var audit = new AuditLog(database.db());
    UUID serviceEvent = event("Service", 1, false), meeting = event(null, 0, true);
    events.bulkType(service, new EventService.BulkType(List.of(serviceEvent), "Service", 2), audit);
    assertThrows(ApiException.class, () -> events.bulkType(service, new EventService.BulkType(List.of(serviceEvent), "Leadership", 1), audit));
    assertThrows(ApiException.class, () -> events.bulkType(service, new EventService.BulkType(List.of(meeting), "Service", 1), audit), "typeless meetings are President/VP only");
    assertThrows(ApiException.class, () -> events.bulkType(fundraising, new EventService.BulkType(List.of(serviceEvent), "Gladiator Dash", null), audit));
    assertThrows(ApiException.class, () -> events.bulkType(social, new EventService.BulkType(List.of(serviceEvent), "Service", 1), audit));
    events.bulkType(president, new EventService.BulkType(List.of(serviceEvent), "Gladiator Dash", null), audit);
  }
```

- [ ] **Step 2: Run.** Expected: the three new tests pass (the service code exists from Task 2). If
  `requireEventCategory` throws something other than `ApiException`, assert that type instead.

- [ ] **Step 3: Route and edit permission.** In `PolicyController`, change `editEvent`'s check to cover typed edits
  and typeless mandatory ones:

```java
    var officer = access.event(user, id);
    if (Boolean.TRUE.equals(input.earnsPoints())) access.checkEventCategory(officer, input.category());
    else if (Boolean.TRUE.equals(input.mandatory())) access.checkEventCategory(officer, null);
    return events.edit(officer, id, input, audit);
```

and add the bulk route below it:

```java
  /** Bulk "Edit events": one type and points for many events (spec decisions 17–19). */
  @PostMapping("/events/bulk-type")
  Object bulkType(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody EventService.BulkType input) {
    return events.bulkType(access.officer(user), input, audit);
  }
```

(`MemberAccess.officer(OidcUser)` returns the `Member`.)

- [ ] **Step 4: Run** `mvn … test "-Dtest=EventTypesTest,PolicyDatabaseTest"`. Expected: pass.
- [ ] **Step 5: Commit** ("Bulk Edit events route; edit checks the type's permission").

---

### Task 4: Frontend types and permissions

**Files:**
- Create: `frontend/src/features/events/types.ts`
- Modify: `frontend/src/app/session.tsx:28-36`
- Modify: `frontend/src/features/officer/api.ts` (`NewEvent.category`, new `bulkType`)

- [ ] **Step 1: `types.ts`:**

```ts
/** Event types (spec decision 18). Only the first three carry points. */
export const EVENT_TYPES = ['Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Sponsorship Blitz'] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export const POINT_TYPES: readonly string[] = ['Service', 'Brotherhood', 'Leadership'];
export const isPointType = (t: string | null | undefined) => !!t && POINT_TYPES.includes(t);
```

- [ ] **Step 2: `session.tsx`**, replace `canEventCategory` with the server's rule:

```ts
  const canEventCategory = (category: string | null | undefined) => {
    if (can('events_all')) return true;
    if (!category) return false;
    if (category === 'Gladiator Dash' || category === 'Sponsorship Blitz') return can('gd');
    return perms.includes('events_' + category.toLowerCase());
  };
```

- [ ] **Step 3: `api.ts`:** change `category: string;` in `NewEvent` to `category: string | null;` and add:

```ts
export const bulkType = (body: {eventIds: string[]; type: string; points: number | null}) =>
  api.post<{updated: number; withCheckIns: number}>('/api/officer/events/bulk-type', body);
```

- [ ] **Step 4: Typecheck.** **Step 5: Commit** ("Frontend: event types and their permissions").

---

### Task 5: Type choice in the edit and create forms

**Files:**
- Modify: `frontend/src/features/officer/EditEventSheet.tsx`
- Modify: `frontend/src/features/officer/EventManager.tsx` (`CreateEventSheet`, lines ~276–286 and the submit body)

- [ ] **Step 1: Edit form.**
  - Replace the `categories` line and the `earns` state with:

```tsx
  const types = EVENT_TYPES.filter((t) => perms.canEventCategory(t) || t === event.category);
  const [type, setType] = useState<string>(event.kind === 'CALENDAR' && !startWithPoints ? '' : (event.category ?? (startWithPoints ? types[0] ?? '' : '')));
  const [mandatory, setMandatory] = useState(!!event.mandatory);
  const earns = type !== '' || mandatory; // has check-in
```

  - In `submit`, send:

```tsx
        earnsPoints: type !== '',
        category: type || null,
        points: isPointType(type) ? Number(f.get('points')) : null,
        mandatory,
        lateAfter: earns && !allDay && f.get('lateAfter') ? new Date(String(f.get('lateAfter'))).toISOString() : null,
```

  - Replace the "Earns points" checkbox and the `{earns && (<fieldset …>)}` block with:

```tsx
        <Field label="Type" className="wide" hint="Service, Brotherhood and Leadership earn points. Gladiator Dash and Sponsorship Blitz count toward Gladiator Dash.">
          <select value={type} onChange={(e) => setType(e.target.value)} disabled={wasPoints && checkIns > 0 && type === ''}>
            <option value="">None</option>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        {isPointType(type) && (
          <Field label="Points">
            <input name="points" type="number" min={0} max={1000} step={1} required defaultValue={event.points || 1} />
          </Field>
        )}
        <label className="checkbox-label wide">
          <input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} />
          <span>
            Mandatory event
            <span className="small muted check-hint">Members who don't check in see it as missed. Works with or without points.</span>
          </span>
        </label>
        {earns && !allDay && (
          <Field label="Late after" optional className="wide" hint="Check-ins after this time are labeled Late. Leave blank for no late cutoff.">
            <input name="lateAfter" type="datetime-local" defaultValue={toLocalInput(event.late_after)} />
          </Field>
        )}
        {!earns && <p className="muted small wide">On the calendar only: no check-in and no points.</p>}
        {checkIns > 0 && (
          <p className="muted small wide">
            {checkIns} {checkIns === 1 ? 'member has' : 'members have'} already checked in. They keep what they got; adjust theirs from Members if needed.
          </p>
        )}
```

  Import `EVENT_TYPES, isPointType` from `@/features/events/types`. The sheet's `description` uses `earns` as
  before.

- [ ] **Step 2: Create form.** Replace the Category and Points fields with a type select (`name="category"`) that has
  a first option `<option value="">None (attendance only)</option>` followed by
  `EVENT_TYPES.filter((t) => perms.canEventCategory(t))`. Use a `type` state like the edit form. Show Points only
  when `isPointType(type)`. In the submit body, send `category: type || null` and
  `points: isPointType(type) ? Number(f.get('points')) : 0`.

- [ ] **Step 3: Typecheck**, then run `npx playwright test e2e/events.spec.ts e2e/calendar-events.spec.ts e2e/event-time.spec.ts --workers=2`.
  Expected: pass, or failures only where a test ticks "Earns points"; change those to
  `selectOption({label: 'Service'})` on the **Type** select.
- [ ] **Step 4: Commit** ("Event forms: one Type choice; mandatory with or without points").

---

### Task 6: Bulk "Edit events"

**Files:**
- Create: `frontend/src/features/officer/BulkTypeSheet.tsx`
- Modify: `frontend/src/features/officer/EventManager.tsx`
- Modify: `frontend/src/styles/screens.css` (append)

- [ ] **Step 1: `BulkTypeSheet.tsx`:**

```tsx
import {useState, type FormEvent} from 'react';
import {useSession} from '@/app/session';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {EVENT_TYPES, isPointType} from '@/features/events/types';
import {bulkType} from '@/features/officer/api';

/** Bulk "Edit events" (spec decisions 17–19): one type, and points for point types. Nothing else changes. */
export function BulkTypeSheet({ids, checkedIn, onClose, onSaved}: {ids: string[]; checkedIn: number; onClose: () => void; onSaved: () => void}) {
  const {perms} = useSession();
  const types = EVENT_TYPES.filter((t) => perms.canEventCategory(t));
  const [type, setType] = useState<string>(types[0] ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const points = isPointType(type) ? Number(new FormData(e.currentTarget).get('points')) : null;
    setBusy(true);
    setError('');
    try {
      const result = await bulkType({eventIds: ids, type, points});
      toast.success(
        `${result.updated} ${result.updated === 1 ? 'event' : 'events'} updated` +
          (result.withCheckIns > 0 ? `. ${result.withCheckIns} already had check-ins; those members keep their points.` : ''),
      );
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open onClose={onClose} title={`Edit ${ids.length} ${ids.length === 1 ? 'event' : 'events'}`} description="Sets the type and points on every selected event. Times, mandatory and everything else stay as they are.">
      <form className="form-grid" onSubmit={submit}>
        <Field label="Type" className="wide">
          <select value={type} onChange={(e) => setType(e.target.value)} required>
            {types.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        {isPointType(type) && (
          <Field label="Points for each event" className="wide">
            <input name="points" type="number" min={0} max={1000} step={1} defaultValue={1} required />
          </Field>
        )}
        {checkedIn > 0 && (
          <p className="muted small wide">
            {checkedIn} of the selected {checkedIn === 1 ? 'event already has' : 'events already have'} check-ins. Those members keep the points they got.
          </p>
        )}
        {error && (
          <div className="wide">
            <ErrorMessage message={error} />
          </div>
        )}
        <footer className="modal-foot wide">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || !type}>{busy ? 'Saving…' : `Save ${ids.length} ${ids.length === 1 ? 'event' : 'events'}`}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
```

- [ ] **Step 2: Select mode in `EventManager`.** Add state and helpers after the existing `useState`s:

```tsx
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const editable = (e: EventRow) => perms.canEvent(e);
  const stopSelecting = () => { setSelecting(false); setSelected(new Set()); };
```

  Replace the heading's single button with:

```tsx
        {perms.canRunEvents && (
          <div className="button-row">
            {selecting ? (
              <Button variant="outline" onClick={stopSelecting}>Cancel</Button>
            ) : (
              <Button variant="outline" onClick={() => setSelecting(true)}>Edit events</Button>
            )}
            {!selecting && (
              <Button onClick={() => setCreating(true)}>
                <Plus size={18} aria-hidden="true" />
                Create event
              </Button>
            )}
          </div>
        )}
```

  While `selecting`, put this above the `DataTable`:

```tsx
        {selecting && (
          <label className="checkbox-label select-all">
            <input
              type="checkbox"
              checked={rows.filter(editable).length > 0 && rows.filter(editable).every((e) => selected.has(e.id))}
              onChange={(ev) => setSelected(ev.target.checked ? new Set([...selected, ...rows.filter(editable).map((e) => e.id)]) : new Set([...selected].filter((id) => !rows.some((e) => e.id === id))))}
            />
            Select all shown ({rows.filter(editable).length})
          </label>
        )}
```

  and add a first column to `columns` only while selecting:

```tsx
              ...(selecting ? [{
                header: 'Select',
                cell: (e: EventRow) => editable(e)
                  ? <input type="checkbox" aria-label={'Select ' + e.title} checked={selected.has(e.id)} onChange={() => toggle(e.id)} />
                  : <span className="muted small" title="Your position can't change this event">Locked</span>,
              }] : []),
```

  After the table section, the bar and the sheet:

```tsx
      {selecting && selected.size > 0 && (
        <div className="bulk-bar" role="region" aria-label="Selected events">
          <span>{selected.size} selected</span>
          <Button onClick={() => setBulkOpen(true)}>Edit events</Button>
        </div>
      )}
      {bulkOpen && (
        <BulkTypeSheet
          ids={[...selected]}
          checkedIn={all.filter((e) => selected.has(e.id) && (e.attendee_count ?? 0) > 0).length}
          onClose={() => setBulkOpen(false)}
          onSaved={() => { setBulkOpen(false); stopSelecting(); live.refresh(); }}
        />
      )}
```

  Change the search box's label from "Search events" to "Search events" (unchanged) and its placeholder to
  "Event name, e.g. Still Creek". Selections persist across searches (the set is independent of the filter).

- [ ] **Step 3: Styles.** Append:

```css
/* ---------- Bulk Edit events (Phase 2) ---------- */
.select-all{margin:4px 0 12px}
.bulk-bar{position:sticky;bottom:calc(72px + env(safe-area-inset-bottom));z-index:30;display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;padding:10px 12px 10px 16px;border:1px solid var(--line);border-radius:var(--radius-lg);background:var(--surface);box-shadow:var(--shadow-pop);font-weight:650}
@media(min-width:761px){.bulk-bar{bottom:16px}}
```

- [ ] **Step 4: Typecheck.** **Step 5: Commit** ("Officer Portal: Edit events selects many and sets type and points").

---

### Task 7: Officer tools on the member event page

**Files:**
- Create: `frontend/src/features/officer/SharePanel.tsx`
- Modify: `frontend/src/features/officer/EventAttendance.tsx` (the `share` state, `showShare`, `replaceShare`,
  `qrVersion`, and the `{share && (…)}` block)
- Create: `frontend/src/features/events/OfficerEventTools.tsx`
- Modify: `frontend/src/features/events/EventDetail.tsx`

- [ ] **Step 1: Move the QR and link block into `SharePanel.tsx`.** Cut `EventAttendance`'s "Show link and QR"
  button, its `share`/`qrVersion` state, `showShare`, `replaceShare`, the `link` constant and the `{share && (…)}`
  block. Paste them into a component:

```tsx
/** Show link and QR for one event (officers only), with Copy, Download and Replace. Used on the officer event page and the member event page. */
export function SharePanel({event, manage}: {event: Pick<EventRow, 'id' | 'title' | 'opens_at' | 'closes_at'>; manage: boolean}) {
  // the moved state, handlers and JSX, unchanged
}
```

  In `EventAttendance`, render `<SharePanel event={event} manage={manage} />` where the button and block were. Keep
  the Edit and Password buttons beside it. Run `npx playwright test e2e/officer.spec.ts e2e/event-link.spec.ts` and
  expect them to still pass (same labels, same behaviour).

- [ ] **Step 2: `OfficerEventTools.tsx`:**

```tsx
import {useState} from 'react';
import {Pencil, Users} from 'lucide-react';
import {useSession} from '@/app/session';
import {Button} from '@/components/ui/button';
import type {MemberEvent} from '@/features/events/api';
import {EditEventSheet} from '@/features/officer/EditEventSheet';
import {officerPaths, type EventAttendanceResponse} from '@/features/officer/api';
import {SharePanel} from '@/features/officer/SharePanel';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

/**
 * Officer tools right on the event page (spec decisions 21–22): Show QR and link, Assign/Change points (the edit
 * form), Edit event, and the check-in count. Only for officers who manage this event's type; members never see it,
 * and the server checks the same permission on every call.
 */
export function OfficerEventTools({event, onChanged}: {event: MemberEvent; onChanged: () => void}) {
  const {perms} = useSession();
  const allowed = perms.canEvent({kind: event.kind, category: event.category});
  const live = useLiveQuery<EventAttendanceResponse>(allowed ? officerPaths.eventAttendance(event.id) : null);
  const [editing, setEditing] = useState<'points' | 'event' | null>(null);
  if (!allowed) return null;
  const row = live.data?.event;
  const count = typeof live.data?.validCount === 'number' ? live.data.validCount : null;
  const calendarOnly = event.kind === 'CALENDAR';
  return (
    <section className="panel officer-tools" aria-labelledby="officer-tools-title">
      <h2 id="officer-tools-title">Officer tools</h2>
      <div className="button-row">
        {!calendarOnly && row && <SharePanel event={row} manage />}
        <Button variant="outline" onClick={() => setEditing('points')}>{calendarOnly ? 'Assign points' : 'Change type or points'}</Button>
        <Button variant="outline" onClick={() => setEditing('event')}>
          <Pencil size={16} aria-hidden="true" /> Edit event
        </Button>
        {!calendarOnly && (
          <Link to={'/officer/events/' + event.id} className="officer-tools-count">
            <Users size={16} aria-hidden="true" /> {count === null ? 'Check-ins' : `${count} checked in`}
          </Link>
        )}
      </div>
      {editing && row && (
        <EditEventSheet
          event={row}
          checkIns={count ?? 0}
          startWithPoints={editing === 'points'}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); live.refresh(); onChanged(); }}
        />
      )}
    </section>
  );
}
```

  Match `EditEventSheet`'s real props (read its signature; `checkIns` and `startWithPoints` exist today) and
  `EventAttendanceResponse`'s field names (`event`, `validCount`) in `officer/api.ts` or `officer/types.ts`.

- [ ] **Step 3: Show it.** In `EventDetail.tsx`, directly after the closing `</section>` of the
  `panel event-detail` section, add `<OfficerEventTools event={event} onChanged={live.refresh} />` and import it.

- [ ] **Step 4: Styles.** Append:
  `.officer-tools .button-row{flex-wrap:wrap} .officer-tools-count{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 12px;font-weight:650}`.

- [ ] **Step 5: Typecheck.** **Step 6: Commit** ("Event pages: officer tools for the event's own officers").

---

### Task 8: Browser tests

**Files:**
- Create: `frontend/e2e/event-types.spec.ts`, `frontend/e2e/bulk-edit.spec.ts`, `frontend/e2e/officer-event-tools.spec.ts`
- Modify: `frontend/e2e/support/demo.ts` (officer permissions include `gd`; `/api/officer/events` rows include one
  typeless mandatory meeting and two "Still Creek Basketball" events)

- [ ] **Step 1: `bulk-edit.spec.ts`:**

```ts
import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

test('officers select events by search and set their type and points in one go', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role: 'officer', onWrite: (path, body) => {
    writes.push({path, body});
    return path.endsWith('/bulk-type') ? {updated: 2, withCheckIns: 1} : undefined;
  }});
  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Edit events'}).click();
  await expect(page.getByRole('button', {name: 'Cancel'})).toBeVisible();
  await page.getByLabel('Search events').fill('still creek');
  await page.getByLabel(/Select all shown/).check();
  const bar = page.getByRole('region', {name: 'Selected events'});
  await expect(bar).toContainText('2 selected');
  await bar.getByRole('button', {name: 'Edit events'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit 2 events'});
  await sheet.getByLabel('Type').selectOption('Service');
  await sheet.getByLabel('Points for each event').fill('1');
  await sheet.getByRole('button', {name: 'Save 2 events'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/events/bulk-type')?.body)
    .toEqual({eventIds: expect.arrayContaining([expect.any(String)]), type: 'Service', points: 1});
  await expect(page.getByText('2 events updated. 1 already had check-ins; those members keep their points.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Cancel'})).toHaveCount(0);
});
```

- [ ] **Step 2: `event-types.spec.ts`:** open an event's Edit sheet (Officer Portal → event → Edit event), choose
  **Type: None** with **Mandatory** ticked, and save. Assert the written body includes
  `{earnsPoints: false, category: null, points: null, mandatory: true}`. Then choose **Gladiator Dash**: assert the
  Points field is hidden and the body's `points` is `null`.

- [ ] **Step 3: `officer-event-tools.spec.ts`:**
  - As an officer with `events_all`, open `/events/<id>` and expect the **Officer tools** region with
    "Show link and QR", "Change type or points", "Edit event" and "N checked in".
  - As a member, expect no **Officer tools** region.
  - As a Service chair (permissions `['events_service']` in the `/api/me` mock), expect it on a Service event and
    not on a Leadership one.

- [ ] **Step 4: Run** the three specs plus `officer.spec.ts`, `events.spec.ts`, `positions.spec.ts`,
  `calendar-events.spec.ts`. Then run the full suite: expect 0 failed. Re-run any accessibility-sweep timeout alone.
- [ ] **Step 5: Commit** ("Tests: event types, bulk edit, officer tools").

---

### Task 9: Full check, notes, hand-off

- [ ] **Step 1:** Backend full suite without the photo suites (delete `backend/target/surefire-reports` first; count
  only this run).
- [ ] **Step 2:** Back up the local database (`scripts\backup.ps1`, `scripts\restore-check.ps1`), run
  `scripts\restart.ps1`, and confirm Flyway reports V38 applied. Sign in as an officer, bulk-edit two events, and
  open one as a member and as an officer.
- [ ] **Step 3:** `docs/phase-7-release.md` (what changed, how to check, V38 and its Supabase backup, test results).
- [ ] **Step 4:** Commit; ask Andrew before pushing.

---

## Self-review

- **Spec coverage:**
  - 15 (Social and Fundraising defaults) → Task 1
  - 17 (selecting) → Task 6
  - 18 (one type) → Tasks 1, 2, 4 and 5
  - 19 (past check-ins keep points) → Tasks 2 and 6 (warning and toast)
  - 20 (mandatory without points) → Tasks 1, 2, 3 and 5
  - 21–22 (officer tools, who sees them) → Tasks 2 (permissions) and 7
  - The spec's Phase 2 data section (V38) → Task 1
- **Placeholders:** none. `member_positions`, `AuditLog.record` and `MemberAccess.officer` were checked against the
  code. Two steps still say where to confirm a name: `EditEventSheet`'s props and `EventAttendanceResponse`'s
  fields (Task 7).
- **Names:**
  - `TYPE_PATTERN`, `POINT_TYPES`, `pointsFor` and `BulkType` (`eventIds`, `type`, `points`) are consistent across
    Tasks 2, 3 and 8.
  - The frontend `bulkType` sends the same field names.
  - `EVENT_TYPES` and `isPointType` (Task 4) are used in Tasks 5 and 6. `SharePanel` (Task 7, step 1) is used in
    step 2.
