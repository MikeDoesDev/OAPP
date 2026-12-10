package org.orgpoints.group;

import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/** Reporting a group post, and the officers' list of reported posts (T38). {@link PostReports} checks every call. */
@RestController
@RequestMapping("/api")
public class PostReportsController {
  private final MemberAccess access;
  private final PostReports reports;

  public PostReportsController(MemberAccess access, PostReports reports) {
    this.access = access;
    this.reports = reports;
  }

  public record Report(String reason) {}

  @PostMapping("/group/posts/{id}/report")
  public Map<String, Object> report(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Report input) {
    reports.report(access.require(user).id(), id, input.reason());
    return Map.of("status", "REPORTED");
  }

  @GetMapping("/officer/post-reports")
  public Object open(@AuthenticationPrincipal OidcUser user) {
    return reports.open(access.require(user));
  }

  @PostMapping("/officer/post-reports/{id}/remove")
  public Map<String, Object> remove(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    reports.remove(access.require(user), id);
    return Map.of("status", "REMOVED");
  }

  @PostMapping("/officer/post-reports/{id}/dismiss")
  public Map<String, Object> dismiss(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    reports.dismiss(access.require(user), id);
    return Map.of("status", "DISMISSED");
  }
}
