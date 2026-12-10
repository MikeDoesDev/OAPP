package org.orgpoints.officer;
import java.util.*;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.EventService;
import org.orgpoints.events.Semesters;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.PacePolicy;
@Service
public class OfficerService {
 private final JdbcTemplate db;private final AttendanceService attendance;
 public OfficerService(JdbcTemplate db,AttendanceService attendance){this.db=db;this.attendance=attendance;}
 public record Correction(@NotNull UUID requestId,@NotNull UUID memberId,@NotNull UUID semesterId,
  @NotBlank @Size(max=500) String reason){}
 public record Adjustment(@NotNull UUID requestId,@NotNull UUID memberId,@NotNull UUID semesterId,
  @Pattern(regexp="Service|Brotherhood|Leadership") @NotNull String category,@Min(-1000) @Max(1000) int delta,
  @NotBlank @Size(max=500) String reason){}
 public record StateChange(@NotNull UUID requestId,boolean revoked,@NotBlank @Size(max=500) String reason){}
 private ApiException error(String code,String message){return new ApiException(HttpStatus.CONFLICT,code,message);}
 private void lockMember(UUID member){if(db.queryForList("SELECT id FROM members WHERE id=? FOR UPDATE",member).isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Member not found.");}
 private boolean repeat(MemberAccess.Member actor,UUID request,String fingerprint){
  if(!actor.role().equals("officer"))throw new ApiException(HttpStatus.FORBIDDEN,"FORBIDDEN","Officer access is required.");
  db.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))",actor.id()+":"+request);
  var prior=db.queryForList("SELECT fingerprint FROM point_audit WHERE actor_id=? AND request_id=?",actor.id(),request);
  if(prior.isEmpty())return false;
  if(!fingerprint.equals(prior.getFirst().get("fingerprint")))throw error("REQUEST_CONFLICT","This request ID was already used for a different correction.");
  return true;
 }
 private String fingerprint(Object...values){return EventService.hash(Arrays.toString(values));}
 private int total(UUID member,UUID semester,String category){return db.queryForObject("SELECT COALESCE(sum(points),0)::integer FROM (SELECT awarded_points AS points FROM attendance WHERE member_id=? AND semester_id=? AND category=? AND NOT revoked UNION ALL SELECT delta AS points FROM point_adjustments WHERE member_id=? AND semester_id=? AND category=?) credit",Integer.class,member,semester,category,member,semester,category);}
 private void nonnegative(UUID member,UUID semester,String category,int delta){if(total(member,semester,category)+delta<0)throw error("NEGATIVE_TOTAL","This correction would make the category total negative. Review earlier adjustments first.");}
 private void audit(MemberAccess.Member actor,UUID request,String fingerprint,UUID member,UUID semester,UUID attendanceId,String category,int delta,String action,String reason){
  db.update("INSERT INTO point_audit(id,request_id,fingerprint,actor_id,member_id,semester_id,attendance_id,category,delta,action,reason) VALUES (?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),request,fingerprint,actor.id(),member,semester,attendanceId,category,delta,action,reason.trim());
 }
 private Map<String,String> done(boolean repeated){return Map.of("status",repeated?"ALREADY_APPLIED":"APPLIED");}
 @Transactional
 public Map<String,String> adjust(MemberAccess.Member actor,Adjustment request){
  if(request.delta()==0)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_ADJUSTMENT","Enter a nonzero adjustment.");
  String fp=fingerprint("adjust",request.memberId(),request.semesterId(),request.category(),request.delta(),request.reason());
  if(repeat(actor,request.requestId(),fp))return done(true);
  lockMember(request.memberId());
  Semesters.requireOpen(db,request.semesterId());
  if(db.queryForObject("SELECT count(*) FROM semesters WHERE id=?",Integer.class,request.semesterId())==0)throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Semester not found.");
  nonnegative(request.memberId(),request.semesterId(),request.category(),request.delta());
  // created_at from the app clock (like check-ins), so point-requirement deadlines compare like with like.
  db.update("INSERT INTO point_adjustments(id,member_id,semester_id,category,delta,reason,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)",UUID.randomUUID(),request.memberId(),request.semesterId(),request.category(),request.delta(),request.reason().trim(),actor.id(),java.sql.Timestamp.from(attendance.now()));
  audit(actor,request.requestId(),fp,request.memberId(),request.semesterId(),null,request.category(),request.delta(),"POINT_ADJUSTMENT",request.reason());
  return done(false);
 }
 @Transactional
 public Map<String,String> addAttendance(MemberAccess.Member actor,UUID eventId,Correction request){
  String fp=fingerprint("add",eventId,request.memberId(),request.semesterId(),request.reason());
  if(repeat(actor,request.requestId(),fp))return done(true);
  lockMember(request.memberId());
  if(!Boolean.TRUE.equals(db.queryForObject("SELECT active FROM members WHERE id=?",Boolean.class,request.memberId())))throw error("INACTIVE_MEMBER","This member is inactive.");
  var rows=db.queryForList("SELECT * FROM events WHERE id=? FOR SHARE",eventId);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
  var event=rows.getFirst();
  if("CALENDAR".equals(event.get("kind")))throw new ApiException(HttpStatus.CONFLICT,"CALENDAR_ONLY","This event is on the calendar only. It has no check-in or points.");
  if(!event.get("semester_id").equals(request.semesterId()))throw error("SEMESTER_MISMATCH","Choose the event's semester.");
  Semesters.requireOpen(db,request.semesterId());
  if(!db.queryForList("SELECT id FROM attendance WHERE member_id=? AND event_id=?",request.memberId(),eventId).isEmpty())throw error("ATTENDANCE_EXISTS","Attendance already exists. Restore it if it was revoked.");
  UUID id=UUID.randomUUID();int points=((Number)event.get("points")).intValue();String category=(String)event.get("category");
  db.update("INSERT INTO attendance(id,member_id,event_id,semester_id,category,awarded_points,source,recorded_by) VALUES (?,?,?,?,?,?,'officer',?)",id,request.memberId(),eventId,request.semesterId(),category,points,actor.id());
  audit(actor,request.requestId(),fp,request.memberId(),request.semesterId(),id,category,points,"ATTENDANCE_ADDED",request.reason());
  return done(false);
 }
 @Transactional
 public Map<String,String> setRevoked(MemberAccess.Member actor,UUID attendanceId,StateChange request){
  String fp=fingerprint("state",attendanceId,request.revoked(),request.reason());
  if(repeat(actor,request.requestId(),fp))return done(true);
  var owners=db.queryForList("SELECT member_id FROM attendance WHERE id=?",attendanceId);
  if(owners.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Attendance not found.");
  UUID member=(UUID)owners.getFirst().get("member_id");lockMember(member);
  var row=db.queryForMap("SELECT * FROM attendance WHERE id=? FOR UPDATE",attendanceId);
  if(Boolean.valueOf(request.revoked()).equals(row.get("revoked")))throw error("STATE_UNCHANGED","Attendance already has this status. Refresh the view.");
  int delta=((Number)row.get("awarded_points")).intValue()*(request.revoked()?-1:1);String category=(String)row.get("category");UUID semester=(UUID)row.get("semester_id");
  Semesters.requireOpen(db,semester);
  nonnegative(member,semester,category,delta);
  db.update("UPDATE attendance SET revoked=? WHERE id=?",request.revoked(),attendanceId);
  audit(actor,request.requestId(),fp,member,semester,attendanceId,category,delta,request.revoked()?"ATTENDANCE_REVOKED":"ATTENDANCE_RESTORED",request.reason());
  return done(false);
 }
 public record LateChange(@NotNull UUID requestId,boolean late,@NotBlank @Size(max=500) String reason){}
 /**
  * Corrects the Late label on one attendance record (for example, a member marked late who was helping set up).
  * Only the label changes; points stay as recorded. Use revoke or an adjustment to change credit.
  */
 @Transactional
 public Map<String,String> setLate(MemberAccess.Member actor,UUID attendanceId,LateChange request){
  String fp=fingerprint("late",attendanceId,request.late(),request.reason());
  if(repeat(actor,request.requestId(),fp))return done(true);
  var owners=db.queryForList("SELECT member_id FROM attendance WHERE id=?",attendanceId);
  if(owners.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Attendance not found.");
  UUID member=(UUID)owners.getFirst().get("member_id");lockMember(member);
  var row=db.queryForMap("SELECT * FROM attendance WHERE id=? FOR UPDATE",attendanceId);
  if(Boolean.valueOf(request.late()).equals(row.get("late")))throw error("STATE_UNCHANGED","Attendance already has this label. Refresh the view.");
  UUID semester=(UUID)row.get("semester_id");
  Semesters.requireOpen(db,semester);
  db.update("UPDATE attendance SET late=? WHERE id=?",request.late(),attendanceId);
  audit(actor,request.requestId(),fp,member,semester,attendanceId,(String)row.get("category"),0,request.late()?"ATTENDANCE_MARKED_LATE":"ATTENDANCE_MARKED_ON_TIME",request.reason());
  return done(false);
 }
 public List<Map<String,Object>> events(UUID semester){return db.queryForList("SELECT e.id,e.title,e.semester_id,e.category,e.points,e.opens_at,e.closes_at,e.starts_at,e.ends_at,e.closed,e.mandatory,e.location,e.late_after,e.kind,e.all_day,(e.password_hash IS NOT NULL) AS password_required,(SELECT count(*) FROM attendance a WHERE a.event_id=e.id AND NOT a.revoked) AS attendee_count,EXISTS(SELECT 1 FROM event_requirements q WHERE q.event_id=e.id) AS restricted FROM events e WHERE e.semester_id=? ORDER BY e.opens_at DESC",semester);}
 public Map<String,Object> event(UUID id){
  var rows=db.queryForList("SELECT id,title,semester_id,category,points,opens_at,closes_at,starts_at,ends_at,closed,mandatory,location,late_after,kind,all_day,qr_mode,(password_hash IS NOT NULL) AS password_required FROM events WHERE id=?",id);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
  var list=db.queryForList("SELECT a.id,a.member_id,m.display_name,m.email,a.recorded_at,a.awarded_points,a.category,a.revoked,a.late,a.source,(SELECT reason FROM point_audit p WHERE p.attendance_id=a.id ORDER BY p.created_at DESC LIMIT 1) AS reason FROM attendance a JOIN members m ON m.id=a.member_id WHERE a.event_id=? ORDER BY a.recorded_at DESC",id);
  return Map.of("event",rows.getFirst(),"attendance",list,"validCount",list.stream().filter(a->!Boolean.TRUE.equals(a.get("revoked"))).count());
 }
 /** Ended mandatory events (not cancelled) with no valid attendance and no approved excuse, per member. */
 static final String UNEXCUSED="(SELECT count(*) FROM events e WHERE e.semester_id=? AND e.mandatory AND e.opens_at<=? AND (e.closed OR e.closes_at<=?)"
  +" AND NOT (e.closed AND e.closed_at IS NOT NULL AND e.closed_at<e.opens_at)"
  +" AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.member_id=m.id AND a.event_id=e.id AND NOT a.revoked)"
  +" AND NOT EXISTS (SELECT 1 FROM absence_requests r WHERE r.member_id=m.id AND r.event_id=e.id AND r.status='APPROVED')) AS unexcused";
 public List<Map<String,Object>> members(UUID semester){
  var rows=db.queryForList("WITH credits AS (SELECT member_id,category,awarded_points AS points FROM attendance WHERE semester_id=? AND NOT revoked UNION ALL SELECT member_id,category,delta AS points FROM point_adjustments WHERE semester_id=?) SELECT m.id,m.display_name,m.email,m.active,COALESCE(sum(c.points) FILTER(WHERE c.category='Service'),0) AS service,COALESCE(sum(c.points) FILTER(WHERE c.category='Brotherhood'),0) AS brotherhood,COALESCE(sum(c.points) FILTER(WHERE c.category='Leadership'),0) AS leadership,"+UNEXCUSED+" FROM members m LEFT JOIN credits c ON c.member_id=m.id GROUP BY m.id ORDER BY lower(m.display_name),m.id",semester,semester,semester,java.sql.Timestamp.from(attendance.now()),java.sql.Timestamp.from(attendance.now()));
  // Pace status per category (e.g. service_pace = AT_RISK), computed once per request for the whole list.
  var dates=attendance.semesterDates(semester);var today=attendance.today();
  for(var row:rows){
   PacePolicy.REQUIREMENTS.forEach((name,required)->{
    String key=name.toLowerCase(java.util.Locale.ROOT);
    row.put(key+"_pace",PacePolicy.pace(((Number)row.get(key)).intValue(),required,dates.startsOn(),dates.endsOn(),today).status());
   });
  }
  return rows;
 }
 public Map<String,Object> member(UUID member,UUID semester){
  var rows=db.queryForList("SELECT id,display_name,email,active FROM members WHERE id=?",member);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Member not found.");
  var changes=db.queryForList("SELECT p.id,p.action,p.category,p.delta,p.reason,p.created_at,m.display_name AS officer_name FROM point_audit p JOIN members m ON m.id=p.actor_id WHERE p.member_id=? AND p.semester_id=? ORDER BY p.created_at DESC",member,semester);
  return Map.of("member",rows.getFirst(),"progress",attendance.progress(member,semester),"attendance",attendance.history(member,semester),"changes",changes);
 }
 /**
  * How many decisions wait for this officer (the badge on More), by the same rules as each queue: point requests and
  * absences in the areas they decide, GD requests if they review them, reimbursements (waiting or to pay) with finance,
  * reported group posts with the posts switch.
  * A queue they can't act on is left out. COUNT queries only; the queues themselves stay on the Requests screen.
  */
 public Map<String,Long> waiting(MemberAccess.Member officer,UUID semester){
  var perms=Positions.permissions(db,officer);
  var out=new LinkedHashMap<String,Long>();
  if(perms.stream().anyMatch(p->p.startsWith("requests_")))
   out.put("pointRequests",waitingIn("SELECT COALESCE(r.category,e.category) AS category,count(*) AS waiting FROM point_requests r LEFT JOIN events e ON e.id=r.event_id WHERE r.semester_id=? AND r.status='PENDING' GROUP BY 1",semester,c->Positions.canDecidePointRequest(perms,c)));
  if(perms.contains("gd")||perms.stream().anyMatch(p->p.startsWith("requests_")))
   out.put("absences",waitingIn("SELECT e.category,count(*) AS waiting FROM absence_requests r JOIN events e ON e.id=r.event_id WHERE e.semester_id=? AND r.status='PENDING' GROUP BY 1",semester,c->Positions.canDecideArea(perms,c)));
  if(perms.contains("gd")||Responsibilities.holdsAny(db,officer.id(),Responsibilities.GD))
   out.put("gd",db.queryForObject("SELECT count(*) FROM gd_requests WHERE semester_id=? AND status='PENDING'",Long.class,semester));
  if(perms.contains("finance"))
   out.put("reimbursements",db.queryForObject("SELECT count(*) FROM reimbursements WHERE status IN ('PENDING','APPROVED')",Long.class));
  if(perms.contains("posts"))
   out.put("reportedPosts",org.orgpoints.group.PostReports.waiting(db));
  out.put("total",out.values().stream().mapToLong(Long::longValue).sum());
  return out;
 }
 /** Sums per-category counts over the categories this officer decides. */
 private long waitingIn(String countsByCategory,UUID semester,java.util.function.Predicate<String> decides){
  return db.queryForList(countsByCategory,semester).stream().filter(r->decides.test((String)r.get("category"))).mapToLong(r->((Number)r.get("waiting")).longValue()).sum();
 }
}
