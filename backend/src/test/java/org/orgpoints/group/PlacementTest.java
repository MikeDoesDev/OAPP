package org.orgpoints.group;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

class PlacementTest {
  static final UUID NEW = UUID.fromString("10000000-0000-4000-8000-000000000001");
  static final UUID WAITING = UUID.fromString("10000000-0000-4000-8000-000000000002");
  static final UUID ASSIGNED = UUID.fromString("10000000-0000-4000-8000-000000000003");
  static final UUID FALL = UUID.fromString("20000000-0000-4000-8000-000000000001");
  static final UUID SPRING = UUID.fromString("20000000-0000-4000-8000-000000000002");
  static final UUID OAK = UUID.fromString("30000000-0000-4000-8000-000000000001");
  static final UUID PINE = UUID.fromString("30000000-0000-4000-8000-000000000002");
  static final UUID SPRING_OAK = UUID.fromString("30000000-0000-4000-8000-000000000003");
  static final UUID REQUEST = UUID.fromString("40000000-0000-4000-8000-000000000001");
  static final PlacementService.Status UNASSIGNED = new PlacementService.Status("UNASSIGNED", null, null, null, null);
  static final Instant REQUESTED_AT = Instant.parse("2026-11-10T16:00:00Z");
  static final PlacementService.Status PENDING = new PlacementService.Status("PENDING", REQUEST, REQUESTED_AT, null, null);
  static final PlacementService.Status DIRECT = new PlacementService.Status("ASSIGNED", null, null, null, null);

