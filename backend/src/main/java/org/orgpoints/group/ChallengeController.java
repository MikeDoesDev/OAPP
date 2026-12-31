package org.orgpoints.group;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

/** HTTP layer for leadership challenges and Leadership Officer appointments. Rules live in the services. */
@RestController
@RequestMapping("/api/leadership")
public class ChallengeController {
  private final ChallengeService challenges;
  private final LeadershipOfficers officers;
  private final MemberAccess access;

  public ChallengeController(ChallengeService challenges, LeadershipOfficers officers, MemberAccess access) {
    this.challenges = challenges;
    this.officers = officers;
    this.access = access;
  }

  private UUID member(OidcUser user) {
    return access.require(user).id();
  }

  // --- Leadership Officer appointments (existing officers only) ---

  public record Appointment(@NotNull UUID memberId) {}

  @PostMapping("/{semester}/appoint")
  Object appoint(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester, @Valid @RequestBody Appointment r) {
    boolean created = officers.appoint(access.can(user, "roster", "appointing Leadership Officers").id(), semester, r.memberId());
    return Map.of("status", created ? "APPOINTED" : "ALREADY_APPOINTED");
  }

  @GetMapping("/{semester}/officers")
  Object officers(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    access.officer(user);
    return officers.list(semester);
  }

  @PostMapping("/{semester}/officers/{memberId}/revoke")
  Object revoke(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester, @PathVariable UUID memberId) {
    officers.revoke(access.can(user, "roster", "appointing Leadership Officers").id(), semester, memberId);
    return Map.of("status", "REVOKED");
  }

  // --- Challenges ---

  @PostMapping("/{semester}/challenges")
  Object publish(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester,
                 @Valid @RequestBody ChallengeService.NewChallenge r) {
    return Map.of("id", challenges.publish(member(user), semester, r));
  }

  @GetMapping("/{semester}/challenges")
  Object list(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return challenges.list(member(user), semester);
  }

  @GetMapping("/challenges/{id}/standings")
  Object standings(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    return challenges.standings(member(user), id);
  }

  public record Done(@NotNull Boolean on) {}

  @PostMapping("/challenges/{id}/done")
  Object done(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody Done r) {
    challenges.done(member(user), id, r.on());
    return Map.of("done", r.on());
  }

  @PostMapping("/challenges/{id}/logs")
  Object log(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody ChallengeService.NewLog r) {
    return Map.of("id", challenges.log(member(user), id, r));
  }

  @GetMapping("/challenges/{id}/logs")
  Object groupLogs(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    return challenges.groupLogs(member(user), id);
  }

  @GetMapping("/challenges/{id}/review")
  Object review(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    return challenges.review(member(user), id);
  }

  @PostMapping("/challenge-logs/{id}/remove")
  Object remove(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody ChallengeService.Removal r) {
    challenges.remove(member(user), id, r.reason());
    return Map.of("status", "REMOVED");
  }

  // --- Entry photos (group-private) ---

  @PostMapping("/challenge-logs/{id}/photo")
  Object attachPhoto(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id,
                     @RequestParam("photo") MultipartFile photo) throws java.io.IOException {
    UUID member = member(user);
    if (photo.getSize() > PhotoProcessor.MAX_INPUT_BYTES) {
      throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "PHOTO", "Use a photo up to 20 MB.");
    }
    return Map.of("id", challenges.attachPhoto(member, id, photo.getBytes()));
  }

  @GetMapping("/challenge-photos/{id}")
  ResponseEntity<byte[]> photo(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    byte[] stored = challenges.photo(member(user), id);
    return ResponseEntity.ok()
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .contentType(PhotoProcessor.contentType(stored))
        .body(stored);
  }

  @PostMapping("/challenge-photos/{id}/delete")
  Object deletePhoto(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    challenges.deletePhoto(member(user), id);
    return Map.of("status", "DELETED");
  }
}
