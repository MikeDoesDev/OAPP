package org.orgpoints.group;

import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/** The group feed's posts and reactions (docs/mobile-ux-plan.md item 4). Every call checks group membership. */
@RestController
@RequestMapping("/api/group")
public class GroupPostsController {
  private final MemberAccess access;
  private final GroupPosts posts;

  public GroupPostsController(MemberAccess access, GroupPosts posts) { this.access = access; this.posts = posts; }

  public record Body(String body) {}
  public record Reaction(String emoji, boolean on) {}

  @GetMapping("/{semester}/posts")
  Object list(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) { return posts.list(access.require(user).id(), semester); }

  @PostMapping("/{semester}/posts")
  Object create(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester, @RequestBody Body input) {
    return Map.of("id", posts.post(access.require(user).id(), semester, input.body()));
  }

  /** For the dot on the Group tab. */
  @GetMapping("/{semester}/posts/unread")
  Object unread(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    return Map.of("unread", posts.unread(access.require(user).id(), semester));
  }

  @PostMapping("/{semester}/posts/seen")
  Object seen(@AuthenticationPrincipal OidcUser user, @PathVariable UUID semester) {
    posts.markSeen(access.require(user).id(), semester);
    return Map.of("status", "SAVED");
  }

  @PostMapping("/posts/{id}")
  Object edit(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Body input) {
    posts.edit(access.require(user).id(), id, input.body());
    return Map.of("status", "SAVED");
  }

  @PostMapping("/posts/{id}/delete")
  Object delete(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    posts.delete(access.require(user).id(), id);
    return Map.of("status", "DELETED");
  }

  @PostMapping("/posts/{id}/react")
  Object react(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Reaction input) {
    posts.react(access.require(user).id(), id, input.emoji(), input.on());
    return Map.of("status", "SAVED");
  }
}
