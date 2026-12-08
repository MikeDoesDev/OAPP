package org.orgpoints.points;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.sql.Timestamp;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.events.EventService;
import org.orgpoints.events.PasswordGate;
import org.orgpoints.events.RotatingQr;
import org.orgpoints.events.Semesters;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
@Service
public class AttendanceService {
 private final JdbcTemplate db;
 private final Clock clock;
 private final PasswordGate passwords;
 public AttendanceService(JdbcTemplate db,Clock clock,PasswordGate passwords) { this.db=db; this.clock=clock;this.passwords=passwords; }
 /** awardedPoints is set when credit was just recorded (it can be 0 for a late check-in when late credit is off). */
 public record Result(String status,UUID attendanceId,Integer awardedPoints) {
  public Result(String status,UUID attendanceId){this(status,attendanceId,null);}
 }
 @Transactional(noRollbackFor=ApiException.class)
 public Result checkIn(UUID memberId,String token) {
  return checkIn(memberId,token,null);
 }
 @Transactional(noRollbackFor=ApiException.class) // a call within this class skips the proxy, so the overload opens the transaction itself
 public Result checkIn(UUID memberId,String token,String password) {
  return checkIn(memberId,token,password,null);
 }
 /**
  * One database connection per check-in, even during an event-start rush. The password check joins this
  * transaction (it used to open a second one, which starved the connection pool under load). Rejections are
  * ApiExceptions that must still commit the failed-password count, hence noRollbackFor; no other writes happen
  * before any rejection. code is the ?c= of a rotating QR code (RotatingQr); lasting links have none.
  */
 @Transactional(noRollbackFor=ApiException.class)
 public Result checkIn(UUID memberId,String token,String password,String code) {
  // Row locks serialize event closure and roster deactivation against credit acceptance.
  var members=db.queryForList("SELECT active FROM members WHERE id=? FOR SHARE",memberId);
  if(members.isEmpty() || !Boolean.TRUE.equals(members.getFirst().get("active"))) throw new ApiException(HttpStatus.FORBIDDEN,"FORBIDDEN","Active membership is required.");
  var events=db.queryForList("SELECT * FROM events WHERE token_hash=? OR share_token=? FOR SHARE",EventService.hash(token),token);
  if(events.isEmpty()) throw new ApiException(HttpStatus.GONE,"CHECK_IN_UNAVAILABLE","This check-in link is unavailable.");
  var event=events.getFirst();
  if("CALENDAR".equals(event.get("kind")))throw new ApiException(HttpStatus.CONFLICT,"CALENDAR_ONLY","This event is on the calendar only. It has no check-in or points.");
  Semesters.requireOpen(db,(UUID)event.get("semester_id"));
  var prior=db.queryForList("SELECT id,revoked FROM attendance WHERE member_id=? AND event_id=?",memberId,event.get("id"));
  if(!prior.isEmpty()) {
   if(Boolean.TRUE.equals(prior.getFirst().get("revoked")))throw new ApiException(HttpStatus.CONFLICT,"ATTENDANCE_REVOKED","An officer revoked this credit. Contact an officer to review it.");
   return new Result("ALREADY_RECORDED",(UUID)prior.getFirst().get("id"));
  }
  if(!AttendancePolicy.canCheckIn(true,(Boolean)event.get("closed"),((Timestamp)event.get("opens_at")).toInstant(),((Timestamp)event.get("closes_at")).toInstant(),clock.instant()))
   throw new ApiException(HttpStatus.GONE,"CHECK_IN_CLOSED","The check-in window is closed.");
  RotatingQr.requireCode(db,event,code,clock.instant()); // before the password, so an old code never uses up password attempts
  String passwordResult=event.get("password_hash")==null?"OK":passwords.validate(memberId,(UUID)event.get("id"),((Number)event.get("password_version")).intValue(),(String)event.get("password_hash"),password);
  if(!passwordResult.equals("OK"))throw new ApiException(passwordResult.equals("PASSWORD_RATE_LIMITED")?HttpStatus.TOO_MANY_REQUESTS:HttpStatus.UNPROCESSABLE_ENTITY,passwordResult,passwordResult.equals("PASSWORD_RATE_LIMITED")?"Too many incorrect attempts. Wait five minutes or contact an officer.":"The event password is incorrect.");
  UUID id=UUID.randomUUID();
  // Late: the event has a cutoff and it has passed. Credit for late arrivals is an officer setting (default: full points).
  boolean late=event.get("late_after")!=null&&clock.instant().isAfter(((Timestamp)event.get("late_after")).toInstant());
  int points=late&&Settings.read(db,Settings.LATE_CREDIT).equals("NONE")?0:((Number)event.get("points")).intValue();
  int added=db.update("INSERT INTO attendance(id,member_id,event_id,semester_id,category,awarded_points,late) VALUES (?,?,?,?,?,?,?) ON CONFLICT(member_id,event_id) DO NOTHING",
   id,memberId,event.get("id"),event.get("semester_id"),event.get("category"),points,late);
  if(added==1) return new Result(late?"ACCEPTED_LATE":"ACCEPTED",id,points);
  UUID existing=db.queryForObject("SELECT id FROM attendance WHERE member_id=? AND event_id=?",UUID.class,memberId,event.get("id"));
  return new Result("ALREADY_RECORDED",existing);
 }
 public Map<String,Object> progress(UUID memberId,UUID semesterId) {
  if(db.queryForObject("SELECT count(*) FROM semesters WHERE id=?",Integer.class,semesterId)!=1) throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Semester not found.");
  var totals=new HashMap<String,Integer>();
  db.queryForList("SELECT category,sum(points) AS earned FROM (SELECT category,awarded_points AS points FROM attendance WHERE member_id=? AND semester_id=? AND NOT revoked UNION ALL SELECT category,delta AS points FROM point_adjustments WHERE member_id=? AND semester_id=?) credits GROUP BY category",memberId,semesterId,memberId,semesterId)
   .forEach(row->totals.put((String)row.get("category"),((Number)row.get("earned")).intValue()));
  var dates=semesterDates(semesterId);
  LocalDate today=today();
  var categories=new LinkedHashMap<String,PacePolicy.Standing>();
  PacePolicy.REQUIREMENTS.forEach((name,required)->categories.put(name,PacePolicy.standing(totals.getOrDefault(name,0),required,dates.startsOn(),dates.endsOn(),today)));
  var semester=new LinkedHashMap<String,Object>();
  semester.put("startsOn",dates.startsOn());semester.put("endsOn",dates.endsOn());
  return Map.of("categories",categories,"semester",semester,"pending",pending(memberId,semesterId));
 }
 /** Points asked for in requests an officer hasn't decided yet, by category. Not counted in "earned". */
 public Map<String,Integer> pending(UUID memberId,UUID semesterId){
  var out=new LinkedHashMap<String,Integer>();
  PacePolicy.REQUIREMENTS.keySet().forEach(c->out.put(c,0));
  db.queryForList(PENDING_SQL+" GROUP BY 1",memberId,semesterId)
   .forEach(r->{if(out.containsKey(r.get("category")))out.put((String)r.get("category"),((Number)r.get("points")).intValue());}); // point types only (Phase 2 types carry none)
  return out;
 }
 private static final String PENDING_SQL="SELECT COALESCE(r.category,e.category) AS category,sum(COALESCE(r.points,e.points)) AS points FROM point_requests r LEFT JOIN events e ON e.id=r.event_id WHERE r.member_id=? AND r.semester_id=? AND r.status='PENDING'";

