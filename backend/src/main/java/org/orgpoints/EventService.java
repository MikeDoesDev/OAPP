package org.orgpoints;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
@Service
public class EventService {
 private final JdbcTemplate db;
 public EventService(JdbcTemplate db) { this.db=db; }
 public record CreateEvent(@NotBlank @Size(max=160) String title,@NotNull UUID semesterId,
  @NotBlank @Pattern(regexp="Service|Brotherhood|Leadership") String category,
  @NotNull @Min(0) @Max(1000) Integer points,@NotNull Instant opensAt,@NotNull Instant closesAt,
  @Size(max=72) String password,Boolean mandatory,@Size(max=120) String location,Instant lateAfter) {
  public CreateEvent(String title,UUID semesterId,String category,Integer points,Instant opensAt,Instant closesAt){this(title,semesterId,category,points,opensAt,closesAt,null,false,null,null);}
  public CreateEvent(String title,UUID semesterId,String category,Integer points,Instant opensAt,Instant closesAt,String password){this(title,semesterId,category,points,opensAt,closesAt,password,false,null,null);}
  public CreateEvent(String title,UUID semesterId,String category,Integer points,Instant opensAt,Instant closesAt,String password,Boolean mandatory,String location){this(title,semesterId,category,points,opensAt,closesAt,password,mandatory,location,null);}
 }
 public record MakePoints(@NotBlank @Pattern(regexp="Service|Brotherhood|Leadership") String category,@NotNull @Min(0) @Max(1000) Integer points,@NotNull Boolean mandatory){}
 /**
  * Turns a calendar-only event (e.g. one imported from Google Calendar) into a points event with check-in.
  * Its time, title and location stay; the officer chooses category, points and mandatory. Audited.
  */
 @org.springframework.transaction.annotation.Transactional
 public void makePoints(MemberAccess.Member actor,UUID id,MakePoints input,AuditLog audit){
  var rows=db.queryForList("SELECT title,semester_id,kind FROM events WHERE id=? FOR UPDATE",id);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
  var e=rows.getFirst();
  Semesters.requireOpen(db,(UUID)e.get("semester_id"));
  if(!"CALENDAR".equals(e.get("kind")))throw new ApiException(HttpStatus.CONFLICT,"ALREADY_POINTS","This event already has check-in and points.");
  db.update("UPDATE events SET kind='POINTS',category=?,points=?,mandatory=? WHERE id=?",input.category(),input.points(),input.mandatory(),id);
  audit.record(actor.id(),"EVENT_MADE_POINTS",null,(UUID)e.get("semester_id"),e.get("title")+" is now a "+input.category()+" event worth "+input.points()+(input.points()==1?" point":" points")+(input.mandatory()?", mandatory.":"."));
 }
 /** A late cutoff must fall inside the check-in window. Null means the event has no late cutoff. */
 static void checkLateAfter(Instant lateAfter,Instant opensAt,Instant closesAt){
  if(lateAfter!=null&&(!lateAfter.isAfter(opensAt)||!lateAfter.isBefore(closesAt)))
   throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_LATE_TIME","The late time must be after check-in opens and before it closes.");
 }
 /** Sets or clears the time after which check-ins are labeled Late. Attendance already recorded keeps its label. */
 public void setLateAfter(UUID id,Instant lateAfter){
  var rows=db.queryForList("SELECT semester_id,opens_at,closes_at FROM events WHERE id=? FOR UPDATE",id);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
  Semesters.requireOpen(db,(UUID)rows.getFirst().get("semester_id"));
  checkLateAfter(lateAfter,((Timestamp)rows.getFirst().get("opens_at")).toInstant(),((Timestamp)rows.getFirst().get("closes_at")).toInstant());
  db.update("UPDATE events SET late_after=? WHERE id=?",lateAfter==null?null:Timestamp.from(lateAfter),id);
 }
 static String cleanLocation(String location){return location==null||location.isBlank()?null:location.trim();}
 public record Created(UUID id,String token) {}
 public Created create(MemberAccess.Member actor,CreateEvent input) {
  if(!input.closesAt().isAfter(input.opensAt())) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_WINDOW","Closing time must follow opening time.");
  if(db.queryForObject("SELECT count(*) FROM semesters WHERE id=?",Integer.class,input.semesterId())!=1)
   throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_SEMESTER","Choose an existing semester.");
  Semesters.requireOpen(db,input.semesterId());
  checkLateAfter(input.lateAfter(),input.opensAt(),input.closesAt());
  byte[] bytes=new byte[32]; new SecureRandom().nextBytes(bytes);
  String token=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); UUID id=UUID.randomUUID();
  db.update("INSERT INTO events(id,semester_id,title,category,points,opens_at,closes_at,token_hash,created_by,password_hash,mandatory,location,late_after) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
   id,input.semesterId(),input.title().trim(),input.category(),input.points(),Timestamp.from(input.opensAt()),Timestamp.from(input.closesAt()),hash(token),actor.id(),encodePassword(input.password()),Boolean.TRUE.equals(input.mandatory()),cleanLocation(input.location()),input.lateAfter()==null?null:Timestamp.from(input.lateAfter()));
  return new Created(id,token);
 }
 static String hash(String token) {
  try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))); }
  catch(NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
 }
 public Map<String,Object> preview(String token) {
  var rows=db.queryForList("SELECT id,title,category,points,opens_at,closes_at,closed,mandatory,location,late_after,kind,(password_hash IS NOT NULL) AS password_required FROM events WHERE token_hash=? OR share_token=?",hash(token),token);
  if(rows.isEmpty()) throw new ApiException(HttpStatus.GONE,"CHECK_IN_UNAVAILABLE","This check-in link is unavailable.");
  return rows.getFirst();
 }
 @org.springframework.transaction.annotation.Transactional
 public Map<String,Object> share(UUID id){
  var rows=db.queryForList("SELECT share_token FROM events WHERE id=? FOR UPDATE",id);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
  String token=(String)rows.getFirst().get("share_token");
  if(token==null){byte[] bytes=new byte[32];new SecureRandom().nextBytes(bytes);token=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);db.update("UPDATE events SET share_token=? WHERE id=?",token,id);}
  return Map.of("token",token);
 }
 public void close(UUID id) {
  if(db.update("UPDATE events SET closed=TRUE,closed_at=COALESCE(closed_at,now()) WHERE id=?",id)==0) throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
 }
 static String encodePassword(String password){
  if(password==null||password.isEmpty())return null;
  if(password.isBlank()||password.length()<4||password.getBytes(StandardCharsets.UTF_8).length>72)
   throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_PASSWORD","Use a password between 4 and 72 bytes; spaces alone are not allowed.");
  return new BCryptPasswordEncoder().encode(password);
 }
 public void replacePassword(UUID id,String password){
  if(db.update("UPDATE events SET password_hash=?,password_version=password_version+1 WHERE id=?",encodePassword(password),id)==0)
   throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
 }
}
