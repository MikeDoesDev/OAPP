package org.orgpoints.community;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.orgpoints.events.EventRequirements;
import org.orgpoints.events.EventService;
import org.orgpoints.events.Semesters;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.OfficerService;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.platform.PhotoRetention;
import org.orgpoints.points.GladiatorDash;
import org.orgpoints.points.MemberProgress;

/**
 * Officer endpoints for policy and points rules: settings, Gladiator Dash records, late check-ins, and the
 * semester lifecycle. Every method starts with access.officer(user): only officers reach the service layer.
 */
@RestController
@RequestMapping("/api/officer")
public class PolicyController {
  private final MemberAccess access;
  private final Settings settings;
  private final GladiatorDash gladiatorDash;
  private final Semesters semesters;
  private final EventService events;
  private final OfficerService officers;
  private final MemberProgress progress;
  private final PhotoRetention photos;
  private final EventRequirements requirements;
  private final AuditLog audit;

  public PolicyController(MemberAccess access, Settings settings, GladiatorDash gladiatorDash, Semesters semesters,
      EventService events, OfficerService officers, MemberProgress progress, PhotoRetention photos, EventRequirements requirements, AuditLog audit) {
    this.audit = audit;
    this.photos = photos;
    this.requirements = requirements;
    this.access = access;
    this.settings = settings;
    this.gladiatorDash = gladiatorDash;
    this.semesters = semesters;
    this.events = events;
    this.officers = officers;
    this.progress = progress;
  }

  private static final Map<String, String> SAVED = Map.of("status", "SAVED");

  // ---- Settings ----

  @GetMapping("/settings")
  Object settings(@AuthenticationPrincipal OidcUser user) {
    access.officer(user);
    return settings.all();
  }

  public record SettingValue(@NotNull @Size(max = 500) String value) {}

  @PostMapping("/settings/{key}")
  Object setSetting(@AuthenticationPrincipal OidcUser user, @PathVariable String key, @Valid @RequestBody SettingValue input) {
    settings.set(access.admin(user), key, input.value());
    return SAVED;
  }

  /** Database and photo sizes against the plan limit, so officers see growth early. */
  @GetMapping("/storage")
  Object storage(@AuthenticationPrincipal OidcUser user) {
    access.officer(user);
    return photos.storage();
  }

  // ---- Gladiator Dash ----

  @GetMapping("/gd/activities")
  Object gdActivities(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.gdReader(user);
    return gladiatorDash.activities(semesterId);
  }

  @PostMapping("/gd/activities")
  @ResponseStatus(HttpStatus.CREATED)
  Object addGdActivity(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId, @Valid @RequestBody GladiatorDash.NewActivity input) {
    return Map.of("id", gladiatorDash.addActivity(access.gd(user), semesterId, input));
  }

  /** Member id to "has finished Gladiator Dash", so the member list can show and filter it. */
  @GetMapping("/gd/complete")
  Object gdComplete(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.gdReader(user);
    return gladiatorDash.completeByMember(semesterId);
  }

  public record ActiveFlag(@NotNull Boolean active) {}

  @PostMapping("/gd/activities/{id}/active")
  Object setGdActivityActive(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody ActiveFlag input) {
    gladiatorDash.setActivityActive(access.gd(user), id, input.active());
    return SAVED;
  }

  /** The same standing the member sees on My progress: categories and Gladiator Dash. */
  @GetMapping("/members/{id}/standing")
  Object memberStanding(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestParam UUID semesterId) {
    access.officer(user);
    return progress.of(id, semesterId);
  }

  @PostMapping("/members/{id}/gd")
  Object updateGd(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestParam UUID semesterId,
      @Valid @RequestBody GladiatorDash.Update input) {
    return gladiatorDash.update(access.gd(user), id, semesterId, input);
  }

  // ---- Point requirements on restricted events ----

  @GetMapping("/events/{id}/requirement")
  Object requirement(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    access.officer(user);
    var req = requirements.of(id);
    return req == null ? Map.of("set", false) : Map.of("set", true, "requirement", req);
  }

  @PostMapping("/events/{id}/requirement")
  Object setRequirement(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody EventRequirements.Requirement input) {
    requirements.set(access.event(user, id), id, input);
    return SAVED;
  }

  @PostMapping("/events/{id}/requirement/remove")
  Object removeRequirement(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    requirements.remove(access.event(user, id), id);
    return SAVED;
  }

  /** Every active member against the event's requirement, closest to qualifying first. */
  @GetMapping("/events/{id}/qualifying")
  Object qualifying(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    access.officer(user);
    return requirements.qualifying(id);
  }

  // ---- Calendar-only events ----

  @PostMapping("/events/{id}/make-points")
  Object makePoints(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody EventService.MakePoints input) {
    var officer = access.event(user, id);
    access.checkEventCategory(officer, input.category());
    events.makePoints(officer, id, input, audit);
    return SAVED;
  }

  /** Full edit of one event: name, time, place, and whether and how much it earns. */
  @PostMapping("/events/{id}/edit")
  Object editEvent(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody EventService.EditEvent input) {
    var officer = access.event(user, id);
    if (Boolean.TRUE.equals(input.earnsPoints())) access.checkEventCategory(officer, input.category());
    else if (Boolean.TRUE.equals(input.mandatory())) access.checkEventCategory(officer, null); // a typeless meeting
    return events.edit(officer, id, input, audit);
  }

  /** Bulk "Edit events": one type and points for many events (spec decisions 17–19). The service checks each event. */
  @PostMapping("/events/bulk-type")
  Object bulkType(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody EventService.BulkType input) {
    return events.bulkType(access.officer(user), input, audit);
  }

  // ---- Late check-ins ----

  /** lateAfter null clears the cutoff. */
  public record LateAfter(Instant lateAfter) {}

  @PostMapping("/events/{id}/late")
  Object setLateAfter(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody LateAfter input) {
    access.event(user, id);
    events.setLateAfter(id, input.lateAfter());
    return SAVED;
  }

  @PostMapping("/attendance/{id}/late")
  Object markLate(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody OfficerService.LateChange input) {
    var officer = access.officer(user);
    access.checkAttendanceEvent(officer, id);
    return officers.setLate(officer, id, input);
  }

  // ---- Semester lifecycle ----

  public record ClosedFlag(@NotNull Boolean closed) {}

  @PostMapping("/semesters/{id}/closed")
  Object setSemesterClosed(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody ClosedFlag input) {
    semesters.setClosed(access.admin(user), id, input.closed());
    return SAVED;
  }

  public record RolloverInput(@NotBlank @Size(max = 80) String name, @NotBlank @Size(max = 30) String academicYear,
      @NotNull LocalDate startsOn, @NotNull LocalDate endsOn, UUID copyGdActivitiesFrom, boolean closePrevious,
      UUID previousSemester) {}

  @PostMapping("/semesters/rollover")
  @ResponseStatus(HttpStatus.CREATED)
  Object rollover(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody RolloverInput input) {
    // Closing the previous semester is Admin-only; starting a new one is not.
    var officer = input.closePrevious() ? access.admin(user) : access.can(user, "semesters", "setting up semesters");
    return semesters.rollover(officer, new Semesters.Rollover(input.name(), input.academicYear(),
        input.startsOn(), input.endsOn(), input.copyGdActivitiesFrom(), input.closePrevious(), input.previousSemester()));
  }
}
