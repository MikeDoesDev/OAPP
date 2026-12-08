package org.orgpoints.events;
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
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;
@Service
public class EventService {
 private final JdbcTemplate db;
 public EventService(JdbcTemplate db) { this.db=db; }
 /** Every event type (spec decision 18). Only the first three carry points; null means no type. */
 static final String TYPE_PATTERN="Service|Brotherhood|Leadership|Gladiator Dash|Sponsorship Blitz";
 static final Set<String> POINT_TYPES=Set.of("Service","Brotherhood","Leadership");
 /** The points an event of this type is worth: the officer's number for a point type, otherwise 0. */
 static int pointsFor(String type,Integer points){return type!=null&&POINT_TYPES.contains(type)&&points!=null?points:0;}
 public record CreateEvent(@NotBlank @Size(max=160) String title,@NotNull UUID semesterId,
  @Pattern(regexp=TYPE_PATTERN) String category,
  @NotNull @Min(0) @Max(1000) Integer points,@NotNull Instant opensAt,@NotNull Instant closesAt,
  @Size(max=72) String password,Boolean mandatory,@Size(max=120) String location,Instant lateAfter,
  Instant startsAt,Instant endsAt) {
  public CreateEvent(String title,UUID semesterId,String category,Integer points,Instant opensAt,Instant closesAt,String password,Boolean mandatory,String location,Instant lateAfter){this(title,semesterId,category,points,opensAt,closesAt,password,mandatory,location,lateAfter,null,null);}
  public CreateEvent(String title,UUID semesterId,String category,Integer points,Instant opensAt,Instant closesAt){this(title,semesterId,category,points,opensAt,closesAt,null,false,null,null);}
  public CreateEvent(String title,UUID semesterId,String category,Integer points,Instant opensAt,Instant closesAt,String password){this(title,semesterId,category,points,opensAt,closesAt,password,false,null,null);}
  public CreateEvent(String title,UUID semesterId,String category,Integer points,Instant opensAt,Instant closesAt,String password,Boolean mandatory,String location){this(title,semesterId,category,points,opensAt,closesAt,password,mandatory,location,null);}
 }
 public record MakePoints(@NotBlank @Pattern(regexp=TYPE_PATTERN) String category,@NotNull @Min(0) @Max(1000) Integer points,@NotNull Boolean mandatory){}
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
  int value=pointsFor(input.category(),input.points());
  db.update("UPDATE events SET kind='POINTS',category=?,points=?,mandatory=? WHERE id=?",input.category(),value,input.mandatory(),id);
  audit.record(actor.id(),"EVENT_MADE_POINTS",null,(UUID)e.get("semester_id"),e.get("title")+" is now a "+input.category()+" event"+(POINT_TYPES.contains(input.category())?" worth "+value+(value==1?" point":" points"):"")+(input.mandatory()?", mandatory.":"."));
 }
 /**
  * Everything an officer can change about an event in one form. earnsPoints=false makes (or keeps) it calendar-only.
  * lateAfter is only used for points events; null clears it.
  */
 public record EditEvent(@NotBlank @Size(max=160) String title,@NotNull Instant opensAt,@NotNull Instant closesAt,Boolean allDay,
  @Size(max=120) String location,@NotNull Boolean earnsPoints,@Pattern(regexp=TYPE_PATTERN) String category,
  @Min(0) @Max(1000) Integer points,Boolean mandatory,Instant lateAfter,Instant startsAt,Instant endsAt){
  public EditEvent(String title,Instant opensAt,Instant closesAt,Boolean allDay,String location,Boolean earnsPoints,String category,Integer points,Boolean mandatory,Instant lateAfter){
   this(title,opensAt,closesAt,allDay,location,earnsPoints,category,points,mandatory,lateAfter,null,null);}
 }
 /**
  * When the event itself happens, if that differs from its check-in window (docs/decisions.md D2). Both null means
  * "same as the check-in window", which is how every event starts out. Check-in may open before the event and close
  * after it, by up to a day, but the window has to overlap the event.
  */
 record EventTime(Instant startsAt,Instant endsAt){
  static final EventTime SAME=new EventTime(null,null);
  static EventTime of(Instant startsAt,Instant endsAt,Instant opensAt,Instant closesAt){
   if(startsAt==null&&endsAt==null)return SAME;
   if(startsAt==null||endsAt==null)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_EVENT_TIME","Give the event both a start and an end time.");
   if(!endsAt.isAfter(startsAt))throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_EVENT_TIME","The event has to end after it starts.");
   if(startsAt.equals(opensAt)&&endsAt.equals(closesAt))return SAME;
   if(!opensAt.isBefore(endsAt)||!closesAt.isAfter(startsAt))throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_EVENT_TIME","Check-in has to be open at some point during the event.");
   if(opensAt.isBefore(startsAt.minus(java.time.Duration.ofDays(1)))||closesAt.isAfter(endsAt.plus(java.time.Duration.ofDays(1))))
    throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_EVENT_TIME","Check-in can open at most a day before the event and close at most a day after it.");
   return new EventTime(startsAt,endsAt);
  }
  Timestamp start(){return startsAt==null?null:Timestamp.from(startsAt);}
  Timestamp end(){return endsAt==null?null:Timestamp.from(endsAt);}
 }
 /**
  * Saves an officer's edit. Check-ins already recorded keep the points and category they were given (change those with
  * attendance corrections), so editing points never silently rewrites anyone's totals. An event with check-ins or
  * pending point requests can't go back to calendar-only. The edit marks the event as the officer's, so a later
  * calendar import won't overwrite it. Audited with what changed.
  */
 @org.springframework.transaction.annotation.Transactional
 public Map<String,Object> edit(MemberAccess.Member actor,UUID id,EditEvent in,AuditLog audit){
  var rows=db.queryForList("SELECT title,semester_id,kind,category,points,mandatory,opens_at,closes_at,starts_at,ends_at,all_day,location,late_after FROM events WHERE id=? FOR UPDATE",id);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
  var e=rows.getFirst();
  UUID semester=(UUID)e.get("semester_id");
  Semesters.requireOpen(db,semester);
  if(!in.closesAt().isAfter(in.opensAt()))throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_WINDOW","The end time must be after the start time.");
  EventTime time=EventTime.of(in.startsAt(),in.endsAt(),in.opensAt(),in.closesAt());
  int checkIns=db.queryForObject("SELECT count(*) FROM attendance WHERE event_id=?",Integer.class,id);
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
  db.update("UPDATE events SET title=?,opens_at=?,closes_at=?,starts_at=?,ends_at=?,all_day=?,location=?,kind=?,category=?,points=?,mandatory=?,late_after=?,edited_at=now(),edited_by=? WHERE id=?",
   title,Timestamp.from(in.opensAt()),Timestamp.from(in.closesAt()),time.start(),time.end(),allDay,location,kind,category,value,mandatory,late==null?null:Timestamp.from(late),actor.id(),id);

  var changes=new ArrayList<String>();
  if(!title.equals(e.get("title")))changes.add("name was \""+e.get("title")+"\"");
  if(!in.opensAt().equals(((Timestamp)e.get("opens_at")).toInstant())||!in.closesAt().equals(((Timestamp)e.get("closes_at")).toInstant())||allDay!=Boolean.TRUE.equals(e.get("all_day")))changes.add("time");
  if(!Objects.equals(time.start(),e.get("starts_at"))||!Objects.equals(time.end(),e.get("ends_at")))changes.add("event time");
  if(!Objects.equals(location,e.get("location")))changes.add("place");
  if(!kind.equals(e.get("kind")))changes.add(checkIn?"now has check-in":"now calendar-only");
  if(!Objects.equals(category,e.get("category"))||value!=((Number)e.get("points")).intValue())changes.add(category==null?"no type":POINT_TYPES.contains(category)?category+", "+value+(value==1?" point":" points"):category);
  if(mandatory!=Boolean.TRUE.equals(e.get("mandatory")))changes.add(mandatory?"mandatory":"optional");
  Object oldLate=e.get("late_after");
  if(!Objects.equals(late,oldLate==null?null:((Timestamp)oldLate).toInstant()))changes.add(late==null?"no late time":"late time");
  audit.record(actor.id(),"EVENT_EDITED",null,semester,title+" edited"+(changes.isEmpty()?" (no changes).":": "+String.join("; ",changes)+"."));
  return Map.of("status","SAVED","checkIns",checkIns);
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
 /** Bulk "No type": clears the type (and points) on every chosen event. */
 static final String NO_TYPE="None";
 /** type: null keeps each event's type, NO_TYPE clears it. mandatory: null keeps each event's setting. */
 public record BulkType(@NotEmpty @Size(max=300) List<UUID> eventIds,@Pattern(regexp=TYPE_PATTERN+"|"+NO_TYPE) String type,@Min(0) @Max(1000) Integer points,Boolean mandatory){
  public BulkType(List<UUID> eventIds,String type,Integer points){this(eventIds,type,points,null);}
 }
 /**
  * Bulk "Edit events" (spec decisions 17–19): a type (or no type) and points, and/or mandatory, on every chosen
  * event, in one transaction, audited per event. Either part can be left as each event has it. The rules match a
  * single edit: an event with neither a type nor mandatory is calendar-only, so one that already has check-ins or
  * waiting point requests can't lose them; a check-in event needs the switch for its type (no type: President/VP).
  * Members who already checked in keep what they got. Times and everything else stay.
  */
 @org.springframework.transaction.annotation.Transactional
 public Map<String,Object> bulkType(MemberAccess.Member actor,BulkType in,AuditLog audit){
  boolean setType=in.type()!=null;
  if(!setType&&in.mandatory()==null)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"NOTHING_TO_CHANGE","Choose a type or a mandatory setting to change.");
  String newType=NO_TYPE.equals(in.type())?null:in.type();
  if(newType!=null&&POINT_TYPES.contains(newType)&&in.points()==null)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"POINTS_REQUIRED","Choose how many points each event is worth.");
  int newValue=pointsFor(newType,in.points());
  var ids=new LinkedHashSet<>(in.eventIds());
  int updated=0,withCheckIns=0;
  for(UUID id:ids){
   Positions.requireEvent(db,actor,id);
   var rows=db.queryForList("SELECT title,semester_id,kind,category,points,mandatory FROM events WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
   var e=rows.getFirst();
   UUID semester=(UUID)e.get("semester_id");
   Semesters.requireOpen(db,semester);
   String title=(String)e.get("title"),oldCategory=(String)e.get("category");
   int oldValue=((Number)e.get("points")).intValue();
   boolean oldMandatory=Boolean.TRUE.equals(e.get("mandatory")),wasCheckIn="POINTS".equals(e.get("kind"));
   String category=setType?newType:oldCategory;
   int value=setType?newValue:oldValue;
   boolean mandatory=in.mandatory()!=null?in.mandatory():oldMandatory;
   boolean typeChanged=!Objects.equals(category,oldCategory)||value!=oldValue,mandatoryChanged=mandatory!=oldMandatory;
   if(!typeChanged&&!mandatoryChanged)continue;
   boolean checkIn=category!=null||mandatory;
   if(checkIn)Positions.requireEventCategory(db,actor,category);
   int checkIns=db.queryForObject("SELECT count(*) FROM attendance WHERE event_id=?",Integer.class,id);
   if(!checkIn&&wasCheckIn){
    if(checkIns>0)throw new ApiException(HttpStatus.CONFLICT,"HAS_ATTENDANCE","\""+title+"\" already has check-ins, so it needs a type or mandatory to keep its check-in. Leave it out of this edit.");
    int pending=db.queryForObject("SELECT count(*) FROM point_requests WHERE event_id=? AND status='PENDING'",Integer.class,id);
    if(pending>0)throw new ApiException(HttpStatus.CONFLICT,"HAS_POINT_REQUESTS","Decide the pending point "+(pending==1?"request":"requests")+" for \""+title+"\" first, or leave it out of this edit.");
   }
   String kind=checkIn?"POINTS":"CALENDAR";
   db.update("UPDATE events SET kind=?,category=?,points=?,mandatory=?,late_after=CASE WHEN ?='CALENDAR' THEN NULL ELSE late_after END,edited_at=now(),edited_by=? WHERE id=?",
    kind,category,value,mandatory,kind,actor.id(),id);
   updated++;
   if(typeChanged&&checkIns>0)withCheckIns++;
   var changes=new ArrayList<String>();
   if(typeChanged)changes.add(category==null?"no type":POINT_TYPES.contains(category)?category+", "+value+(value==1?" point":" points"):category);
   if(mandatoryChanged)changes.add(mandatory?"mandatory":"not mandatory");
   if(checkIn!=wasCheckIn)changes.add(checkIn?"now has check-in":"now calendar-only");
   audit.record(actor.id(),typeChanged?"EVENT_TYPE_SET":"EVENT_EDITED",null,semester,title+": "+String.join("; ",changes)+" (bulk edit).");
  }
  return Map.of("updated",updated,"unchanged",ids.size()-updated,"withCheckIns",withCheckIns);
 }
 static String cleanLocation(String location){return location==null||location.isBlank()?null:location.trim();}
 public record Created(UUID id,String token) {}
 public Created create(MemberAccess.Member actor,CreateEvent input) {
  if(!input.closesAt().isAfter(input.opensAt())) throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_WINDOW","Closing time must follow opening time.");
  if(db.queryForObject("SELECT count(*) FROM semesters WHERE id=?",Integer.class,input.semesterId())!=1)
   throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_SEMESTER","Choose an existing semester.");
  Semesters.requireOpen(db,input.semesterId());
  checkLateAfter(input.lateAfter(),input.opensAt(),input.closesAt());
  EventTime time=EventTime.of(input.startsAt(),input.endsAt(),input.opensAt(),input.closesAt());
  byte[] bytes=new byte[32]; new SecureRandom().nextBytes(bytes);
  String token=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); UUID id=UUID.randomUUID();
  db.update("INSERT INTO events(id,semester_id,title,category,points,opens_at,closes_at,token_hash,created_by,password_hash,mandatory,location,late_after,starts_at,ends_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   id,input.semesterId(),input.title().trim(),input.category(),pointsFor(input.category(),input.points()),Timestamp.from(input.opensAt()),Timestamp.from(input.closesAt()),hash(token),actor.id(),encodePassword(input.password()),Boolean.TRUE.equals(input.mandatory()),cleanLocation(input.location()),input.lateAfter()==null?null:Timestamp.from(input.lateAfter()),time.start(),time.end());
  return new Created(id,token);
 }
 public static String hash(String token) {
  try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8))); }
  catch(NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
 }
 public Map<String,Object> preview(String token) {
  var rows=db.queryForList("SELECT id,title,category,points,opens_at,closes_at,COALESCE(starts_at,opens_at) AS starts_at,COALESCE(ends_at,closes_at) AS ends_at,closed,mandatory,location,late_after,kind,(password_hash IS NOT NULL) AS password_required FROM events WHERE token_hash=? OR share_token=?",hash(token),token);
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
 /**
  * A new check-in link for the event. The old link and any QR code printed from it stop working at once; the
  * one-time token from creation stops working too, so a leaked link of either kind is shut off.
  */
 @org.springframework.transaction.annotation.Transactional
 public Map<String,Object> replaceShare(MemberAccess.Member actor,UUID id,AuditLog audit){
  var rows=db.queryForList("SELECT title,semester_id,kind FROM events WHERE id=? FOR UPDATE",id);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Event not found.");
  var e=rows.getFirst();
  if("CALENDAR".equals(e.get("kind")))throw new ApiException(HttpStatus.CONFLICT,"CALENDAR_ONLY","Calendar-only events have no check-in link.");
  byte[] bytes=new byte[32];new SecureRandom().nextBytes(bytes);String token=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
  byte[] retired=new byte[32];new SecureRandom().nextBytes(retired);
  db.update("UPDATE events SET share_token=?,token_hash=? WHERE id=?",token,hash(Base64.getUrlEncoder().withoutPadding().encodeToString(retired)),id);
  audit.record(actor.id(),"CHECK_IN_LINK_REPLACED",null,(UUID)e.get("semester_id"),e.get("title")+": check-in link replaced; the old link and QR codes no longer work.");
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
