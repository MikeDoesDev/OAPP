package org.orgpoints.officer;
import java.util.UUID;
import java.util.Map;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.orgpoints.events.EventService;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.AuditLog;
@RestController @RequestMapping("/api/officer")
public class OfficerController {
 private final MemberAccess access;private final OfficerService officers;private final EventService events;private final AuditLog audit;
 public OfficerController(MemberAccess access,OfficerService officers,EventService events,AuditLog audit){this.access=access;this.officers=officers;this.events=events;this.audit=audit;}
 @PostMapping("/events/{id}/share") Object share(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id){access.event(user,id);return events.share(id);}
 /** Same people as the link itself (docs/decisions.md D11). */
 @PostMapping("/events/{id}/share/replace") Object replaceShare(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id){return events.replaceShare(access.event(user,id),id,audit);}
 @GetMapping("/events") Object events(@AuthenticationPrincipal OidcUser user,@RequestParam UUID semesterId){access.officer(user);return officers.events(semesterId);}
 @GetMapping("/events/{id}/attendance") Object event(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id){access.officer(user);return officers.event(id);}
 /** The officer's waiting count for the badge on More: one small request instead of every queue. */
 @GetMapping("/waiting") Object waiting(@AuthenticationPrincipal OidcUser user,@RequestParam UUID semesterId){return officers.waiting(access.officer(user),semesterId);}
 @GetMapping("/members") Object members(@AuthenticationPrincipal OidcUser user,@RequestParam UUID semesterId){access.officer(user);return officers.members(semesterId);}
 @GetMapping("/members/{id}") Object member(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@RequestParam UUID semesterId){access.officer(user);return officers.member(id,semesterId);}
 public record PasswordRequest(@Size(max=72) String password){}
 @PostMapping("/events/{id}/password") Object password(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@Valid @RequestBody PasswordRequest request){access.event(user,id);events.replacePassword(id,request.password());return Map.of("status","UPDATED");}
 @PostMapping("/events/{id}/attendance") Object add(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@Valid @RequestBody OfficerService.Correction request){return officers.addAttendance(access.event(user,id),id,request);}
 @PostMapping("/attendance/{id}/status") Object state(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@Valid @RequestBody OfficerService.StateChange request){return officers.setRevoked(access.can(user,"points_correct","correcting points"),id,request);}
 @PostMapping("/adjustments") Object adjust(@AuthenticationPrincipal OidcUser user,@Valid @RequestBody OfficerService.Adjustment request){return officers.adjust(access.can(user,"points_correct","correcting points"),request);}
}
