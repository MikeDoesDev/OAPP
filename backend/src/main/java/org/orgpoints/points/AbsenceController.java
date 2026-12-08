package org.orgpoints.points;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/** Excused absences: members request and withdraw their own; officers review the semester's queue. */
@RestController
@RequestMapping("/api")
public class AbsenceController {
  private final AbsenceService absences;
  private final MemberAccess access;

  public AbsenceController(AbsenceService absences, MemberAccess access) {
    this.absences = absences;
    this.access = access;
  }

  @PostMapping("/me/absences")
  Object request(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody AbsenceService.NewRequest r) {
    return Map.of("id", absences.submit(access.require(user).id(), r));
  }

  @GetMapping("/me/absences")
  Object mine(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    return absences.mine(access.require(user).id(), semesterId);
  }

  @PostMapping("/me/absences/{id}/withdraw")
  Object withdraw(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    absences.withdraw(access.require(user).id(), id);
    return Map.of("status", "WITHDRAWN");
  }

  @GetMapping("/officer/absences")
  Object queue(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.officer(user);
    return absences.queue(semesterId);
  }

  @PostMapping("/officer/absences/{id}/decide")
  Object decide(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody AbsenceService.Decision d) {
    var officer = access.officer(user);
    access.checkAbsence(officer, id); // by the event's area (spec decision 16)
    absences.decide(officer.id(), id, d);
    return Map.of("status", d.approve() ? "APPROVED" : "DENIED");
  }
}
