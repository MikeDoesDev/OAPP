package org.orgpoints;
import java.util.*;
import java.io.ByteArrayOutputStream;
import jakarta.validation.Valid;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.MultiFormatWriter;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/api")
public class ApiController {
 private final MemberAccess access; private final EventService events; private final AttendanceService attendance; private final JdbcTemplate db; private final String publicUrl; private final MemberEvents memberEvents; private final MemberProgress memberProgress; private final Semesters semesterList; private final EventRequirements requirements;
 public ApiController(MemberAccess access,EventService events,AttendanceService attendance,JdbcTemplate db,@Value("${app.public-url}") String publicUrl,MemberEvents memberEvents,MemberProgress memberProgress,Semesters semesterList,EventRequirements requirements) {
  this.memberEvents=memberEvents;this.requirements=requirements;this.memberProgress=memberProgress;this.semesterList=semesterList;
  this.access=access; this.events=events; this.attendance=attendance; this.db=db; this.publicUrl=publicUrl.replaceAll("/$","");
 }
 @GetMapping("/csrf") Map<String,String> csrf(CsrfToken token) { return Map.of("token",token.getToken(),"headerName",token.getHeaderName()); }
 @GetMapping("/me") Object me(@AuthenticationPrincipal OidcUser user) { return access.me(user); }
 @GetMapping("/semesters") Object semesters(@AuthenticationPrincipal OidcUser user) { access.require(user); return semesterList.list(); }
 public record SemesterInput(@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=80) String name,@jakarta.validation.constraints.NotBlank @jakarta.validation.constraints.Size(max=30) String academicYear,@jakarta.validation.constraints.NotNull java.time.LocalDate startsOn,@jakarta.validation.constraints.NotNull java.time.LocalDate endsOn){}
 public record SemesterDatesInput(@jakarta.validation.constraints.NotNull java.time.LocalDate startsOn,@jakarta.validation.constraints.NotNull java.time.LocalDate endsOn){}
 /** Set or correct the dates of an existing semester (used for pace). Points are unaffected. */
 @PostMapping("/officer/semesters/{id}/dates")
 Object semesterDates(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@Valid @RequestBody SemesterDatesInput input){
  access.can(user,"semesters","setting up semesters");
  if(!input.endsOn().isAfter(input.startsOn()))throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_DATES","End date must follow start date.");
  if(db.update("UPDATE semesters SET starts_on=?,ends_on=? WHERE id=?",input.startsOn(),input.endsOn(),id)!=1)throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Semester not found.");
  return Map.of("status","UPDATED");
 }
 @PostMapping("/officer/semesters") @ResponseStatus(HttpStatus.CREATED)
 Object semester(@AuthenticationPrincipal OidcUser user,@Valid @RequestBody SemesterInput input){
  access.can(user,"semesters","setting up semesters");
  if(!input.endsOn().isAfter(input.startsOn()))throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_DATES","End date must follow start date.");
  if(db.queryForObject("SELECT count(*) FROM semesters WHERE lower(name)=lower(?)",Integer.class,input.name().trim())>0)throw new ApiException(HttpStatus.CONFLICT,"DUPLICATE_SEMESTER","A semester with this name already exists.");
  UUID id=UUID.randomUUID();db.update("INSERT INTO semesters(id,name,academic_year,starts_on,ends_on) VALUES (?,?,?,?,?)",id,input.name().trim(),input.academicYear().trim(),input.startsOn(),input.endsOn());return Map.of("id",id);
 }
 @GetMapping("/me/progress") Object progress(@AuthenticationPrincipal OidcUser user,@RequestParam UUID semesterId) { return memberProgress.of(access.require(user).id(),semesterId); }
 @GetMapping("/me/attendance") Object history(@AuthenticationPrincipal OidcUser user,@RequestParam UUID semesterId) { return attendance.history(access.require(user).id(),semesterId); }
 @GetMapping("/me/changes") Object changes(@AuthenticationPrincipal OidcUser user,@RequestParam UUID semesterId) { return attendance.changes(access.require(user).id(),semesterId); }
 @GetMapping("/check-ins/{token}") Object preview(@AuthenticationPrincipal OidcUser user,@PathVariable String token) { access.require(user); return events.preview(token); }
 public record CheckInRequest(@jakarta.validation.constraints.Size(max=100) String password){}
 @PostMapping("/check-ins/{token}") Object checkIn(@AuthenticationPrincipal OidcUser user,@PathVariable String token,@Valid @RequestBody(required=false) CheckInRequest request) {
  UUID member=access.require(user).id();
  requirements.requireAllowed(member,token); // only when officers chose to block members who don't meet the event's point requirement
  return attendance.checkIn(member,token,request==null?null:request.password());
 }
 /** Restricted events this semester and whether the caller meets each one's point requirement. Own standing only. */
 @GetMapping("/me/requirements") Object myRequirements(@AuthenticationPrincipal OidcUser user,@RequestParam UUID semesterId) { return requirements.mine(access.require(user).id(),semesterId); }
 @PostMapping("/officer/events") @ResponseStatus(HttpStatus.CREATED)
 Object create(@AuthenticationPrincipal OidcUser user,@Valid @RequestBody EventService.CreateEvent request) { return events.create(access.eventCategory(user,request.category()),request); }
 /** The semester's events with the caller's own status for each (no check-in links). */
 @GetMapping("/me/events") Object myEvents(@AuthenticationPrincipal OidcUser user,@RequestParam UUID semesterId) { return memberEvents.list(access.require(user).id(),semesterId); }
 /** Officers mark an event mandatory/optional and set its location. */
 @PostMapping("/officer/events/{id}/details") Object eventDetails(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@Valid @RequestBody MemberEvents.Details details) { access.event(user,id); memberEvents.updateDetails(id,details); return Map.of("status","UPDATED"); }
 @PostMapping("/officer/events/{id}/close") Object close(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id) { access.event(user,id); events.close(id); return Map.of("status","CLOSED"); }
 // Raw token is returned only when created. Client retains it to request a QR image.
 @GetMapping(value="/officer/qr/{token}",produces=MediaType.IMAGE_PNG_VALUE)
 byte[] qr(@AuthenticationPrincipal OidcUser user,@PathVariable String token) throws Exception {
  access.officer(user); events.preview(token);
  var matrix=new MultiFormatWriter().encode(publicUrl+"/check-in/"+token,BarcodeFormat.QR_CODE,360,360);
  var output=new ByteArrayOutputStream(); MatrixToImageWriter.writeToStream(matrix,"PNG",output); return output.toByteArray();
 }
}
