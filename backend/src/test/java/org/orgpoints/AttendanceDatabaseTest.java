package org.orgpoints;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.*;
import static org.junit.jupiter.api.Assertions.*;
import org.springframework.context.annotation.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
class AttendanceDatabaseTest {
 static EmbeddedPostgres postgres;
 static AnnotationConfigApplicationContext context;
 JdbcTemplate db; AttendanceService attendance; EventService events;
 UUID member,semester; MemberAccess.Member officer;
 @Configuration @EnableTransactionManagement
 static class Config {
  @Bean DataSourceTransactionManager transactionManager(DataSource source){return new DataSourceTransactionManager(source);}
  @Bean JdbcTemplate db(DataSource source){return new JdbcTemplate(source);}
  @Bean Clock clock(){return Clock.fixed(Instant.parse("2026-11-10T18:00:00Z"),ZoneOffset.UTC);}
  @Bean PasswordGate passwords(JdbcTemplate db,Clock clock){return new PasswordGate(db,clock);}
  @Bean AttendanceService attendance(JdbcTemplate db,Clock clock,PasswordGate passwords){return new AttendanceService(db,clock,passwords);}
  @Bean LeadershipController leadership(JdbcTemplate db,MemberAccess access){return new LeadershipController(db,access,new PhotoProcessor());}
  @Bean RosterService roster(JdbcTemplate db,Clock clock){return new RosterService(db,clock);}
  @Bean EventService events(JdbcTemplate db){return new EventService(db);}
  @Bean MemberAccess memberAccess(JdbcTemplate db){return new MemberAccess(db);}
  @Bean MemberEvents memberEvents(JdbcTemplate db,Clock clock){return new MemberEvents(db,clock);}
  @Bean AbsenceService absences(JdbcTemplate db,Clock clock){return new AbsenceService(db,clock);}
  @Bean OfficerService officers(JdbcTemplate db,AttendanceService attendance){return new OfficerService(db,attendance);}
 }
 @BeforeAll static void start() throws Exception {
  var working=java.nio.file.Path.of("target","embedded-pg").toAbsolutePath();
  java.nio.file.Files.createDirectories(working);
  postgres=EmbeddedPostgres.builder().setOverrideWorkingDirectory(working.toFile())
   .setDataDirectory(working.resolve("data-"+UUID.randomUUID())).setPort(0).start();
  DataSource source=postgres.getPostgresDatabase();
  Flyway.configure().dataSource(source).load().migrate();
  context=new AnnotationConfigApplicationContext();context.registerBean(DataSource.class,()->source);context.register(Config.class);context.refresh();
 }
 @AfterAll static void stop() throws Exception {if(context!=null)context.close();if(postgres!=null)postgres.close();}
 @BeforeEach void seed(){
  db=context.getBean(JdbcTemplate.class);attendance=context.getBean(AttendanceService.class);events=context.getBean(EventService.class);
  db.execute("TRUNCATE attendance,events,members,semesters CASCADE");
  member=UUID.randomUUID();semester=UUID.randomUUID();UUID officerId=UUID.randomUUID();
  db.update("INSERT INTO semesters(id,name) VALUES (?,?)",semester,"Test semester");
  db.update("INSERT INTO members(id,email,display_name,role) VALUES (?,?,?,?)",officerId,"officer@example.com","Officer","officer");
  db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?)",member,"member@example.com","Member");
  officer=new MemberAccess.Member(officerId,"Officer","officer");
 }
 EventService.Created event(){return events.create(officer,new EventService.CreateEvent("Service workday",semester,"Service",2,Instant.parse("2026-11-10T17:00:00Z"),Instant.parse("2026-11-10T19:00:00Z")));}
 org.springframework.security.oauth2.core.oidc.user.OidcUser applicant(String email){var token=new org.springframework.security.oauth2.core.oidc.OidcIdToken("test",Instant.now(),Instant.now().plusSeconds(300),Map.of("sub","new-subject","email",email,"email_verified",true,"name","New Member"));return new org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser(List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_USER")),token);}
 @Test void leadershipCannotReadOtherGroupGoalsAndMembersCannotEditTeammateGoals(){
 var l=context.getBean(LeadershipController.class);var u=applicant("member@example.com");UUID other=UUID.randomUUID(),g1=UUID.randomUUID(),g2=UUID.randomUUID(),goalId=UUID.randomUUID();
 db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?)",other,"other@example.com","Other");
 db.update("INSERT INTO leadership_groups VALUES (?,?,?),(?,?,?)",g1,semester,"A",g2,semester,"B");
 db.update("INSERT INTO group_members VALUES (?,?,?),(?,?,?)",g1,semester,member,g2,semester,other);
 db.update("INSERT INTO leadership_officers VALUES (?,?)",member,semester);
 db.update("INSERT INTO personal_goals(id,group_id,member_id,title,target,due_on) VALUES (?,?,?,?,?,?)",goalId,g2,other,"Private",1,java.time.LocalDate.now());
 assertThrows(ApiException.class,()->l.comment(u,goalId,new LeadershipController.Comment("intrude")));
 assertThrows(ApiException.class,()->l.photos(u,goalId));
 db.update("UPDATE group_members SET group_id=? WHERE member_id=?",g2,member);
 assertThrows(ApiException.class,()->l.progress(u,goalId,new LeadershipController.Update(1,"intrude")));
 assertNotNull(l.comment(u,goalId,new LeadershipController.Comment("Encouragement")));
 }
 @Test void groupInvitationRequiresApprovalAndDeduplicates(){
 var r=context.getBean(RosterService.class);var invite=(Map<?,?>)r.invite(officer.id(),null,7,2);String token=(String)invite.get("token");
 assertEquals("pending",((Map<?,?>)r.join(token,applicant("new@example.com"))).get("status"));
 r.join(token,applicant("new@example.com"));assertEquals(1,db.queryForObject("SELECT uses FROM invitations",Integer.class));
 assertEquals(0,db.queryForObject("SELECT count(*) FROM members WHERE email='new@example.com'",Integer.class));
 UUID request=db.queryForObject("SELECT id FROM join_requests",UUID.class);r.review(officer.id(),request,true);
 assertEquals("member",db.queryForObject("SELECT role FROM members WHERE email='new@example.com'",String.class));
 }
 @Test void personalInvitationRejectsWrongEmailAndRevocation(){var r=context.getBean(RosterService.class);var invite=(Map<?,?>)r.invite(officer.id(),"new@example.com",7,1);String token=(String)invite.get("token");assertThrows(ApiException.class,()->r.join(token,applicant("wrong@example.com")));r.revoke(officer.id(),db.queryForObject("SELECT id FROM invitations",UUID.class));assertThrows(ApiException.class,()->r.join(token,applicant("new@example.com")));}
 @Test void inactiveMemberCannotRejoinAndOfficersCannotBeDeactivated(){var r=context.getBean(RosterService.class);r.deactivate(officer.id(),member);String token=(String)((Map<?,?>)r.invite(officer.id(),"member@example.com",7,1)).get("token");assertThrows(ApiException.class,()->r.join(token,applicant("member@example.com")));assertThrows(ApiException.class,()->r.deactivate(officer.id(),officer.id()));}
 @Test void personalInvitationApprovesVerifiedAccount(){var r=context.getBean(RosterService.class);String token=(String)((Map<?,?>)r.invite(officer.id(),"new@example.com",7,1)).get("token");assertEquals("approved",((Map<?,?>)r.join(token,applicant("new@example.com"))).get("status"));assertEquals("member",db.queryForObject("SELECT role FROM members WHERE email='new@example.com'",String.class));}
 @Test void reusableLinkPreservesOriginalAndDuplicateProtection(){
  var e=event();String link=(String)events.share(e.id()).get("token");
  assertEquals(link,events.share(e.id()).get("token"));
  assertEquals(e.id(),events.preview(link).get("id"));
  assertEquals("ACCEPTED",attendance.checkIn(member,link).status());
  assertEquals("ALREADY_RECORDED",attendance.checkIn(member,e.token()).status());
 }
 @Test void closedEventRejectsSharedLink(){var e=event();String link=(String)events.share(e.id()).get("token");events.close(e.id());assertThrows(ApiException.class,()->attendance.checkIn(member,link));}
 @Test void concurrentCheckInsAwardExactlyOneCredit() throws Exception {
  var event=event();var gate=new CountDownLatch(1);
  try(var executor=Executors.newFixedThreadPool(8)){
   var futures=new ArrayList<Future<AttendanceService.Result>>();
   for(int i=0;i<8;i++)futures.add(executor.submit(()->{gate.await();return attendance.checkIn(member,event.token());}));
   gate.countDown();var results=new ArrayList<AttendanceService.Result>();for(var future:futures)results.add(future.get(15,TimeUnit.SECONDS));
   assertEquals(1,results.stream().filter(r->r.status().equals("ACCEPTED")).count());
   assertEquals(1,results.stream().map(AttendanceService.Result::attendanceId).distinct().count());
  }
  assertEquals(1,db.queryForObject("SELECT count(*) FROM attendance",Integer.class));
  assertEquals(2,db.queryForObject("SELECT sum(awarded_points) FROM attendance",Integer.class));
 }
 @Test void pointsAreSnapshottedAndProgressIsMemberAndSemesterScoped(){
  var event=event();attendance.checkIn(member,event.token());
  db.update("UPDATE events SET points=10 WHERE id=?",event.id());
  assertEquals(2,db.queryForObject("SELECT awarded_points FROM attendance",Integer.class));
  assertTrue(attendance.progress(member,semester).toString().contains("earned=2"));
  assertEquals(List.of(),attendance.history(officer.id(),semester));
  UUID next=UUID.randomUUID();db.update("INSERT INTO semesters(id,name) VALUES (?,?)",next,"Next semester");
  assertEquals(List.of(),attendance.history(member,next));
 }
 @Test void closedEventsAndInactiveMembersCannotCheckIn(){
  var event=event();events.close(event.id());
  assertEquals("CHECK_IN_CLOSED",assertThrows(ApiException.class,()->attendance.checkIn(member,event.token())).code);
  var open=event();db.update("UPDATE members SET active=FALSE WHERE id=?",member);
  assertEquals("FORBIDDEN",assertThrows(ApiException.class,()->attendance.checkIn(member,open.token())).code);
  assertEquals(0,db.queryForObject("SELECT count(*) FROM attendance",Integer.class));
 }
 org.springframework.security.oauth2.core.oidc.user.OidcUser identity(String email,String subject,boolean verified){
  var now=Instant.now();
  var token=new org.springframework.security.oauth2.core.oidc.OidcIdToken("synthetic-test-token",now,now.plusSeconds(300),Map.of("sub",subject,"email",email,"email_verified",verified));
  return new org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser(List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_USER")),token);
 }
 @Test void rosterIdentityIsLinkedButMemberCannotBecomeOfficer(){
  var access=context.getBean(MemberAccess.class);
  var user=identity("member@example.com","google-member",true);
  assertEquals(member,access.require(user).id());
  assertEquals("google-member",db.queryForObject("SELECT google_subject FROM members WHERE id=?",String.class,member));
  assertEquals("FORBIDDEN",assertThrows(ApiException.class,()->access.officer(user)).code);
  assertEquals(officer.id(),access.officer(identity("officer@example.com","google-officer",true)).id());
 }
 @Test void unverifiedOrUnlistedAccountsCannotAccessRoster(){
  var access=context.getBean(MemberAccess.class);
  assertThrows(ApiException.class,()->access.require(identity("member@example.com","google-member",false)));
  assertThrows(ApiException.class,()->access.require(identity("stranger@example.com","google-stranger",true)));
  assertNull(db.queryForObject("SELECT google_subject FROM members WHERE id=?",String.class,member));
 }
 @Test void protectedEventRejectsWrongPasswordsAndNeverExposesHash(){
  var event=events.create(officer,new EventService.CreateEvent("Protected",semester,"Service",2,Instant.parse("2026-11-10T17:00:00Z"),Instant.parse("2026-11-10T19:00:00Z"),"workday"));
  String hash=db.queryForObject("SELECT password_hash FROM events WHERE id=?",String.class,event.id());
  assertNotEquals("workday",hash);assertTrue(hash.startsWith("$2"));
  assertEquals(true,events.preview(event.token()).get("password_required"));assertFalse(events.preview(event.token()).containsKey("password_hash"));
  assertEquals("INCORRECT_PASSWORD",assertThrows(ApiException.class,()->attendance.checkIn(member,event.token(),"wrong")).code);
  assertEquals(0,db.queryForObject("SELECT count(*) FROM attendance",Integer.class));
  assertEquals("ACCEPTED",attendance.checkIn(member,event.token(),"workday").status());
 }
 @Test void passwordAttemptsAreLimitedAndReplacementResetsLimit(){
  var event=events.create(officer,new EventService.CreateEvent("Protected",semester,"Service",2,Instant.parse("2026-11-10T17:00:00Z"),Instant.parse("2026-11-10T19:00:00Z"),"workday"));
  for(int i=0;i<5;i++)assertEquals("INCORRECT_PASSWORD",assertThrows(ApiException.class,()->attendance.checkIn(member,event.token(),"wrong")).code);
  assertEquals("PASSWORD_RATE_LIMITED",assertThrows(ApiException.class,()->attendance.checkIn(member,event.token(),"workday")).code);
  events.replacePassword(event.id(),"new-password");assertEquals("ACCEPTED",attendance.checkIn(member,event.token(),"new-password").status());
 }
 @Test void correctionsAreAuditedReversibleAndDoNotDoubleApply(){
  var service=context.getBean(OfficerService.class);var event=event();
  var request=new OfficerService.Correction(UUID.randomUUID(),member,semester,"Phone failed");
  service.addAttendance(officer,event.id(),request);service.addAttendance(officer,event.id(),request);
  UUID id=db.queryForObject("SELECT id FROM attendance",UUID.class);
  assertEquals(1,db.queryForObject("SELECT count(*) FROM attendance",Integer.class));
  assertEquals("officer",db.queryForObject("SELECT source FROM attendance",String.class));
  var revoke=new OfficerService.StateChange(UUID.randomUUID(),true,"Wrong member");service.setRevoked(officer,id,revoke);service.setRevoked(officer,id,revoke);
  assertEquals("ATTENDANCE_REVOKED",assertThrows(ApiException.class,()->attendance.checkIn(member,event.token())).code);
  assertEquals(java.util.List.of(0,6,6),totals((PacePolicy.Standing)((Map<?,?>)attendance.progress(member,semester).get("categories")).get("Service")));
  service.setRevoked(officer,id,new OfficerService.StateChange(UUID.randomUUID(),false,"Confirmed attendance"));
  assertEquals(java.util.List.of(2,6,4),totals((PacePolicy.Standing)((Map<?,?>)attendance.progress(member,semester).get("categories")).get("Service")));
  assertEquals(3,db.queryForObject("SELECT count(*) FROM point_audit",Integer.class));
 }
 @Test void adjustmentsRejectNegativeTotalsAndEnforceRequestIdentity(){
  var service=context.getBean(OfficerService.class);var request=new OfficerService.Adjustment(UUID.randomUUID(),member,semester,"Service",3,"Approved correction");
  service.adjust(officer,request);service.adjust(officer,request);
  assertEquals(1,db.queryForObject("SELECT count(*) FROM point_adjustments",Integer.class));
  assertEquals(java.util.List.of(3,6,3),totals((PacePolicy.Standing)((Map<?,?>)attendance.progress(member,semester).get("categories")).get("Service")));
  assertEquals("REQUEST_CONFLICT",assertThrows(ApiException.class,()->service.adjust(officer,new OfficerService.Adjustment(request.requestId(),member,semester,"Service",4,"Different request"))).code);
  assertEquals("NEGATIVE_TOTAL",assertThrows(ApiException.class,()->service.adjust(officer,new OfficerService.Adjustment(UUID.randomUUID(),member,semester,"Service",-4,"Too much"))).code);
  assertEquals(1,db.queryForObject("SELECT count(*) FROM point_adjustments",Integer.class));
 }
 @Test void memberCannotUseCorrectionServiceAndOfficerViewsExcludeSecrets(){
  var service=context.getBean(OfficerService.class);var event=event();attendance.checkIn(member,event.token());
  assertThrows(ApiException.class,()->service.adjust(new MemberAccess.Member(member,"Member","member"),new OfficerService.Adjustment(UUID.randomUUID(),member,semester,"Service",1,"Forbidden")));
  assertEquals(1L,service.event(event.id()).get("validCount"));
  assertFalse(service.event(event.id()).toString().contains("password_hash"));
  assertEquals(2L,((Number)service.members(semester).stream().filter(m->m.get("id").equals(member)).findFirst().orElseThrow().get("service")).longValue());
 }
 @Test void everyOfficerEndpointRejectsAnOrdinaryMember(){
  var access=context.getBean(MemberAccess.class);var service=context.getBean(OfficerService.class);
  var controller=new OfficerController(access,service,events);var user=identity("member@example.com","google-member",true);var event=event();
  var correction=new OfficerService.Correction(UUID.randomUUID(),member,semester,"Test");
  var adjustment=new OfficerService.Adjustment(UUID.randomUUID(),member,semester,"Service",1,"Test");
  var state=new OfficerService.StateChange(UUID.randomUUID(),true,"Test");
  var calls=List.<org.junit.jupiter.api.function.Executable>of(
   ()->controller.events(user,semester),()->controller.event(user,event.id()),()->controller.members(user,semester),
   ()->controller.member(user,member,semester),()->controller.password(user,event.id(),new OfficerController.PasswordRequest("secret")),
   ()->controller.add(user,event.id(),correction),()->controller.state(user,UUID.randomUUID(),state),()->controller.adjust(user,adjustment));
  for(var call:calls)assertEquals("FORBIDDEN",assertThrows(ApiException.class,call).code);
  assertEquals(0,db.queryForObject("SELECT count(*) FROM attendance",Integer.class));
  assertEquals(0,db.queryForObject("SELECT count(*) FROM point_audit",Integer.class));
 }
 @Test void parallelRetriedAdjustmentIsAppliedOnlyOnce() throws Exception {
  var service=context.getBean(OfficerService.class);var request=new OfficerService.Adjustment(UUID.randomUUID(),member,semester,"Service",2,"Concurrent retry");
  try(var executor=Executors.newFixedThreadPool(4)){
   var tasks=new ArrayList<Future<?>>();for(int i=0;i<4;i++)tasks.add(executor.submit(()->service.adjust(officer,request)));
   for(var task:tasks)task.get(15,TimeUnit.SECONDS);
  }
  assertEquals(1,db.queryForObject("SELECT count(*) FROM point_adjustments",Integer.class));
  assertEquals(1,db.queryForObject("SELECT count(*) FROM point_audit",Integer.class));
 }
 @Test void revocationCannotMakeAnAdjustedTotalNegativeAndReasonIsRetained(){
  var service=context.getBean(OfficerService.class);var event=event();attendance.checkIn(member,event.token());
  var id=db.queryForObject("SELECT id FROM attendance",UUID.class);
  service.adjust(officer,new OfficerService.Adjustment(UUID.randomUUID(),member,semester,"Service",-1,"Prior correction"));
  assertEquals("NEGATIVE_TOTAL",assertThrows(ApiException.class,()->service.setRevoked(officer,id,new OfficerService.StateChange(UUID.randomUUID(),true,"Would go below zero"))).code);
  assertFalse(db.queryForObject("SELECT revoked FROM attendance WHERE id=?",Boolean.class,id));
  assertEquals("Prior correction",attendance.changes(member,semester).getFirst().get("reason"));
 }

 @Test
 void progressAndOfficerListIncludePaceOnceSemesterHasDates() {
  // No dates yet: totals still work, pace says so.
  var before = (PacePolicy.Standing) ((Map<?, ?>) attendance.progress(member, semester).get("categories")).get("Service");
  assertEquals("NO_DATES", before.pace().status());

  // Clock is fixed at 2026-11-10 (Central). Semester Aug 24 - Dec 13: about 79% elapsed.
  db.update("UPDATE semesters SET starts_on = ?, ends_on = ? WHERE id = ?",
      java.time.LocalDate.of(2026, 8, 24), java.time.LocalDate.of(2026, 12, 13), semester);
  attendance.checkIn(member, event().token(), null); // 2 Service points
  var categories = (Map<?, ?>) attendance.progress(member, semester).get("categories");
  var service = (PacePolicy.Standing) categories.get("Service");
  assertEquals(2, service.earned());
  assertEquals("AT_RISK", service.pace().status(), "2 of 6 with a month left");
  assertEquals(33, service.pace().daysLeft());
  assertEquals(java.util.List.of("Service", "Brotherhood", "Leadership"), java.util.List.copyOf(categories.keySet()));

  var officerRow = context.getBean(OfficerService.class).members(semester).stream()
      .filter(r -> member.equals(r.get("id"))).findFirst().orElseThrow();
  assertEquals("AT_RISK", officerRow.get("service_pace"));
  assertEquals("AT_RISK", officerRow.get("brotherhood_pace"));
 }
 static java.util.List<Integer> totals(PacePolicy.Standing s) { return java.util.List.of(s.earned(), s.required(), s.remaining()); }
 @Test
 void memberEventsShowEachStatusWithoutCheckInSecrets() {
  // Clock: 2026-11-10T18:00Z. "Now" window is 17:00-19:00Z.
  Instant nowOpen = Instant.parse("2026-11-10T17:00:00Z"), nowClose = Instant.parse("2026-11-10T19:00:00Z");
  Instant pastOpen = Instant.parse("2026-11-03T17:00:00Z"), pastClose = Instant.parse("2026-11-03T19:00:00Z");
  Instant nextOpen = Instant.parse("2026-11-17T17:00:00Z"), nextClose = Instant.parse("2026-11-17T19:00:00Z");
  java.util.function.Function<Object[], EventService.Created> make = a -> events.create(officer,
      new EventService.CreateEvent((String) a[0], semester, "Service", 1, (Instant) a[1], (Instant) a[2], "pw".equals(a[4]) ? "secret-pw" : null, (Boolean) a[3], "  Rudder Plaza  "));
  var attended = make.apply(new Object[]{"Attended mandatory", nowOpen, nowClose, true, null});
  make.apply(new Object[]{"Open optional", nowOpen, nowClose, false, "pw"});
  make.apply(new Object[]{"Upcoming", nextOpen, nextClose, true, null});
  make.apply(new Object[]{"Missed mandatory", pastOpen, pastClose, true, null});
  make.apply(new Object[]{"Skipped optional", pastOpen, pastClose, false, null});
  var cancelled = make.apply(new Object[]{"Cancelled", nextOpen, nextClose, true, null});
  var revoked = make.apply(new Object[]{"Revoked", nowOpen, nowClose, false, null});
  attendance.checkIn(member, attended.token(), null);
  attendance.checkIn(member, revoked.token(), null);
  db.update("UPDATE attendance SET revoked = true WHERE event_id = ?", revoked.id());
  events.close(cancelled.id());

  var result = context.getBean(MemberEvents.class).list(member, semester);
  @SuppressWarnings("unchecked") var rows = (List<Map<String, Object>>) result.get("events");
  var byTitle = new HashMap<String, Map<String, Object>>();
  rows.forEach(r -> byTitle.put((String) r.get("title"), r));
  assertEquals("ATTENDED", byTitle.get("Attended mandatory").get("status"));
  assertEquals("OPEN", byTitle.get("Open optional").get("status"));
  assertEquals("UPCOMING", byTitle.get("Upcoming").get("status"));
  assertEquals("MISSED", byTitle.get("Missed mandatory").get("status"));
  assertEquals("NOT_ATTENDED", byTitle.get("Skipped optional").get("status"));
  assertEquals("CANCELLED", byTitle.get("Cancelled").get("status"));
  assertEquals("CREDIT_REMOVED", byTitle.get("Revoked").get("status"));
  assertEquals("Rudder Plaza", byTitle.get("Upcoming").get("location"));
  assertEquals("Missed mandatory", rows.getFirst().get("title"), "oldest first");
  var summary = (Map<?, ?>) result.get("summary");
  assertEquals(2, summary.get("mandatoryHeld"));
  assertEquals(1, summary.get("mandatoryAttended"));
  assertEquals(1, summary.get("unexcused"));
  for (var row : rows) for (String key : row.keySet())
   assertFalse(key.contains("token") || key.contains("password") || key.contains("share"), "leaked " + key);

  // Another member sees the same events with their own statuses.
  UUID other = UUID.randomUUID();
  db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?)", other, "other@example.com", "Other");
  @SuppressWarnings("unchecked") var theirs = (List<Map<String, Object>>) context.getBean(MemberEvents.class).list(other, semester).get("events");
  assertTrue(theirs.stream().filter(r -> "Attended mandatory".equals(r.get("title"))).allMatch(r -> "OPEN".equals(r.get("status"))));

  context.getBean(MemberEvents.class).updateDetails(cancelled.id(), new MemberEvents.Details(false, "   "));
  assertEquals(Boolean.FALSE, db.queryForObject("SELECT mandatory FROM events WHERE id = ?", Boolean.class, cancelled.id()));
  assertNull(db.queryForObject("SELECT location FROM events WHERE id = ?", String.class, cancelled.id()));
 }
 @Test
 void excusedAbsencesFollowTheRulesAndFeedStreaks() {
  var absences = context.getBean(AbsenceService.class);
  var memberEvents = context.getBean(MemberEvents.class);
  java.util.function.BiFunction<String, Object[], EventService.Created> make = (title, a) -> events.create(officer,
      new EventService.CreateEvent(title, semester, "Service", 1, Instant.parse((String) a[0]), Instant.parse((String) a[1]), null, (Boolean) a[2], null));
  // Clock: 2026-11-10T18:00Z
  var lastWeek = make.apply("Chapter (last week)", new Object[]{"2026-11-03T22:00:00Z", "2026-11-04T00:00:00Z", true});
  var monthAgo = make.apply("Chapter (month ago)", new Object[]{"2026-10-06T22:00:00Z", "2026-10-07T00:00:00Z", true});
  var optional = make.apply("Optional social", new Object[]{"2026-11-03T22:00:00Z", "2026-11-04T00:00:00Z", false});
  var today = make.apply("Chapter (today)", new Object[]{"2026-11-10T17:00:00Z", "2026-11-10T19:00:00Z", true});
  var nextWeek = make.apply("Chapter (next week)", new Object[]{"2026-11-17T22:00:00Z", "2026-11-18T00:00:00Z", true});
  attendance.checkIn(member, today.token(), null);

  java.util.function.Function<UUID, String> code = ev -> assertThrows(ApiException.class,
      () -> absences.submit(member, new AbsenceService.NewRequest(ev, "Exam"))).code;
  assertEquals("ABSENCE", code.apply(optional.id()));
  assertEquals("ABSENCE", code.apply(monthAgo.id()), "past the 7-day window");
  assertEquals("ABSENCE", code.apply(today.id()), "already attended");

  UUID first = absences.submit(member, new AbsenceService.NewRequest(lastWeek.id(), "  Family emergency  "));
  assertEquals("ABSENCE", code.apply(lastWeek.id()), "one live request per event");
  UUID other = UUID.randomUUID();
  db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?)", other, "other@example.com", "Other");
  assertThrows(ApiException.class, () -> absences.withdraw(other, first), "cannot withdraw someone else's");
  absences.withdraw(member, first);
  UUID second = absences.submit(member, new AbsenceService.NewRequest(lastWeek.id(), "Family emergency"));
  UUID upcoming = absences.submit(member, new AbsenceService.NewRequest(nextWeek.id(), "Career fair travel"));

  var queue = absences.queue(semester);
  assertEquals(2, queue.size(), "withdrawn requests are hidden");
  assertEquals("PENDING", queue.getFirst().get("status"));
  assertEquals("Member", queue.getFirst().get("member_name"));
  assertEquals(Boolean.FALSE, queue.getFirst().get("attended"));

  assertEquals(400, assertThrows(ApiException.class,
      () -> absences.decide(officer.id(), upcoming, new AbsenceService.Decision(false, " "))).status.value(), "denial needs a note");
  absences.decide(officer.id(), upcoming, new AbsenceService.Decision(false, "Travel was optional"));
  absences.decide(officer.id(), second, new AbsenceService.Decision(true, null));
  assertThrows(ApiException.class, () -> absences.decide(officer.id(), second, new AbsenceService.Decision(false, "changed mind")));

  var result = memberEvents.list(member, semester);
  @SuppressWarnings("unchecked") var rows = (List<Map<String, Object>>) result.get("events");
  var byTitle = new HashMap<String, Map<String, Object>>();
  rows.forEach(r -> byTitle.put((String) r.get("title"), r));
  assertEquals("EXCUSED", byTitle.get("Chapter (last week)").get("status"));
  assertEquals("APPROVED", byTitle.get("Chapter (last week)").get("absence_status"));
  assertEquals(false, byTitle.get("Chapter (last week)").get("can_request_absence"));
  assertEquals("MISSED", byTitle.get("Chapter (month ago)").get("status"));
  assertEquals(false, byTitle.get("Chapter (month ago)").get("can_request_absence"), "too late");
  assertEquals("DENIED", byTitle.get("Chapter (next week)").get("absence_status"));
  assertEquals("Travel was optional", byTitle.get("Chapter (next week)").get("absence_note"));
  assertEquals(true, byTitle.get("Chapter (next week)").get("can_request_absence"), "may ask again after a denial");

  var summary = (Map<?, ?>) result.get("summary");
  assertEquals(1, summary.get("excused"));
  assertEquals(1, summary.get("unexcused"));
  assertEquals(1, summary.get("streak"), "today attended; excused last week is skipped; month-ago miss ends it");
  assertEquals(50, summary.get("ratePercent"), "1 attended of 2 countable");
  assertEquals(List.of("MISSED", "EXCUSED", "ATTENDED"), summary.get("lastTen"));
  assertEquals("Family emergency", absences.mine(member, semester).stream()
      .filter(r -> second.equals(r.get("id"))).findFirst().orElseThrow().get("reason"));
 }
}