 /**
  * Where a category's total comes from: every check-in, removed credit and officer adjustment, newest first, plus
  * requests still waiting. {@code total} is the sum of the counted rows, the same records progress() adds up, so the
  * two can never disagree (docs/product-plan.md B4).
  */
 public Map<String,Object> ledger(UUID memberId,UUID semesterId,String category){
  if(!PacePolicy.REQUIREMENTS.containsKey(category))throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Unknown category.");
  if(db.queryForObject("SELECT count(*) FROM semesters WHERE id=?",Integer.class,semesterId)!=1)throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Semester not found.");
  var rows=new ArrayList<Map<String,Object>>();
  for(var a:db.queryForList("""
    SELECT a.event_id,e.title,a.awarded_points,a.recorded_at,a.revoked,a.late,a.source,
      (SELECT reason FROM point_audit p WHERE p.attendance_id=a.id ORDER BY p.created_at DESC LIMIT 1) AS reason
    FROM attendance a JOIN events e ON e.id=a.event_id WHERE a.member_id=? AND a.semester_id=? AND a.category=?""",memberId,semesterId,category)){
   var row=new LinkedHashMap<String,Object>();
   boolean revoked=Boolean.TRUE.equals(a.get("revoked"));
   row.put("kind",revoked?"REMOVED":"OFFICER".equalsIgnoreCase(String.valueOf(a.get("source")))?"ADDED_BY_OFFICER":"CHECKED_IN");
   row.put("title",a.get("title"));row.put("eventId",a.get("event_id"));
   row.put("points",revoked?0:((Number)a.get("awarded_points")).intValue());
   row.put("late",Boolean.TRUE.equals(a.get("late")));
   row.put("at",a.get("recorded_at"));row.put("reason",a.get("reason"));
   rows.add(row);
  }
  for(var j:db.queryForList("SELECT delta,reason,created_at FROM point_adjustments WHERE member_id=? AND semester_id=? AND category=?",memberId,semesterId,category)){
   var row=new LinkedHashMap<String,Object>();
   row.put("kind","ADJUSTMENT");row.put("title",null);row.put("eventId",null);
   row.put("points",((Number)j.get("delta")).intValue());row.put("late",false);
   row.put("at",j.get("created_at"));row.put("reason",j.get("reason"));
   rows.add(row);
  }
  rows.sort((x,y)->((java.sql.Timestamp)y.get("at")).compareTo((java.sql.Timestamp)x.get("at")));
  int total=rows.stream().mapToInt(r->(Integer)r.get("points")).sum();
  var waiting=db.queryForList("""
    SELECT r.id,r.kind,COALESCE(r.points,e.points) AS points,e.title,r.description,r.submitted_at
    FROM point_requests r LEFT JOIN events e ON e.id=r.event_id
    WHERE r.member_id=? AND r.semester_id=? AND r.status='PENDING' AND COALESCE(r.category,e.category)=?
    ORDER BY r.submitted_at DESC""",memberId,semesterId,category);
  var out=new LinkedHashMap<String,Object>();
  out.put("category",category);out.put("total",total);out.put("rows",rows);out.put("pending",waiting);
  return out;
 }
 /** Semester start/end (either may be null when an officer has not set dates). */
 public record SemesterDates(LocalDate startsOn,LocalDate endsOn) {}
 public SemesterDates semesterDates(UUID semesterId){
  var rows=db.queryForList("SELECT starts_on,ends_on FROM semesters WHERE id=?",semesterId);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Semester not found.");
  var r=rows.getFirst();
  return new SemesterDates(r.get("starts_on")==null?null:((java.sql.Date)r.get("starts_on")).toLocalDate(),r.get("ends_on")==null?null:((java.sql.Date)r.get("ends_on")).toLocalDate());
 }
 /** The current instant from the app clock (fixed in tests). */
 public java.time.Instant now(){return clock.instant();}
 /** Today's date in Central Time, the organization's calendar. */
 public LocalDate today(){return LocalDate.now(clock.withZone(ZoneId.of("America/Chicago")));}
 public List<Map<String,Object>> history(UUID memberId,UUID semesterId) {
  return db.queryForList("SELECT a.id,a.event_id,e.title,a.category,a.awarded_points,a.recorded_at,a.revoked,a.late,a.source,(SELECT reason FROM point_audit p WHERE p.attendance_id=a.id ORDER BY p.created_at DESC LIMIT 1) AS reason FROM attendance a JOIN events e ON e.id=a.event_id WHERE a.member_id=? AND a.semester_id=? ORDER BY a.recorded_at DESC",memberId,semesterId);
 }
 public List<Map<String,Object>> changes(UUID memberId,UUID semesterId){return db.queryForList("SELECT id,action,category,delta,reason,created_at FROM point_audit WHERE member_id=? AND semester_id=? ORDER BY created_at DESC",memberId,semesterId);}
}
