package org.orgpoints.points;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

/** Point requests: members submit and withdraw their own; officers review the semester's queue. */
@RestController
@RequestMapping("/api")
public class PointRequestController {
  private final PointRequestService requests;
  private final MemberAccess access;

  public PointRequestController(PointRequestService requests, MemberAccess access) {
    this.requests = requests;
    this.access = access;
  }

  @PostMapping("/me/point-requests")
  Object submit(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody PointRequestService.NewRequest r) {
    return Map.of("id", requests.submit(access.require(user).id(), r));
  }

  @PostMapping("/me/point-requests/{id}/photo")
  Object photo(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestParam("photo") MultipartFile photo) throws java.io.IOException {
    UUID member = access.require(user).id();
    if (photo.getSize() > PhotoProcessor.MAX_INPUT_BYTES) throw new ApiException(HttpStatus.BAD_REQUEST, "PHOTO", "Use a photo up to 20 MB.");
    requests.attachPhoto(member, id, photo.getBytes());
    return Map.of("status", "SAVED");
  }

  @GetMapping("/me/point-requests")
  Object mine(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    return requests.mine(access.require(user).id(), semesterId);
  }

  @PostMapping("/me/point-requests/{id}/withdraw")
  Object withdraw(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    requests.withdraw(access.require(user).id(), id);
    return Map.of("status", "WITHDRAWN");
  }

  @GetMapping("/me/point-requests/officers")
  Object officers(@AuthenticationPrincipal OidcUser user) {
    access.require(user);
    return requests.officerNames();
  }

  @GetMapping("/point-requests/{id}/photo")
  ResponseEntity<byte[]> viewPhoto(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    byte[] stored = requests.photo(access.require(user), id);
    return ResponseEntity.ok()
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .contentType(PhotoProcessor.contentType(stored))
        .body(stored);
  }

  @GetMapping("/officer/point-requests")
  Object queue(@AuthenticationPrincipal OidcUser user, @RequestParam UUID semesterId) {
    access.officer(user);
    return requests.queue(semesterId);
  }

  @PostMapping("/officer/point-requests/{id}/decide")
  Object decide(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody PointRequestService.Decision d) {
    var officer = access.officer(user);
    access.checkPointRequest(officer, id);
    requests.decide(officer, id, d);
    return Map.of("status", d.approve() ? "APPROVED" : "DENIED");
  }
}
