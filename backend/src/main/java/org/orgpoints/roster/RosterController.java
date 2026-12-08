package org.orgpoints.roster;
import java.util.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.orgpoints.members.MemberAccess;
@RestController @RequestMapping("/api")
public class RosterController{
 private final RosterService roster;private final RosterImport importer;private final MemberAccess access;
 public RosterController(RosterService roster,MemberAccess access,RosterImport importer){this.roster=roster;this.access=access;this.importer=importer;}
 /** Bulk add from pasted text (Google Sheets or "Name, email" lines). dryRun=true previews without writing. */
 @PostMapping("/officer/roster/import") Object importRoster(@AuthenticationPrincipal OidcUser u,@Valid @RequestBody RosterImport.ImportRequest r){return importer.run(access.can(u,"roster","managing the roster").id(),r);}
 public record Add(@NotBlank @Email @Size(max=254) String email,@NotBlank @Size(max=160) String name){}
 /** {@code endsOn}: the last day a group link works (Central Time). {@code days} is the older form. Personal invitations always last 14 days. */
 public record Invite(@Email @Size(max=254) String email,java.time.LocalDate endsOn,@Min(1) @Max(180) Integer days,@Min(1) @Max(500) int limit,Boolean asAlumnus){
  public Invite(String email,java.time.LocalDate endsOn,Integer days,int limit){this(email,endsOn,days,limit,false);}
 }
 public record Review(boolean approve){}
 @PostMapping("/officer/roster/{id}/deactivate") Object deactivate(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id){return roster.deactivate(access.can(u,"roster","managing the roster").id(),id);}
 @GetMapping("/officer/roster") Object list(@AuthenticationPrincipal OidcUser u){access.officer(u);return roster.list();}
 @PostMapping("/officer/roster") Object add(@AuthenticationPrincipal OidcUser u,@Valid @RequestBody Add r){return roster.add(access.can(u,"roster","managing the roster").id(),r.email(),r.name());}
 @GetMapping("/officer/invitations") Object invites(@AuthenticationPrincipal OidcUser u){access.officer(u);return roster.invites();}
 @PostMapping("/officer/invitations") Object invite(@AuthenticationPrincipal OidcUser u,@Valid @RequestBody Invite r){return roster.invite(access.can(u,"roster","managing the roster").id(),r.email(),r.endsOn(),r.days(),r.limit(),Boolean.TRUE.equals(r.asAlumnus()));}
 /** The link to copy again. Roster officers only; it never appears in the list above. */
 @PostMapping("/officer/invitations/{id}/link") Object link(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id){return roster.link(access.can(u,"roster","managing the roster").id(),id);}
 @PostMapping("/officer/invitations/{id}/replace") Object replace(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id){return roster.replace(access.can(u,"roster","managing the roster").id(),id);}
 @PostMapping("/officer/invitations/{id}/revoke") Object revoke(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id){return roster.revoke(access.can(u,"roster","managing the roster").id(),id);}
 @GetMapping("/officer/join-requests") Object requests(@AuthenticationPrincipal OidcUser u){access.officer(u);return roster.requests();}
 @PostMapping("/officer/join-requests/{id}") Object review(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id,@RequestBody Review r){return roster.review(access.can(u,"roster","managing the roster").id(),id,r.approve());}
 @PostMapping("/join/{token}") Object join(@AuthenticationPrincipal OidcUser u,@PathVariable String token){return roster.join(token,u);}
}