  static TestDatabase database;
  JdbcTemplate db;
  PlacementService placements;
  MemberAccess.Member founder;
  UUID manager, secondManager;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }

  @BeforeEach void seed() {
    database.reset();
    db = database.db();
    placements = database.bean(PlacementService.class);
    new ResourceDatabasePopulator(new ClassPathResource("fixtures/group-placement.sql")).execute(database.bean(DataSource.class));
    founder = database.member("Founding Officer", "officer");
    var positions = database.bean(Positions.class);
    positions.set(founder, founder.id(), "admin", true);
    manager = database.member("Taylor Manager", "member").id();
    secondManager = database.member("Morgan Manager", "member").id();
    positions.set(founder, manager, "leadership", true);
    positions.set(founder, secondManager, "leadership", true);
  }

  @Test void fixturesMatchMemberAndManagerResponsesAndKeepPointRequestsSeparate() {
    assertEquals(UNASSIGNED, placements.status(NEW, FALL));
    assertEquals(PENDING, placements.status(WAITING, FALL));
    assertEquals(DIRECT, placements.status(ASSIGNED, FALL));
    assertEquals(List.of(new PlacementService.Pending(REQUEST, WAITING, "Alex", "Alex Rivera", 26, REQUESTED_AT)),
        placements.pending(manager, FALL));
    var declined = placements.decide(manager, REQUEST, false, null, "  Ask again next week.  ");
    assertDecision("DECLINED", "Ask again next week.", declined);
    assertConflict("ALREADY_DECIDED", "DECLINED", () -> placements.decide(manager, REQUEST, false, null, "Changed"));
    assertEquals(declined, placements.status(WAITING, FALL));
    assertTrue(placements.pending(manager, FALL).isEmpty());
    var next = placements.request(WAITING, FALL);
    assertEquals("PENDING", next.state());
    assertNull(next.note());
    assertNotEquals(REQUEST, next.requestId());
    assertError(409, () -> placements.decide(manager, REQUEST, true, OAK, null));
    assertEquals("PENDING", db.queryForObject("SELECT status FROM point_requests WHERE member_id = ?", String.class, WAITING));
    assertEquals(0, db.queryForObject("SELECT count(*) FROM join_requests", Integer.class));
  }

  @Test void withdrawalsAreOwnerAndRequestScopedIncludingAfterResubmission() {
    assertError(404, () -> placements.withdraw(NEW, FALL, REQUEST));
    assertError(404, () -> placements.withdraw(WAITING, SPRING, REQUEST));
    assertEquals(UNASSIGNED, placements.withdraw(WAITING, FALL, REQUEST));
    assertEquals(UNASSIGNED, placements.withdraw(WAITING, FALL, REQUEST));
    var replacement = placements.request(WAITING, FALL);
    assertNotEquals(REQUEST, replacement.requestId());
    assertEquals(replacement, placements.withdraw(WAITING, FALL, REQUEST));
    assertConflict("ALREADY_DECIDED", "PENDING", () -> placements.decide(manager, REQUEST, false, null, null));
    assertEquals(replacement, placements.status(WAITING, FALL));
  }

  @Test void pendingQueueIsSemesterScopedAndOldestFirstEvenWhenNamesMatch() {
    var other = placements.request(NEW, FALL);
    // Fix the ordering independently of the machine clock.
    db.update("UPDATE group_placement_requests SET requested_at = ? WHERE id = ?",
        java.sql.Timestamp.from(REQUESTED_AT.minusSeconds(1)), other.requestId());
    assertThrows(DataIntegrityViolationException.class, () -> db.update(
        "INSERT INTO group_placement_requests (id, semester_id, member_id) VALUES (?, ?, ?)", UUID.randomUUID(), FALL, NEW));
    var spring = placements.request(NEW, SPRING);
    var queue = placements.pending(manager, FALL);
    assertEquals(List.of(other.requestId(), REQUEST), queue.stream().map(PlacementService.Pending::id).toList());
    assertEquals(List.of("Alex", "Alex"), queue.stream().map(PlacementService.Pending::name).toList());
    assertEquals("Alex", queue.getFirst().display_name());
    assertNull(queue.getFirst().cc_year());
    assertEquals(List.of(spring.requestId()), placements.pending(manager, SPRING).stream().map(PlacementService.Pending::id).toList());
  }

  @Test void managerPermissionTargetRosterAndSemesterAreEnforced() {
    assertError(403, () -> placements.pending(NEW, FALL));
    assertError(403, () -> placements.assign(NEW, FALL, WAITING, OAK));
    assertError(403, () -> placements.decide(NEW, REQUEST, true, OAK, null));
    assertError(404, () -> placements.decide(manager, UUID.randomUUID(), true, OAK, null));
    assertError(403, () -> placements.decide(manager, REQUEST, true, SPRING_OAK, null));
    assertError(422, () -> placements.decide(manager, REQUEST, true, null, null));
    assertError(422, () -> placements.decide(manager, REQUEST, false, OAK, null));
    assertEquals(PENDING, placements.status(WAITING, FALL));

    db.update("INSERT INTO leadership_officers(member_id, semester_id) VALUES (?, ?)", NEW, SPRING);
    assertTrue(placements.pending(NEW, SPRING).isEmpty());
    assertError(403, () -> placements.pending(NEW, FALL));
    assertError(403, () -> placements.decide(NEW, REQUEST, false, null, null));
    db.update("UPDATE members SET active = false WHERE id = ?", NEW);
    assertError(403, () -> placements.pending(NEW, SPRING));
    assertError(403, () -> placements.assign(NEW, SPRING, WAITING, SPRING_OAK));
    db.update("UPDATE members SET active = false WHERE id = ?", WAITING);
    assertTrue(placements.pending(manager, FALL).isEmpty());
    assertError(403, () -> placements.assign(manager, FALL, WAITING, OAK));
    assertError(403, () -> placements.decide(manager, REQUEST, true, OAK, null));
    assertError(403, () -> placements.request(WAITING, FALL));
    assertError(403, () -> placements.status(WAITING, FALL));
    assertError(404, () -> placements.request(NEW, UUID.randomUUID()));
    assertError(404, () -> placements.pending(manager, UUID.randomUUID()));
  }

  @Test void queueDeclineAndWithdrawalMatchTheClientJson() throws Exception {
    var mvc = MockMvcBuilders.standaloneSetup(new PlacementController(database.bean(MemberAccess.class), placements))
        .setControllerAdvice(new ApiErrors()).setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver()).build();
    String decision = "/api/leadership/placements/" + REQUEST;
    String request = "/api/group/" + FALL + "/placement";
    try {
      signIn("taylor.manager@example.com");
      mvc.perform(get("/api/leadership/" + FALL + "/placements")).andExpect(status().isOk())
          .andExpect(jsonPath("$[0].id").value(REQUEST.toString())).andExpect(jsonPath("$[0].member_id").value(WAITING.toString()))
          .andExpect(jsonPath("$[0].name").value("Alex")).andExpect(jsonPath("$[0].display_name").value("Alex Rivera"))
          .andExpect(jsonPath("$[0].cc_year").value(26)).andExpect(jsonPath("$[0].requested_at").value(REQUESTED_AT.toString()));
      mvc.perform(post(decision + "/approve").contentType("application/json").content("{}"))
          .andExpect(status().is(422)).andExpect(jsonPath("$.code").value("INVALID_GROUP"));
      mvc.perform(post(decision + "/decline").contentType("application/json").content("{\"note\":\"" + "x".repeat(501) + "\"}"))
          .andExpect(status().is(422)).andExpect(jsonPath("$.code").value("INVALID_NOTE"))
          .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("500")));
      assertEquals(PENDING, placements.status(WAITING, FALL));
      String note = "x".repeat(500);
      mvc.perform(post(decision + "/decline").contentType("application/json").content("{\"note\":\"" + note + "\"}"))
          .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("DECLINED"));
      mvc.perform(post(decision + "/approve").contentType("application/json").content("{\"groupId\":\"" + OAK + "\"}"))
          .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ALREADY_DECIDED"))
          .andExpect(jsonPath("$.state").value("DECLINED"));
      signIn("alex.waiting@example.com");
      mvc.perform(post(request + "/withdraw").contentType("application/json").content("{\"requestId\":\"" + REQUEST + "\"}"))
          .andExpect(status().isOk()).andExpect(jsonPath("$.state").value("DECLINED"))
          .andExpect(jsonPath("$.requestId").value(REQUEST.toString())).andExpect(jsonPath("$.requestedAt").value(REQUESTED_AT.toString()))
          .andExpect(jsonPath("$.decidedAt").isString()).andExpect(jsonPath("$.note").value(note));
      mvc.perform(post(request).contentType("application/json").content("{}"))
          .andExpect(status().isOk()).andExpect(jsonPath("$.state").value("PENDING"));
    } finally {
      SecurityContextHolder.clearContext();
    }
  }

  private static void signIn(String email) {
    var principal = user(email);
    SecurityContextHolder.getContext().setAuthentication(
        UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.getAuthorities()));
  }

  @Test void declineNoteCanBeOmittedOrBlankAndTheDatabaseAlsoEnforcesTheLimit() {
    assertThrows(DataIntegrityViolationException.class, () -> db.update("""
        UPDATE group_placement_requests SET state = 'DECLINED', decided_by = ?, decided_at = now(), note = ?
        WHERE id = ?""", manager, "x".repeat(501), REQUEST));
    assertDecision("DECLINED", null, placements.decide(manager, REQUEST, false, null, "   "));
    var next = placements.request(WAITING, FALL);
    assertNull(placements.decide(manager, next.requestId(), false, null, null).note());
  }

  @Test void groupHomeUsesOneSnapshotWhenAssignmentCommitsBetweenItsReads() {
    var transactions = database.bean(PlatformTransactionManager.class);
    var writer = new TransactionTemplate(transactions);
    writer.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    var goals = new GoalService(db, database.clock()) {
      @Override public Map<String, Object> home(UUID member, UUID semester) {
        var result = super.home(member, semester);
        writer.executeWithoutResult(tx -> {
          PlacementTest.this.db.execute("SET LOCAL lock_timeout = '5s'");
          placements.assign(manager, semester, member, OAK);
        });
        return result;
      }
    };
    var access = database.bean(MemberAccess.class);
    var viewer = user("alex.waiting@example.com");
    var before = new GoalController(access, goals, placements, transactions).home(viewer, FALL);
    assertEquals(Map.of("assigned", false, "memberId", WAITING, "placement", PENDING), before);
    var after = new GoalController(access, database.bean(GoalService.class), placements, transactions).home(viewer, FALL);
    assertEquals(true, after.get("assigned"));
    assertEquals(Map.of("id", OAK, "name", "Oak"), after.get("group"));
    assertDecision("ASSIGNED", null, (PlacementService.Status) after.get("placement"));
  }

  @Test void directAssignmentResolvesTheRequestAndStaleDecisionsCannotMoveTheMember() {
    var leadership = leadership();
    var actor = user("taylor.manager@example.com");
    assertEquals(Map.of("status", "ASSIGNED"), leadership.assign(actor, FALL, new LeadershipController.Assignment(OAK, WAITING)));
    var result = placements.status(WAITING, FALL);
    assertDecision("ASSIGNED", null, result);
    assertEquals(OAK, assignedGroup(WAITING));
    placements.assign(manager, FALL, WAITING, OAK);
    assertEquals(result, placements.status(WAITING, FALL));
    assertConflict("ALREADY_ASSIGNED", "ASSIGNED", () -> placements.request(WAITING, FALL));
    assertTrue(placements.pending(manager, FALL).isEmpty());
    assertEquals(result, placements.withdraw(WAITING, FALL, REQUEST));
    assertError(409, () -> placements.decide(secondManager, REQUEST, true, PINE, null));
    assertError(409, () -> placements.decide(secondManager, REQUEST, false, null, null));
    placements.assign(manager, FALL, WAITING, PINE);
    assertEquals(DIRECT, placements.status(WAITING, FALL));
    assertEquals(PINE, assignedGroup(WAITING));
    assertError(409, () -> placements.decide(secondManager, REQUEST, true, OAK, null));
  }

  @Test void onlyActualAssignmentUnlocksGoalsPhotosAndFeedAndChallengeEntriesStayFrozen() {
    var goals = database.bean(GoalService.class);
    var challenges = database.bean(ChallengeService.class);
    var leadership = leadership();
    var viewer = user("alex.waiting@example.com");
    var today = LocalDate.now(database.clock());
    UUID goal = goals.create(ASSIGNED, FALL, new GoalService.NewGoal("Read a chapter", "DONE", null, null, null, null, null, null));
    UUID photo = UUID.randomUUID();
    db.update("INSERT INTO goal_photos(id,goal_id,member_id,image) VALUES (?,?,?,?)", photo, goal, ASSIGNED, new byte[]{1, 2, 3});
    UUID challenge = challenges.publish(manager, FALL,
        new ChallengeService.NewChallenge("Read", "Read together", "count", "chapters", BigDecimal.ONE, today, today, null));

    assertEquals(Map.of("assigned", false, "memberId", WAITING), goals.home(WAITING, FALL));
    assertError(403, () -> leadership.photo(viewer, photo));
    assertError(403, () -> goals.comment(WAITING, goal, new GoalService.Comment("Hello")));
    var approved = placements.decide(manager, REQUEST, true, OAK, null);
    assertDecision("ASSIGNED", null, approved);
    assertConflict("ALREADY_DECIDED", "ASSIGNED", () -> placements.decide(manager, REQUEST, true, OAK, null));
    assertEquals(manager, db.queryForObject("SELECT decided_by FROM group_placement_requests WHERE id = ?", UUID.class, REQUEST));
    var home = goals.home(WAITING, FALL);
    assertEquals(true, home.get("assigned"));
    assertFalse(((List<?>) home.get("feed")).isEmpty());
    goals.comment(WAITING, goal, new GoalService.Comment("Hello"));
    assertArrayEquals(new byte[]{1, 2, 3}, leadership.photo(viewer, photo).getBody());
    assertError(403, () -> challenges.log(WAITING, challenge, new ChallengeService.NewLog(today, BigDecimal.ONE, null)));
  }

  @Test void concurrentTapsAndCompetingManagersProduceOneRequestAndOneDecision() throws Exception {
    var taps = race(() -> placements.request(NEW, FALL), () -> placements.request(NEW, FALL));
    assertEquals(taps.getFirst(), taps.getLast());
    UUID id = taps.getFirst().requestId();
    var outcomes = race(
        () -> httpStatus(() -> placements.decide(manager, id, true, OAK, null)),
        () -> httpStatus(() -> placements.decide(secondManager, id, true, PINE, null)));
    assertEquals(List.of(200, 409), outcomes.stream().sorted().toList());
    var result = placements.status(NEW, FALL);
    assertEquals(id, result.requestId());
    assertEquals("ASSIGNED", result.state());
    assertEquals(taps.getFirst().requestedAt(), result.requestedAt());
    assertNotNull(result.decidedAt());
    assertNull(result.note());
    assertEquals(outcomes.getFirst() == 200 ? OAK : PINE, assignedGroup(NEW));
    assertEquals(outcomes.getFirst() == 200 ? manager : secondManager,
        db.queryForObject("SELECT decided_by FROM group_placement_requests WHERE id = ?", UUID.class, id));
    assertEquals(1, db.queryForObject("SELECT count(*) FROM group_placement_requests WHERE member_id = ?", Integer.class, NEW));
  }

  @Test void directAssignmentRacingARequestAlwaysLeavesAnAssignedMemberAndAnEmptyQueueEntry() throws Exception {
    var outcomes = race(() -> httpStatus(() -> placements.request(NEW, FALL)),
        () -> httpStatus(() -> placements.assign(manager, FALL, NEW, OAK)));
    assertEquals(200, outcomes.getLast());
    assertEquals(OAK, assignedGroup(NEW));
    var status = placements.status(NEW, FALL);
    assertEquals("ASSIGNED", status.state());
    if (outcomes.getFirst() == 200) {
      assertNotNull(status.requestId());
      assertNotNull(status.decidedAt());
    } else {
      assertEquals(409, outcomes.getFirst());
      assertEquals(DIRECT, status);
    }
    assertTrue(placements.pending(manager, FALL).stream().noneMatch(r -> NEW.equals(r.member_id())));
  }

  @Test void withdrawalAndApprovalCannotBothChangeTheRequest() throws Exception {
    var outcomes = race(() -> placements.withdraw(WAITING, FALL, REQUEST).state(), () -> {
      try {
        return placements.decide(manager, REQUEST, true, OAK, null).state();
      } catch (PlacementService.PlacementConflict ex) {
        assertEquals("ALREADY_DECIDED", ex.code);
        assertEquals("UNASSIGNED", ex.currentState);
        return "UNASSIGNED";
      }
    });
    assertEquals(outcomes.getFirst(), outcomes.getLast());
    assertEquals(outcomes.getFirst(), placements.status(WAITING, FALL).state());
    if ("ASSIGNED".equals(outcomes.getFirst())) {
      assertEquals(OAK, assignedGroup(WAITING));
    } else {
      assertEquals(UNASSIGNED, placements.status(WAITING, FALL));
      assertEquals(0, db.queryForObject("SELECT count(*) FROM group_members WHERE member_id = ?", Integer.class, WAITING));
    }
    assertTrue(placements.pending(manager, FALL).isEmpty());
  }

  @Test void approvalRollsBackMembershipIfRecordingTheDecisionFails() {
    db.execute("ALTER TABLE group_placement_requests ADD CONSTRAINT test_reject_approval CHECK (state <> 'APPROVED')");
    try {
      assertThrows(DataIntegrityViolationException.class, () -> placements.decide(manager, REQUEST, true, OAK, null));
      assertEquals(PENDING, placements.status(WAITING, FALL));
      assertEquals(0, db.queryForObject("SELECT count(*) FROM group_members WHERE member_id = ?", Integer.class, WAITING));
    } finally {
      db.execute("ALTER TABLE group_placement_requests DROP CONSTRAINT test_reject_approval");
    }
  }

  @Test void writesRacingSemesterClosureWaitForItsCommitAndHistoricalRecordsRemainReadable() throws Exception {
    var error = decisionWaitingOn(() -> db.update("UPDATE semesters SET closed_at = now() WHERE id = ?", FALL));
    assertEquals(409, error.status.value());
    assertEquals("SEMESTER_CLOSED", error.code);
    assertEquals(PENDING, placements.status(WAITING, FALL));
    assertEquals(1, placements.pending(manager, FALL).size());
    assertError(409, () -> placements.request(NEW, FALL));
    assertError(409, () -> placements.withdraw(WAITING, FALL, REQUEST));
    assertError(409, () -> placements.assign(manager, FALL, WAITING, OAK));
    assertEquals(UNASSIGNED, placements.status(WAITING, SPRING));
    assertEquals("PENDING", placements.request(WAITING, SPRING).state());
    assertEquals(PENDING, placements.status(WAITING, FALL));
  }

  @Test void decisionRechecksLeadershipAccessAfterConcurrentRevocation() throws Exception {
    var error = decisionWaitingOn(() -> database.bean(Positions.class).set(founder, manager, "leadership", false));
    assertEquals(403, error.status.value());
    assertEquals("GROUP_ACCESS", error.code);
    assertEquals(PENDING, placements.status(WAITING, FALL));
    assertError(403, () -> placements.pending(manager, FALL));
    assertEquals(1, placements.pending(secondManager, FALL).size());
  }

  private ApiException decisionWaitingOn(Runnable change) throws Exception {
    var tx = new TransactionTemplate(database.bean(PlatformTransactionManager.class));
    try (var executor = Executors.newSingleThreadExecutor()) {
      var result = tx.execute(transaction -> {
        change.run();
        int blocker = db.queryForObject("SELECT pg_backend_pid()", Integer.class);
        var connection = new CompletableFuture<Integer>();
        var writer = executor.submit(() -> assertThrows(ApiException.class, () -> tx.executeWithoutResult(other -> {
          connection.complete(db.queryForObject("SELECT pg_backend_pid()", Integer.class));
          placements.decide(manager, REQUEST, true, OAK, null);
        })));
        int waiting = connection.orTimeout(15, TimeUnit.SECONDS).join();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);
        while (!db.queryForObject("SELECT ? = ANY(pg_blocking_pids(?))", Boolean.class, blocker, waiting)) {
          assertFalse(writer.isDone(), "Decision must wait for the uncommitted change");
          assertTrue(System.nanoTime() < deadline, "Decision never reached the lock");
        }
        return writer;
      });
      return result.get(15, TimeUnit.SECONDS);
    }
  }

  @Test void migratingToV26PreservesExistingMembershipWithoutCreatingRequests() {
    var config = Flyway.configure().dataSource(database.bean(DataSource.class)).schemas("placement_upgrade");
    config.target("25").load().migrate();
    db.update("INSERT INTO placement_upgrade.members(id,email,display_name) VALUES (?,'legacy@example.com','Legacy')", ASSIGNED);
    db.update("INSERT INTO placement_upgrade.semesters(id,name) VALUES (?,'Fall')", FALL);
    db.update("INSERT INTO placement_upgrade.leadership_groups(id,semester_id,name) VALUES (?,?,'Oak')", OAK, FALL);
    db.update("INSERT INTO placement_upgrade.group_members(group_id,semester_id,member_id) VALUES (?,?,?)", OAK, FALL, ASSIGNED);
    config.target("26").load().migrate();
    var tx = new TransactionTemplate(database.bean(PlatformTransactionManager.class));
    tx.executeWithoutResult(transaction -> {
      db.execute("SET LOCAL search_path TO placement_upgrade");
      assertEquals(DIRECT, placements.status(ASSIGNED, FALL));
      assertEquals(0, db.queryForObject("SELECT count(*) FROM group_placement_requests", Integer.class));
    });
  }

  private UUID assignedGroup(UUID member) {
    return db.queryForObject("SELECT group_id FROM group_members WHERE member_id = ? AND semester_id = ?",
        UUID.class, member, FALL);
  }

  private void assertDecision(String state, String note, PlacementService.Status actual) {
    Instant decidedAt = db.queryForObject("SELECT decided_at FROM group_placement_requests WHERE id = ?",
        java.sql.Timestamp.class, REQUEST).toInstant();
    assertEquals(new PlacementService.Status(state, REQUEST, REQUESTED_AT, decidedAt, note), actual);
  }

  private static void assertConflict(String code, String state, Runnable action) {
    var ex = assertThrows(PlacementService.PlacementConflict.class, action::run);
    assertEquals(409, ex.status.value());
    assertEquals(code, ex.code);
    assertEquals(state, ex.currentState);
  }

  private LeadershipController leadership() {
    return new LeadershipController(db, database.bean(MemberAccess.class), database.bean(PhotoProcessor.class), placements);
  }

  private static DefaultOidcUser user(String email) {
    var token = new OidcIdToken("test", Instant.now(), Instant.now().plusSeconds(300),
        Map.of("sub", email, "email", email, "email_verified", true));
    return new DefaultOidcUser(List.of(new SimpleGrantedAuthority("ROLE_USER")), token);
  }

  private static int httpStatus(Runnable action) {
    try {
      action.run();
      return 200;
    } catch (ApiException e) {
      return e.status.value();
    }
  }

  private static void assertError(int status, Runnable action) {
    assertEquals(status, assertThrows(ApiException.class, action::run).status.value());
  }

  private static <T> List<T> race(Callable<T> first, Callable<T> second) throws Exception {
    var ready = new CountDownLatch(2);
    var start = new CountDownLatch(1);
    try (var pool = Executors.newFixedThreadPool(2)) {
      var results = List.of(first, second).stream().map(action -> pool.submit(() -> {
        ready.countDown();
        if (!start.await(15, TimeUnit.SECONDS)) throw new AssertionError("Start timeout");
        return action.call();
      })).toList();
      assertTrue(ready.await(15, TimeUnit.SECONDS));
      start.countDown();
      return List.of(results.getFirst().get(15, TimeUnit.SECONDS), results.getLast().get(15, TimeUnit.SECONDS));
    }
  }
}
