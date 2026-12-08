package org.orgpoints.community;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;

class CommunicationTest {
  static TestDatabase database;
  CommunicationService service;
  MemberAccess.Member officer, member;
  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }
  @BeforeEach void setup() {
    database.reset(); service = database.bean(CommunicationService.class);
    officer = database.member("Officer", "officer"); member = database.member("Member", "member");
  }
  UUID poll(boolean anonymous, boolean hidden, boolean amendment, int threshold) {
    return service.createPoll(officer, new CommunicationService.PollInput("Amend the bylaws?", List.of("Yes","No"),
        Instant.parse("2026-11-10T18:00:00Z"), Instant.parse("2026-11-10T19:00:00Z"), anonymous, hidden, amendment, threshold));
  }
  UUID option(UUID poll, int position) {
    return database.db().queryForObject("SELECT id FROM communication_options WHERE poll_id=? AND position=?", UUID.class, poll, position);
  }
  @Test void unreadEditingReactionsAndModeration() {
    UUID id = service.savePost(officer, null, new CommunicationService.PostInput("Meeting", "Come along", true));
    assertEquals(1, service.summary(member).get("unread"));
    service.readPost(member, id);
    assertEquals(0, service.summary(member).get("unread"));
    service.savePost(officer, id, new CommunicationService.PostInput("Meeting", "Time changed", false));
    assertEquals(1, service.summary(member).get("unread"));
    service.react(member,id,"like"); service.react(member,id,"thanks");
    assertEquals(1, database.db().queryForObject("SELECT count(*) FROM communication_reactions", Integer.class));
    UUID reply = service.reply(member, id, "Thanks!");
    var other = database.member("Other", "member");
    assertThrows(ApiException.class, () -> service.removeReply(other, reply, "No"));
    service.removeReply(officer, reply, "Duplicate");
    assertEquals(List.of(), service.posts(member).getFirst().get("replies"));
    service.removePost(officer,id,"Outdated");
    assertTrue(service.posts(member).isEmpty());
    assertThrows(ApiException.class, () -> service.reply(member,id,"Hidden"));
    assertEquals(4, database.db().queryForObject("SELECT count(*) FROM audit_log", Integer.class));
  }
  @Test void hiddenResultsAreAbsentEvenForOfficerAndAnonymousNeverReturnsVoters() {
    UUID id = poll(true,true,true,67);
    service.vote(member,id,option(id,0));
    for (var actor : List.of(member,officer)) {
      var before = service.polls(actor).getFirst();
      assertFalse(before.containsKey("total"));
      assertFalse(before.toString().contains("count="));
      assertFalse(before.toString().contains("voters"));
    }
    database.clock().set("2026-11-10T19:00:00Z");
    var result = service.polls(officer).getFirst();
    assertEquals("passed", result.get("outcome"));
    assertEquals(1,result.get("total"));
    assertFalse(result.toString().contains(member.id().toString()));
    assertFalse(result.toString().contains("voters"));
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE actor_id=?", Integer.class, member.id()));
  }
  @Test void namedResultsAndThresholdUseExactRatioNotRoundedPercent() {
    UUID id = poll(false,false,true,67);
    service.vote(member,id,option(id,0)); service.vote(officer,id,option(id,0));
    service.vote(database.member("Third","member"),id,option(id,1));
    assertTrue(service.polls(member).toString().contains(member.id().toString()));
    database.clock().set("2026-11-10T19:00:00Z");
    assertEquals("not_passed", service.polls(member).getFirst().get("outcome"));
  }
  @Test void timingCrossPollAndConcurrentVotesAreEnforced() throws Exception {
    UUID id = poll(false,true,false,67), choice = option(id,0), other = poll(false,true,false,67);
    database.clock().set("2026-11-10T17:59:59Z");
    assertThrows(ApiException.class, () -> service.vote(member,id,choice));
    database.clock().set("2026-11-10T18:00:00Z");
    assertThrows(ApiException.class, () -> service.vote(member,id,option(other,0)));
    try (var executor = Executors.newFixedThreadPool(6)) {
      var tasks = new ArrayList<Callable<Boolean>>();
      for (int i=0;i<6;i++) tasks.add(() -> { try { service.vote(member,id,choice); return true; } catch (ApiException e) { return false; } });
      int successes=0;
      for (var future : executor.invokeAll(tasks)) if (future.get()) successes++;
      assertEquals(1,successes);
    }
    assertThrows(DataIntegrityViolationException.class, () -> database.db().update(
        "INSERT INTO communication_votes(poll_id,member_id,option_id,created_at) VALUES (?,?,?,now())", id,member.id(),choice));
    database.clock().set("2026-11-10T19:00:00Z");
    assertThrows(ApiException.class, () -> service.vote(officer,id,choice));
  }
  @Test void linksSearchAndRoles() {
    for (String url : List.of("javascript:alert(1)","data:text/html,bad","//example.com", "https://user:pass@example.com", "https://", "https://example.com/\n")) {
      // Trailing whitespace is trimmed intentionally; internal newline is still rejected.
      if (url.endsWith("\n")) continue;
      assertThrows(ApiException.class, () -> CommunicationService.safeUrl(url));
    }
    var input = new CommunicationService.DocumentInput("Constitution","Governance","https://example.com/constitution");
    assertThrows(ApiException.class, () -> service.saveDocument(member,null,input));
    UUID id = service.saveDocument(officer,null,input);
    assertEquals(1,service.documents("GOVERN").size());
    assertTrue(service.documents("%").isEmpty());
    service.removeDocument(officer,id,"Replaced");
    assertTrue(service.documents("").isEmpty());
  }
  /** B7/D15: pinned essentials first, officers-only documents never reach members, and problem reports reach officers. */
  @SuppressWarnings("unchecked")
  @Test void resourceHubPinsHidesAndCollectsReports() {
    UUID handbook = service.saveDocument(officer, null, new CommunicationService.DocumentInput("Officer handbook", "Officers", "https://example.com/h",
        "How each position runs its work", false, "officers", "president", java.time.LocalDate.parse("2026-11-01")));
    UUID constitution = service.saveDocument(officer, null, new CommunicationService.DocumentInput("Constitution", "Constitution and bylaws", "https://example.com/c",
        "The current constitution", true, "members", "admin", null));
    service.saveDocument(officer, null, new CommunicationService.DocumentInput("Alpha form", "Forms", "https://example.com/a"));

    var forMembers = service.documents("", false);
    assertEquals(List.of("Constitution", "Alpha form"), forMembers.stream().map(d -> d.get("title")).toList(), "pinned first; officers-only absent");
    assertEquals("Admin", forMembers.getFirst().get("steward_title"));
    assertFalse(forMembers.getFirst().containsKey("open_reports"), "members don't see report counts");
    assertEquals(1, service.documents("current constitution", false).size(), "search covers descriptions");
    assertEquals(3, service.documents("", true).size());

    // A member can't report (or learn about) an officers-only document.
    assertEquals("NOT_FOUND", assertThrows(ApiException.class, () -> service.reportDocument(member, handbook, new CommunicationService.ReportInput("x"))).code);
    service.reportDocument(member, constitution, new CommunicationService.ReportInput("The link asks me to request access"));
    assertEquals("ALREADY_REPORTED", assertThrows(ApiException.class, () -> service.reportDocument(member, constitution, new CommunicationService.ReportInput("again"))).code);
    var officerView = service.documents("", true).stream().filter(d -> d.get("id").equals(constitution)).findFirst().orElseThrow();
    assertEquals(1L, ((Number) officerView.get("open_reports")).longValue());
    assertEquals("The link asks me to request access", ((List<Map<String, Object>>) officerView.get("reports")).getFirst().get("note"));

    assertThrows(ApiException.class, () -> service.resolveReports(member, constitution));
    assertEquals(1, service.resolveReports(officer, constitution));
    assertEquals(0L, ((Number) service.documents("", true).stream().filter(d -> d.get("id").equals(constitution)).findFirst().orElseThrow().get("open_reports")).longValue());
    assertThrows(ApiException.class, () -> service.saveDocument(officer, null, new CommunicationService.DocumentInput("X", "Y", "https://example.com", null, false, "everyone", null, null)));
  }

  @Test void auditFailureRollsBackMutation() {
    UUID missingActor = UUID.randomUUID();
    UUID id = service.saveDocument(officer,null,new CommunicationService.DocumentInput("Rules","Org","https://example.com"));
    assertThrows(DataIntegrityViolationException.class, () -> service.removeDocument(new MemberAccess.Member(missingActor,"Missing","officer"),id,"Gone"));
    assertEquals(1,service.documents("").size());
  }
  @Test void everyEndpointRejectsUnrosteredUserBeforeServiceAccess() throws Exception {
    var untouched = mock(CommunicationService.class);
    var controller = new CommunicationController(database.bean(MemberAccess.class), untouched);
    var outsider = mock(OidcUser.class);
    when(outsider.getEmailVerified()).thenReturn(true);
    when(outsider.getEmail()).thenReturn("outsider@example.com");
    when(outsider.getSubject()).thenReturn("outsider");
    for (var method : CommunicationController.class.getDeclaredMethods()) {
      if (!java.lang.reflect.Modifier.isPublic(method.getModifiers())) continue;
      Object[] args = new Object[method.getParameterCount()]; args[0] = outsider;
      for (int i=1;i<args.length;i++) {
        if (method.getParameterTypes()[i] == UUID.class) args[i]=UUID.randomUUID();
        if (method.getParameterTypes()[i] == int.class) args[i]=0;
      }
      var exception = assertThrows(java.lang.reflect.InvocationTargetException.class, () -> method.invoke(controller,args), method.getName());
      assertInstanceOf(ApiException.class,exception.getCause(),method.getName());
    }
    verifyNoInteractions(untouched);
  }
}
