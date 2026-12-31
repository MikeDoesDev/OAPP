package org.orgpoints.officer;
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
import org.orgpoints.events.CalendarFeedService;
import org.orgpoints.events.EventRequirements;
import org.orgpoints.events.EventService;
import org.orgpoints.events.MemberEvents;
import org.orgpoints.events.PasswordGate;
import org.orgpoints.group.LeadershipController;
import org.orgpoints.group.PlacementService;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.members.ProfileService;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.platform.PhotoProcessor;
import org.orgpoints.points.AbsenceService;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.GladiatorDash;
import org.orgpoints.points.PacePolicy;
import org.orgpoints.points.PointRequestService;
import org.orgpoints.roster.RosterImport;
import org.orgpoints.roster.RosterService;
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
  @Bean PlacementService placements(JdbcTemplate db){return new PlacementService(db);}
  @Bean LeadershipController leadership(JdbcTemplate db,MemberAccess access,PlacementService placements){return new LeadershipController(db,access,new PhotoProcessor(),placements);}
  @Bean RosterService roster(JdbcTemplate db,Clock clock){return new RosterService(db,clock);}
  @Bean EventService events(JdbcTemplate db){return new EventService(db);}
  @Bean MemberAccess memberAccess(JdbcTemplate db){return new MemberAccess(db);}
  @Bean Settings settings(JdbcTemplate db){return new Settings(db,new AuditLog(db));}
  @Bean MemberEvents memberEvents(JdbcTemplate db,Clock clock,Settings settings){return new MemberEvents(db,clock,settings);}
  @Bean AbsenceService absences(JdbcTemplate db,Clock clock){return new AbsenceService(db,clock);}
  @Bean RosterImport rosterImport(JdbcTemplate db){return new RosterImport(db);}
  @Bean ProfileService profiles(JdbcTemplate db){return new ProfileService(db,new PhotoProcessor());}
  @Bean PointRequestService pointRequests(JdbcTemplate db,Clock clock,OfficerService officers,AttendanceService attendance){return new PointRequestService(db,clock,officers,attendance,new PhotoProcessor());}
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
 @Test void leadershipCannotReadOtherGroupGoalPhotos(){
 var l=context.getBean(LeadershipController.class);var u=applicant("member@example.com");UUID other=UUID.randomUUID(),g1=UUID.randomUUID(),g2=UUID.randomUUID(),goalId=UUID.randomUUID();
 db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?)",other,"other@example.com","Other");
 db.update("INSERT INTO leadership_groups VALUES (?,?,?),(?,?,?)",g1,semester,"A",g2,semester,"B");
 db.update("INSERT INTO group_members VALUES (?,?,?),(?,?,?)",g1,semester,member,g2,semester,other);
 db.update("INSERT INTO leadership_officers VALUES (?,?)",member,semester);
 db.update("INSERT INTO personal_goals(id,group_id,member_id,title,target,due_on) VALUES (?,?,?,?,?,?)",goalId,g2,other,"Private",1,java.time.LocalDate.now());
 assertThrows(ApiException.class,()->l.photos(u,goalId));
 db.update("UPDATE group_members SET group_id=? WHERE member_id=?",g2,member);
 assertNotNull(l.photos(u,goalId));
 }
 @Test void groupInvitationRequiresApprovalAndDeduplicates(){
 var r=context.getBean(RosterService.class);var invite=(Map<?,?>)r.invite(officer.id(),null,7,2);String token=(String)invite.get("token");
 assertEquals("pending",((Map<?,?>)r.join(token,applicant("new@example.com"))).get("status"));
 r.join(token,applicant("new@example.com"));assertEquals(0,db.queryForObject("SELECT uses FROM invitations",Integer.class),"a request alone doesn't use up the limit");
 assertEquals(0,db.queryForObject("SELECT count(*) FROM members WHERE email='new@example.com'",Integer.class));
 UUID request=db.queryForObject("SELECT id FROM join_requests",UUID.class);r.review(officer.id(),request,true);
 assertEquals("member",db.queryForObject("SELECT role FROM members WHERE email='new@example.com'",String.class));
 assertEquals(1,db.queryForObject("SELECT uses FROM invitations",Integer.class),"approval counts toward the limit");
 }
 @Test void invitationLinksCanBeCopiedAgainAndReplaced(){
  var r=context.getBean(RosterService.class);
  var created=(Map<?,?>)r.invite(officer.id(),null,java.time.LocalDate.parse("2026-12-15"),null,30);
  UUID id=(UUID)created.get("id");String first=(String)created.get("token");
  assertEquals(first,((Map<?,?>)r.link(officer.id(),id)).get("token"),"copying again gives the same link");
  assertEquals(first,((Map<?,?>)context.getBean(RosterService.class).link(officer.id(),id)).get("token"));
  assertFalse(String.valueOf(r.invites()).contains(first),"the list never carries a link");
  assertEquals("pending",((Map<?,?>)r.join(first,identity("a@example.com","sub-a",true))).get("status"));
  String second=(String)((Map<?,?>)r.replace(officer.id(),id)).get("token");
  assertNotEquals(first,second);
  var old=assertThrows(ApiException.class,()->r.join(first,identity("b@example.com","sub-b",true)));
  assertTrue(old.getMessage().contains("replaced"),old.getMessage());
  assertEquals("pending",((Map<?,?>)r.join(second,identity("b@example.com","sub-b",true))).get("status"));
  String tampered=second.substring(0,second.length()-2)+(second.endsWith("AA")?"BB":"AA");
  assertThrows(ApiException.class,()->r.join(tampered,identity("c@example.com","sub-c",true)));
  // The group link ends at the end of the chosen day, Central Time.
  assertEquals(Instant.parse("2026-12-16T06:00:00Z"),db.queryForObject("SELECT expires_at FROM invitations WHERE id=?",java.sql.Timestamp.class,id).toInstant());
  r.revoke(officer.id(),id);
  assertThrows(ApiException.class,()->r.link(officer.id(),id),"a revoked invitation has no link to copy");
  assertThrows(ApiException.class,()->r.join(second,identity("d@example.com","sub-d",true)));
 }
 @Test void legacyInvitationsKeepWorkingButCanOnlyBeReplaced(){
  var r=context.getBean(RosterService.class);UUID id=UUID.randomUUID();
  db.update("INSERT INTO invitations(id,token_hash,email,expires_at,max_uses,created_by) VALUES (?,?,NULL,?,5,?)",id,EventService.hash("legacy-token"),java.sql.Timestamp.from(Instant.parse("2026-12-01T00:00:00Z")),officer.id());
  assertEquals("LEGACY_LINK",assertThrows(ApiException.class,()->r.link(officer.id(),id)).code);
  assertEquals("pending",((Map<?,?>)r.join("legacy-token",identity("a@example.com","sub-a",true))).get("status"),"links already sent still work");
  String fresh=(String)((Map<?,?>)r.replace(officer.id(),id)).get("token");
  assertThrows(ApiException.class,()->r.join("legacy-token",identity("b@example.com","sub-b",true)),"replacing shuts off the old link");
  assertEquals("pending",((Map<?,?>)r.join(fresh,identity("b@example.com","sub-b",true))).get("status"));
  assertEquals(fresh,((Map<?,?>)r.link(officer.id(),id)).get("token"),"now it can be copied again");
 }
 @Test void personalInvitationsLastFourteenDaysAndAreSingleUse(){
  var r=context.getBean(RosterService.class);
  var created=(Map<?,?>)r.invite(officer.id(),"new@example.com",null,3,1);
  assertEquals(Instant.parse("2026-11-24T18:00:00Z"),db.queryForObject("SELECT expires_at FROM invitations",java.sql.Timestamp.class).toInstant());
  assertEquals("approved",((Map<?,?>)r.join((String)created.get("token"),identity("new@example.com","sub-new",true))).get("status"));
  assertThrows(ApiException.class,()->r.link(officer.id(),(UUID)created.get("id")),"used up");
 }
 @Test void groupLinkLimitCountsApprovedMembersEvenWhenOfficersApproveAtOnce() throws Exception {
  var r=context.getBean(RosterService.class);
  String token=(String)((Map<?,?>)r.invite(officer.id(),null,java.time.LocalDate.parse("2026-12-15"),null,1)).get("token");
  for(int n=0;n<4;n++)r.join(token,identity("p"+n+"@example.com","sub-p"+n,true));
  var requests=db.queryForList("SELECT id FROM join_requests ORDER BY email",UUID.class);
  r.review(officer.id(),requests.get(0),false); // a rejection doesn't use the slot
  var pool=Executors.newFixedThreadPool(3);var start=new CountDownLatch(1);var results=new ArrayList<Future<String>>();
  for(UUID req:requests.subList(1,4))results.add(pool.submit(()->{start.await();try{r.review(officer.id(),req,true);return "approved";}catch(ApiException e){return e.code;}}));
  start.countDown();var outcomes=new ArrayList<String>();for(var f:results)outcomes.add(f.get(30,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(1,outcomes.stream().filter("approved"::equals).count(),outcomes.toString());
  assertEquals(1,db.queryForObject("SELECT uses FROM invitations",Integer.class));
  assertEquals(1,db.queryForObject("SELECT count(*) FROM join_requests WHERE status='approved'",Integer.class));
  assertThrows(ApiException.class,()->r.join(token,identity("late@example.com","sub-late",true)),"the link is full");
 }
 @Test void groupLinksCapHowManyRequestsWait(){
  var r=context.getBean(RosterService.class);
  String token=(String)((Map<?,?>)r.invite(officer.id(),null,java.time.LocalDate.parse("2026-12-15"),null,30)).get("token");
  db.update("UPDATE invitations SET pending_cap=2");
  r.join(token,identity("a@example.com","sub-a",true));r.join(token,identity("b@example.com","sub-b",true));
  var full=assertThrows(ApiException.class,()->r.join(token,identity("c@example.com","sub-c",true)));
  assertTrue(full.getMessage().contains("waiting"),full.getMessage());
 }
 /** Launch night: everyone joins from one link before an officer has approved anybody. */
 @Test void aGroupLinkLetsAsManyWaitAsItsMemberLimit(){
  var r=context.getBean(RosterService.class);
  String token=(String)((Map<?,?>)r.invite(officer.id(),null,java.time.LocalDate.parse("2026-12-15"),null,80)).get("token");
  for(int n=0;n<80;n++)assertEquals("pending",((Map<?,?>)r.join(token,identity("w"+n+"@example.com","sub-w"+n,true))).get("status"));
  assertThrows(ApiException.class,()->r.join(token,identity("w80@example.com","sub-w80",true)));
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
 /** B4: the ledger lists every record behind a category total and adds up to exactly what progress reports. */
 @Test void pointsLedgerReconcilesWithProgress(){
  var a=events.create(officer,new EventService.CreateEvent("Food bank",semester,"Service",2,Instant.parse("2026-11-10T17:00:00Z"),Instant.parse("2026-11-10T19:00:00Z")));
  var b=events.create(officer,new EventService.CreateEvent("Park cleanup",semester,"Service",3,Instant.parse("2026-11-10T17:30:00Z"),Instant.parse("2026-11-10T19:00:00Z")));
  var c=events.create(officer,new EventService.CreateEvent("Firesides",semester,"Brotherhood",1,Instant.parse("2026-11-10T17:30:00Z"),Instant.parse("2026-11-10T19:00:00Z")));
  attendance.checkIn(member,a.token());attendance.checkIn(member,b.token());attendance.checkIn(member,c.token());
  db.update("UPDATE attendance SET revoked=TRUE WHERE event_id=?",b.id()); // credit removed by an officer
  db.update("INSERT INTO point_adjustments(id,member_id,semester_id,category,delta,reason,created_by) VALUES (?,?,?,?,?,?,?)",UUID.randomUUID(),member,semester,"Service",1,"Helped set up",officer.id());
  context.getBean(PointRequestService.class).submit(member,new PointRequestService.NewRequest(semester,"OTHER",null,"Service",2,java.time.LocalDate.parse("2026-11-08"),"Blood drive",null));

  var ledger=attendance.ledger(member,semester,"Service");
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)ledger.get("rows");
  assertEquals(3,rows.size(),rows.toString());
  assertEquals(List.of("ADJUSTMENT","CHECKED_IN","REMOVED"),rows.stream().map(r->(String)r.get("kind")).sorted().toList());
  int earned=((PacePolicy.Standing)((Map<?,?>)attendance.progress(member,semester).get("categories")).get("Service")).earned();
  assertEquals(3,earned);
  assertEquals(earned,ledger.get("total"),"the ledger and the total can't disagree");
  assertEquals(1,((List<?>)ledger.get("pending")).size());
  assertEquals(2,((Map<?,?>)attendance.progress(member,semester).get("pending")).get("Service"),"pending points are shown apart from earned");
  assertEquals(0,attendance.ledger(member,semester,"Leadership").get("total"));
  assertEquals(1,attendance.ledger(member,semester,"Brotherhood").get("total"));
  assertEquals("NOT_FOUND",assertThrows(ApiException.class,()->attendance.ledger(member,semester,"Social")).code);
 }
 /** D2: an event's own time can differ from its check-in window; members and calendars see the event time. */
 @Test void eventTimeCanDifferFromTheCheckInWindow(){
  Instant opens=Instant.parse("2026-11-12T00:15:00Z"),closes=Instant.parse("2026-11-12T02:30:00Z");
  Instant starts=Instant.parse("2026-11-12T00:30:00Z"),ends=Instant.parse("2026-11-12T02:00:00Z");
  var e=events.create(officer,new EventService.CreateEvent("Firesides",semester,"Brotherhood",1,opens,closes,null,false,"Rudder 301",null,starts,ends));
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)context.getBean(MemberEvents.class).list(member,semester).get("events");
  var row=rows.getFirst();
  assertEquals(starts,((java.sql.Timestamp)row.get("starts_at")).toInstant());
  assertEquals(ends,((java.sql.Timestamp)row.get("ends_at")).toInstant());
  assertEquals(opens,((java.sql.Timestamp)row.get("opens_at")).toInstant(),"check-in still follows the window");

  // An event whose time matches its window stores nothing extra, and readers fall back to the window.
  var same=events.create(officer,new EventService.CreateEvent("Chapter",semester,"Service",1,opens,closes,null,false,null,null,opens,closes));
  assertNull(db.queryForObject("SELECT starts_at FROM events WHERE id=?",java.sql.Timestamp.class,same.id()));

  java.util.function.Function<Instant[],String> bad=t->assertThrows(ApiException.class,()->events.create(officer,
    new EventService.CreateEvent("Bad",semester,"Service",1,t[0],t[1],null,false,null,null,t[2],t[3]))).code;
  assertEquals("INVALID_EVENT_TIME",bad.apply(new Instant[]{opens,closes,starts,null}),"start without end");
  assertEquals("INVALID_EVENT_TIME",bad.apply(new Instant[]{opens,closes,ends,starts}),"ends before it starts");
  assertEquals("INVALID_EVENT_TIME",bad.apply(new Instant[]{opens,closes,Instant.parse("2026-11-13T00:30:00Z"),Instant.parse("2026-11-13T02:00:00Z")}),"window never overlaps the event");
  assertEquals("INVALID_EVENT_TIME",bad.apply(new Instant[]{Instant.parse("2026-11-10T00:00:00Z"),closes,starts,ends}),"opens more than a day early");

  // Editing back to the window's own times clears the separate event time.
  events.edit(officer,e.id(),new EventService.EditEvent("Firesides",opens,closes,false,"Rudder 301",true,"Brotherhood",1,false,null,opens,closes),new AuditLog(db));
  assertNull(db.queryForObject("SELECT starts_at FROM events WHERE id=?",java.sql.Timestamp.class,e.id()));
  events.edit(officer,e.id(),new EventService.EditEvent("Firesides",opens,closes,false,"Rudder 301",true,"Brotherhood",1,false,null,starts,ends),new AuditLog(db));
  assertTrue(db.queryForObject("SELECT detail FROM audit_log WHERE action='EVENT_EDITED' ORDER BY created_at DESC LIMIT 1",String.class).contains("event time"));
 }
 @Test void replacingTheCheckInLinkShutsOffEveryOldLink(){
  var e=event();String shared=(String)events.share(e.id()).get("token");
  assertEquals(shared,events.share(e.id()).get("token"),"the link stays the same until replaced");
  String fresh=(String)events.replaceShare(officer,e.id(),new AuditLog(db)).get("token");
  assertNotEquals(shared,fresh);
  assertEquals(fresh,events.share(e.id()).get("token"),"copying again gives the new link");
  assertEquals("CHECK_IN_UNAVAILABLE",assertThrows(ApiException.class,()->events.preview(shared)).code);
  assertEquals("CHECK_IN_UNAVAILABLE",assertThrows(ApiException.class,()->events.preview(e.token())).code,"the one-time creation token is retired too");
  assertEquals("ACCEPTED",attendance.checkIn(member,fresh).status());
  assertEquals(1,db.queryForObject("SELECT count(*) FROM audit_log WHERE action='CHECK_IN_LINK_REPLACED'",Integer.class));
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
  var exports=org.mockito.Mockito.mock(OfficerExports.class);
  var controller=new OfficerController(access,service,events,new org.orgpoints.events.RotatingQr(db,Clock.systemUTC(),events),new AuditLog(db),exports);var user=identity("member@example.com","google-member",true);var event=event();
  var correction=new OfficerService.Correction(UUID.randomUUID(),member,semester,"Test");
  var adjustment=new OfficerService.Adjustment(UUID.randomUUID(),member,semester,"Service",1,"Test");
  var state=new OfficerService.StateChange(UUID.randomUUID(),true,"Test");
  var calls=List.<org.junit.jupiter.api.function.Executable>of(
   ()->controller.events(user,semester),()->controller.event(user,event.id()),()->controller.members(user,semester),
   ()->controller.member(user,member,semester),()->controller.password(user,event.id(),new OfficerController.PasswordRequest("secret")),
   ()->controller.add(user,event.id(),correction),()->controller.state(user,UUID.randomUUID(),state),()->controller.adjust(user,adjustment),
   ()->controller.share(user,event.id()),()->controller.replaceShare(user,event.id()),
   ()->controller.qrMode(user,event.id(),new OfficerController.QrModeRequest(org.orgpoints.events.RotatingQr.Mode.ROTATING)),
   ()->controller.eventCsv(user,event.id()),()->controller.memberPointsCsv(user,semester));
  for(var call:calls)assertEquals("FORBIDDEN",assertThrows(ApiException.class,call).code);
  org.mockito.Mockito.verifyNoInteractions(exports);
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
 void summaryMarksWaitingRequestsAndCountsTheWholeSemester() {
  // Clock: 2026-11-10T18:00Z. All three events ended a week earlier.
  Instant open = Instant.parse("2026-11-03T17:00:00Z"), close = Instant.parse("2026-11-03T19:00:00Z");
  java.util.function.Function<String, EventService.Created> mandatory = t -> events.create(officer,
      new EventService.CreateEvent(t, semester, "Service", 1, open, close, null, true, null));
  var went = mandatory.apply("Went");
  var asked = mandatory.apply("Asked for points");
  var optional = events.create(officer, new EventService.CreateEvent("Optional social", semester, "Brotherhood", 1, open, close, null, false, null));
  db.update("INSERT INTO attendance(id, event_id, member_id, semester_id, category, awarded_points, recorded_at) VALUES (gen_random_uuid(), ?, ?, ?, 'Service', 1, ?)",
      went.id(), member, semester, java.sql.Timestamp.from(open.plusSeconds(60)));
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
 /**
  * The official check-in link is for officers to hand out. No member-facing read may contain it, or a member could
  * check in without being at the event (docs/product-plan.md, B2).
  */
 @Test
 void memberFacingReadsNeverContainTheCheckInToken() {
  var e = events.create(officer, new EventService.CreateEvent("Chapter", semester, "Service", 2,
      Instant.parse("2026-11-10T17:00:00Z"), Instant.parse("2026-11-10T19:00:00Z"), null, true, "Rudder 301"));
  String shared = (String) events.share(e.id()).get("token");
  String original = e.token();
  attendance.checkIn(member, shared, null);
  var audit = new AuditLog(db);
  var requirements = new EventRequirements(db, context.getBean(Clock.class), new GladiatorDash(db, new Settings(db, audit), audit), audit);
  var feeds = new CalendarFeedService(db, context.getBean(Clock.class));
  String feedPath = feeds.rotate(member, semester).path();
  String feedToken = feedPath.substring(feedPath.lastIndexOf('/') + 1, feedPath.length() - ".ics".length());

  var reads = new LinkedHashMap<String, Object>();
  reads.put("GET /api/me/events", context.getBean(MemberEvents.class).list(member, semester));
  reads.put("GET /api/me/attendance", attendance.history(member, semester));
  reads.put("GET /api/me/changes", attendance.changes(member, semester));
  reads.put("progress", attendance.progress(member, semester));
  reads.put("GET /api/me/requirements", requirements.mine(member, semester));
  reads.put("GET /api/me/absences", context.getBean(AbsenceService.class).mine(member, semester));
  reads.put("GET /api/me/point-requests", context.getBean(PointRequestService.class).mine(member, semester));
  reads.put("GET /api/check-ins/{token}", events.preview(shared));
  reads.put("calendar feed", feeds.calendar(feedToken));
  reads.forEach((name, body) -> {
   String text = String.valueOf(body);
   assertFalse(text.contains(shared), name + " exposes the shared check-in link");
   assertFalse(text.contains(original), name + " exposes the original check-in token");
   assertFalse(text.contains("share_token") || text.contains("token_hash"), name + " names a token column");
  });
 }

 @Test
 void closedSemesterAbsencesCannotBeRequestedOrDecided() {
  var absences = context.getBean(AbsenceService.class);
  var memberEvents = context.getBean(MemberEvents.class);
  // Clock: 2026-11-10T18:00Z. Two mandatory events last week; one request is pending when the semester closes.
  var pending = events.create(officer, new EventService.CreateEvent("Chapter A", semester, "Service", 1,
      Instant.parse("2026-11-03T22:00:00Z"), Instant.parse("2026-11-04T00:00:00Z"), null, true, null));
  var other = events.create(officer, new EventService.CreateEvent("Chapter B", semester, "Service", 1,
      Instant.parse("2026-11-05T22:00:00Z"), Instant.parse("2026-11-06T00:00:00Z"), null, true, null));
  UUID request = absences.submit(member, new AbsenceService.NewRequest(pending.id(), "Exam"));
  db.update("UPDATE semesters SET closed_at = now() WHERE id = ?", semester);

  assertEquals("SEMESTER_CLOSED", assertThrows(ApiException.class,
      () -> absences.decide(officer.id(), request, new AbsenceService.Decision(true, null))).code, "results are final");
  assertEquals("SEMESTER_CLOSED", assertThrows(ApiException.class,
      () -> absences.submit(member, new AbsenceService.NewRequest(other.id(), "Exam"))).code);
  assertEquals("PENDING", db.queryForObject("SELECT status FROM absence_requests WHERE id = ?", String.class, request));
  @SuppressWarnings("unchecked") var rows = (java.util.List<Map<String, Object>>) memberEvents.list(member, semester).get("events");
  assertTrue(rows.stream().noneMatch(r -> Boolean.TRUE.equals(r.get("can_request_absence"))), "no request button in a closed semester");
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
  assertEquals(List.of("MISSED", "EXCUSED", "ATTENDED"), summary.get("recent"));
  assertEquals("Family emergency", absences.mine(member, semester).stream()
      .filter(r -> second.equals(r.get("id"))).findFirst().orElseThrow().get("reason"));
 }

 static byte[] tinyPng() {
  try { var img = new java.awt.image.BufferedImage(20, 20, java.awt.image.BufferedImage.TYPE_INT_RGB); var out = new java.io.ByteArrayOutputStream(); javax.imageio.ImageIO.write(img, "png", out); return out.toByteArray(); }
  catch (java.io.IOException e) { throw new RuntimeException(e); }
 }
 int serviceTotal() {
  return ((PacePolicy.Standing) ((Map<?, ?>) attendance.progress(member, semester).get("categories")).get("Service")).earned();
 }
 @Test
 void pointRequestsBecomeAuditedCreditOnlyThroughOfficerApproval() {
  var requests = context.getBean(PointRequestService.class);
  var me = new MemberAccess.Member(member, "Member", "member");
  java.util.function.BiFunction<String, String[], EventService.Created> make = (title, w) -> events.create(officer,
      new EventService.CreateEvent(title, semester, "Service", 3, Instant.parse(w[0]), Instant.parse(w[1])));
  // Clock: 2026-11-10T18:00Z
  var lastWeek = make.apply("Workday (last week)", new String[]{"2026-11-03T22:00:00Z", "2026-11-04T00:00:00Z"});
  var old = make.apply("Workday (old)", new String[]{"2026-10-01T22:00:00Z", "2026-10-02T00:00:00Z"});
  var future = make.apply("Workday (future)", new String[]{"2026-11-20T22:00:00Z", "2026-11-21T00:00:00Z"});
  var attended = make.apply("Workday (attended)", new String[]{"2026-11-10T17:00:00Z", "2026-11-10T19:00:00Z"});
  attendance.checkIn(member, attended.token(), null);
  java.util.function.Function<PointRequestService.NewRequest, Integer> statusOf = r -> assertThrows(ApiException.class, () -> requests.submit(member, r)).status.value();
  java.util.function.Function<UUID, PointRequestService.NewRequest> forEvent = ev -> new PointRequestService.NewRequest(semester, "EVENT", ev, null, null, null, "Phone died at the event", null);

  assertEquals(409, statusOf.apply(forEvent.apply(future.id())), "not started");
  assertEquals(409, statusOf.apply(forEvent.apply(old.id())), "past the 14-day window");
  assertEquals(409, statusOf.apply(forEvent.apply(attended.id())), "already credited");
  assertEquals(400, statusOf.apply(new PointRequestService.NewRequest(semester, "EVENT", lastWeek.id(), null, null, null, "x", member)), "witness must be an officer");

  // Missed check-in: officer approval adds normal attendance with the event's points, audited under the request id.
  int before = serviceTotal();
  UUID eventRequest = requests.submit(member, new PointRequestService.NewRequest(semester, "EVENT", lastWeek.id(), null, null, null, "Phone died at the event", officer.id()));
  assertEquals(409, statusOf.apply(forEvent.apply(lastWeek.id())), "one pending request per event");
  assertEquals(before, serviceTotal(), "nothing credited until approved");
  requests.attachPhoto(member, eventRequest, tinyPng());
  assertEquals(409, assertThrows(ApiException.class, () -> requests.attachPhoto(member, eventRequest, tinyPng())).status.value(), "one photo");
  UUID other = UUID.randomUUID();
  db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?)", other, "other@example.com", "Other");
  var otherMember = new MemberAccess.Member(other, "Other", "member");
  assertEquals(403, assertThrows(ApiException.class, () -> requests.photo(otherMember, eventRequest)).status.value(), "other members cannot see proof");
  assertNotNull(requests.photo(me, eventRequest));
  assertNotNull(requests.photo(officer, eventRequest));
  var queued = requests.queue(semester).getFirst();
  assertEquals(true, queued.get("has_photo"));
  assertEquals("Officer", queued.get("witness_name"));
  assertEquals(3, ((Number) queued.get("points")).intValue());

  requests.decide(officer, eventRequest, new PointRequestService.Decision(true, null, null));
  assertEquals(before + 3, serviceTotal());
  assertEquals("officer", db.queryForObject("SELECT source FROM attendance WHERE member_id = ? AND event_id = ?", String.class, member, lastWeek.id()));
  assertEquals(1, db.queryForObject("SELECT count(*) FROM point_audit WHERE request_id = ? AND action = 'ATTENDANCE_ADDED'", Integer.class, eventRequest));
  assertEquals(409, assertThrows(ApiException.class, () -> requests.decide(officer, eventRequest, new PointRequestService.Decision(true, null, null))).status.value());
  assertEquals(before + 3, serviceTotal(), "a second approval cannot credit twice");
  assertEquals(409, assertThrows(ApiException.class, () -> requests.attachPhoto(member, eventRequest, tinyPng())).status.value(), "no proof changes after review");

  // Other activity: dates validated against today and the semester; officer may lower the points.
  db.update("UPDATE semesters SET starts_on = ?, ends_on = ? WHERE id = ?", java.time.LocalDate.of(2026, 8, 24), java.time.LocalDate.of(2026, 12, 13), semester);
  assertEquals(400, statusOf.apply(new PointRequestService.NewRequest(semester, "OTHER", null, "Service", 2, java.time.LocalDate.of(2026, 11, 12), "Future", null)));
  assertEquals(400, statusOf.apply(new PointRequestService.NewRequest(semester, "OTHER", null, "Service", 2, java.time.LocalDate.of(2026, 8, 1), "Before semester", null)));
  assertEquals(400, statusOf.apply(new PointRequestService.NewRequest(semester, "OTHER", null, null, 2, java.time.LocalDate.of(2026, 11, 8), "No category", null)));
  UUID service = requests.submit(member, new PointRequestService.NewRequest(semester, "OTHER", null, "Service", 4, java.time.LocalDate.of(2026, 11, 8), "Food bank shift, 4 hours", null));
  UUID denied = requests.submit(member, new PointRequestService.NewRequest(semester, "OTHER", null, "Leadership", 2, java.time.LocalDate.of(2026, 11, 9), "Led a study group", null));
  UUID withdrawn = requests.submit(member, new PointRequestService.NewRequest(semester, "OTHER", null, "Brotherhood", 1, java.time.LocalDate.of(2026, 11, 9), "Dinner", null));
  assertThrows(ApiException.class, () -> requests.withdraw(other, withdrawn));
  requests.withdraw(member, withdrawn);

  assertEquals(400, assertThrows(ApiException.class, () -> requests.decide(officer, denied, new PointRequestService.Decision(false, null, " "))).status.value(), "denial needs a reason");
  requests.decide(officer, denied, new PointRequestService.Decision(false, null, "Not an organization activity"));
  int beforeService = serviceTotal();
  requests.decide(officer, service, new PointRequestService.Decision(true, 2, "Two points per our service policy"));
  assertEquals(beforeService + 2, serviceTotal(), "officer lowered 4 to 2");

  var mine = requests.mine(member, semester);
  var byId = new HashMap<Object, Map<String, Object>>();
  mine.forEach(r -> byId.put(r.get("id"), r));
  assertEquals("APPROVED", byId.get(service).get("status"));
  assertEquals(2, byId.get(service).get("approved_points"));
  assertEquals("DENIED", byId.get(denied).get("status"));
  assertEquals("Not an organization activity", byId.get(denied).get("decision_note"));
  assertEquals("WITHDRAWN", byId.get(withdrawn).get("status"));
  assertEquals("Workday (last week)", byId.get(eventRequest).get("event_title"));
  assertTrue(requests.queue(semester).stream().noneMatch(r -> withdrawn.equals(r.get("id"))), "withdrawn hidden from officers");

  for (int i = 0; i < PointRequestService.MAX_PENDING; i++)
   requests.submit(member, new PointRequestService.NewRequest(semester, "OTHER", null, "Service", 1, java.time.LocalDate.of(2026, 11, 9), "Shift " + i, null));
  assertEquals(409, statusOf.apply(new PointRequestService.NewRequest(semester, "OTHER", null, "Service", 1, java.time.LocalDate.of(2026, 11, 9), "One too many", null)));
 }

 @Test
 void profilesAreSharedWithMembersButPhoneAndEmailStayPrivate() {
  var profiles = context.getBean(ProfileService.class);
  UUID other = UUID.randomUUID();
  db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?)", other, "other@example.com", "Other Member");
  java.util.function.Function<ProfileService.ProfileInput, Integer> status = in -> assertThrows(ApiException.class, () -> profiles.save(member, in)).status.value();

  var socials = new java.util.LinkedHashMap<String, String>();
  socials.put("instagram", "@alex.member");
  socials.put("linkedin", "alex-member");
  socials.put("x", "  ");
  profiles.save(member, new ProfileService.ProfileInput(" Kinesiology ", 26, 5, 2028, "(979) 555-0100", 2, 29, socials));

  var mine = profiles.profile(member, member);
  assertEquals("Kinesiology", mine.get("major"));
  assertEquals((short) 26, ((Number) mine.get("cc_year")).shortValue());
  assertEquals(5, ((Number) mine.get("grad_month")).intValue());
  assertEquals("9795550100", mine.get("phone"), "own phone is visible to yourself");
  assertEquals("member@example.com", mine.get("email"));
  assertEquals(Map.of("instagram", "alex.member", "linkedin", "alex-member"), mine.get("socials"), "@ stripped, blank removed");

  var seen = profiles.profile(other, member);
  assertFalse(seen.containsKey("phone"), "phone hidden until the member opts in");
  assertNull(((Map<?, ?>) seen.get("contact")).get("phone"));
  assertFalse(seen.containsKey("email"), "email is never shown to other members");
  assertEquals("Kinesiology", seen.get("major"));

  profiles.save(member, new ProfileService.ProfileInput("Kinesiology", 26, 5, 2028, "+1 979.555.0100", 2, 29, socials));
  profiles.share(member, new ProfileService.Sharing(null, true, null));
  assertEquals("19795550100", ((Map<?, ?>) profiles.profile(other, member).get("contact")).get("phone"), "visible after opting in");
  profiles.save(member, new ProfileService.ProfileInput("Kinesiology", 26, 5, 2028, "", null, null, Map.of()));
  assertNull(((Map<?, ?>) profiles.profile(other, member).get("contact")).get("phone"), "no phone means nothing to show");
  assertEquals(Map.of(), profiles.profile(member, member).get("socials"));

  assertEquals(400, status.apply(new ProfileService.ProfileInput(null, null, 5, null, null, null, null, null)), "grad month without year");
  assertEquals(400, status.apply(new ProfileService.ProfileInput(null, null, null, null, null, 2, 30, null)), "Feb 30");
  assertEquals(400, status.apply(new ProfileService.ProfileInput(null, null, null, null, "555-0100", null, null, null)), "no area code");
  assertEquals(400, status.apply(new ProfileService.ProfileInput(null, null, null, null, null, null, null, Map.of("instagram", "https://evil.example/x"))), "links rejected");
  assertEquals(400, status.apply(new ProfileService.ProfileInput(null, null, null, null, null, null, null, Map.of("myspace", "tom"))), "unknown platform");

  var directory = profiles.directory();
  assertTrue(directory.stream().anyMatch(r -> "Other Member".equals(r.get("display_name"))));
  for (var row : directory) assertFalse(row.containsKey("phone") || row.containsKey("email"), "directory never lists phone or email");
  db.update("UPDATE members SET active = false WHERE id = ?", other);
  assertTrue(profiles.directory().stream().noneMatch(r -> "Other Member".equals(r.get("display_name"))), "inactive members are hidden");
  assertEquals(404, assertThrows(ApiException.class, () -> profiles.profile(member, other)).status.value());

  profiles.setPhoto(member, tinyPng());
  assertEquals(true, profiles.profile(member, member).get("has_photo"));
  assertEquals(0xFF, profiles.photo(member)[0] & 0xFF, "stored as JPEG");
  profiles.deletePhoto(member);
  assertEquals(404, assertThrows(ApiException.class, () -> profiles.photo(member)).status.value());
 }

 @Test
 void cancelledEventsNeverCountAsMissedAndOfficersSeeUnexcusedCounts() {
  var memberEvents = context.getBean(MemberEvents.class);
  var absences = context.getBean(AbsenceService.class);
  var officers = context.getBean(OfficerService.class);
  java.util.function.Function<String, EventService.Created> mandatory = title -> events.create(officer, new EventService.CreateEvent(title, semester, "Service", 1,
      Instant.parse("2026-11-03T22:00:00Z"), Instant.parse("2026-11-04T00:00:00Z"), null, true, null));
  // Clock: 2026-11-10T18:00Z, so all three are in the past.
  var missed = mandatory.apply("Missed meeting");
  var excused = mandatory.apply("Excused meeting");
  var cancelled = mandatory.apply("Cancelled meeting");
  var optional = events.create(officer, new EventService.CreateEvent("Optional social", semester, "Service", 1,
      Instant.parse("2026-11-03T22:00:00Z"), Instant.parse("2026-11-04T00:00:00Z"), null, false, null));
  db.update("UPDATE events SET closed = true, closed_at = ? WHERE id = ?", java.sql.Timestamp.from(Instant.parse("2026-11-01T12:00:00Z")), cancelled.id());
  // An event closed after it ended (normal close) is not a cancellation.
  db.update("UPDATE events SET closed = true, closed_at = ? WHERE id = ?", java.sql.Timestamp.from(Instant.parse("2026-11-04T01:00:00Z")), missed.id());
  UUID request = absences.submit(member, new AbsenceService.NewRequest(excused.id(), "Exam"));
  absences.decide(officer.id(), request, new AbsenceService.Decision(true, null));

  @SuppressWarnings("unchecked") var rows = (List<Map<String, Object>>) memberEvents.list(member, semester).get("events");
  var status = new HashMap<String, Object>();
  rows.forEach(r -> status.put((String) r.get("title"), r.get("status")));
  assertEquals("CANCELLED", status.get("Cancelled meeting"), "stays cancelled after its date passes");
  assertEquals("MISSED", status.get("Missed meeting"));
  assertEquals("EXCUSED", status.get("Excused meeting"));
  assertEquals("NOT_ATTENDED", status.get("Optional social"));
  assertTrue(rows.stream().noneMatch(r -> r.containsKey("closed_at")), "internal column not exposed");
  var summary = (Map<?, ?>) memberEvents.list(member, semester).get("summary");
  assertEquals(2, summary.get("mandatoryHeld"), "cancelled event not counted");
  assertEquals(1, summary.get("unexcused"));
  assertEquals("ABSENCE", assertThrows(ApiException.class, () -> absences.submit(member, new AbsenceService.NewRequest(cancelled.id(), "x"))).code);

  var row = officers.members(semester).stream().filter(r -> member.equals(r.get("id"))).findFirst().orElseThrow();
  assertEquals(1L, ((Number) row.get("unexcused")).longValue(), "only the real miss counts for officers too");
  attendance.checkIn(member, events.create(officer, new EventService.CreateEvent("Tonight", semester, "Service", 1,
      Instant.parse("2026-11-10T17:00:00Z"), Instant.parse("2026-11-10T19:00:00Z"), null, true, null)).token(), null);
  row = officers.members(semester).stream().filter(r -> member.equals(r.get("id"))).findFirst().orElseThrow();
  assertEquals(1L, ((Number) row.get("unexcused")).longValue(), "attending (and events still open) never adds");

  events.close(optional.id());
  assertNotNull(db.queryForObject("SELECT closed_at FROM events WHERE id = ?", java.sql.Timestamp.class, optional.id()), "closing records when");
 }
 @Test
 void rosterImportPreviewsThenAddsMembersFromAPastedSheet() {
  var importer = context.getBean(RosterImport.class);
  String sheet = String.join("\n",
      "Name\tEmail",
      "Ben Hardy\tBen.Hardy@TAMU.edu",
      "  \"Cole Acker\" , cole@tamu.edu ",
      "dana@tamu.edu, Dana Lee",
      "Eli Stone\teli@tamu",
      "Frank Moss",
      "\tnoname@tamu.edu",
      "Ben Again\tben.hardy@tamu.edu",
      "Member\tmember@example.com",
      "");
  var preview = importer.run(officer.id(), new RosterImport.ImportRequest(sheet, true));
  @SuppressWarnings("unchecked") var toAdd = (List<Map<String, Object>>) preview.get("toAdd");
  @SuppressWarnings("unchecked") var existing = (List<Map<String, Object>>) preview.get("alreadyOnRoster");
  @SuppressWarnings("unchecked") var problems = (List<Map<String, Object>>) preview.get("problems");
  assertEquals(List.of("ben.hardy@tamu.edu", "cole@tamu.edu", "dana@tamu.edu"), toAdd.stream().map(r -> r.get("email")).toList());
  assertEquals(List.of("Ben Hardy", "Cole Acker", "Dana Lee"), toAdd.stream().map(r -> r.get("name")).toList());
  assertEquals(List.of("member@example.com"), existing.stream().map(r -> r.get("email")).toList());
  assertEquals(List.of("Not a valid email address", "No email address on this line", "Missing name", "Listed twice in this paste"),
      problems.stream().map(r -> r.get("note")).toList());
  assertEquals(0, preview.get("added"));
  assertEquals(0, db.queryForObject("SELECT count(*) FROM members WHERE email = 'cole@tamu.edu'", Integer.class), "preview writes nothing");

  var done = importer.run(officer.id(), new RosterImport.ImportRequest(sheet, false));
  assertEquals(3, done.get("added"));
  assertEquals("member", db.queryForObject("SELECT role FROM members WHERE email = 'dana@tamu.edu'", String.class), "imports are never officers");
  assertEquals(3, db.queryForObject("SELECT count(*) FROM roster_audit WHERE action = 'IMPORT'", Integer.class));
  assertEquals(0, importer.run(officer.id(), new RosterImport.ImportRequest(sheet, false)).get("added"), "running it again adds nobody");

  var tooMany = new StringBuilder();
  for (int i = 0; i <= RosterImport.MAX_ROWS; i++) tooMany.append("Person ").append(i).append(", p").append(i).append("@tamu.edu\n");
  assertEquals(400, assertThrows(ApiException.class, () -> importer.run(officer.id(), new RosterImport.ImportRequest(tooMany.toString(), true))).status.value());
 }
}
