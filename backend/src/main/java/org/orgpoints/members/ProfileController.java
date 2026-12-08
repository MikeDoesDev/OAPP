package org.orgpoints.members;

import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

/** Your own profile (Me tab) and the member directory. All endpoints require an active roster member. */
@RestController
@RequestMapping("/api")
public class ProfileController {
  private final ProfileService profiles;
  private final MemberAccess access;

  public ProfileController(ProfileService profiles, MemberAccess access) {
    this.profiles = profiles;
    this.access = access;
  }

  /** Own profile and navigation identity. Both display name keys resolve to the same name. */
  @GetMapping("/me/profile")
  Object mine(@AuthenticationPrincipal OidcUser user) {
    UUID me = access.require(user).id();
    var profile = profiles.profile(me, me);
    profile.put("displayName", profile.get("display_name"));
    return profile;
  }

  @PostMapping("/me/profile")
  Object save(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody ProfileUpdate input) {
    profiles.save(access.require(user).id(), input);
    return Map.of("status", "SAVED");
  }

  /** What you share with other members and alumni (D18). Send only the items that change. */
  @PostMapping("/me/profile/sharing")
  Object share(@AuthenticationPrincipal OidcUser user, @RequestBody ProfileService.Sharing input) {
    return profiles.share(access.require(user).id(), input);
  }

  @PostMapping("/me/profile/photo")
  Object uploadPhoto(@AuthenticationPrincipal OidcUser user, @RequestParam("photo") MultipartFile photo) throws java.io.IOException {
    UUID me = access.require(user).id();
    if (photo.getSize() > PhotoProcessor.MAX_INPUT_BYTES) throw new ApiException(HttpStatus.BAD_REQUEST, "PHOTO", "Use a photo up to 20 MB.");
    UUID revision = profiles.setPhoto(me, photo.getBytes());
    return Map.of("status", "SAVED", "photo_revision", revision);
  }

  @PostMapping("/me/profile/photo/delete")
  Object deletePhoto(@AuthenticationPrincipal OidcUser user) {
    profiles.deletePhoto(access.require(user).id());
    return Map.of("status", "DELETED");
  }

  @GetMapping("/members")
  Object directory(@AuthenticationPrincipal OidcUser user) {
    return profiles.directory(access.require(user).id());
  }

  @GetMapping("/members/{id}")
  Object member(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    return profiles.profile(access.require(user).id(), id);
  }

  @GetMapping("/members/{id}/photo")
  ResponseEntity<byte[]> photo(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    access.require(user);
    byte[] stored = profiles.photo(id);
    return ResponseEntity.ok()
        .header("Cache-Control", "private, max-age=300")
        .header("X-Content-Type-Options", "nosniff")
        .contentType(PhotoProcessor.contentType(stored))
        .body(stored);
  }
}
