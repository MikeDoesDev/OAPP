package org.orgpoints.events;

import java.util.Map;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

@RestController
public class CalendarFeedController {
  private final CalendarFeedService feeds;
  private final MemberAccess access;
  public CalendarFeedController(CalendarFeedService feeds, MemberAccess access) { this.feeds = feeds; this.access = access; }
  public record Rotation(UUID semesterId) {}

  @GetMapping("/api/me/calendar-feed")
  Object status(@AuthenticationPrincipal OidcUser user) { return feeds.status(access.require(user).id()); }

  @PostMapping("/api/me/calendar-feed/rotate")
  ResponseEntity<?> rotate(@AuthenticationPrincipal OidcUser user, @RequestBody Rotation body) {
    return ResponseEntity.ok().header("Cache-Control", "no-store").body(feeds.rotate(access.require(user).id(), body.semesterId()));
  }

  @PostMapping("/api/me/calendar-feed/revoke")
  Object revoke(@AuthenticationPrincipal OidcUser user) {
    feeds.revoke(access.require(user).id());
    return Map.of("status", "REVOKED");
  }

  @GetMapping(value="/api/calendar/feeds/{token}.ics", produces="text/calendar;charset=UTF-8")
  ResponseEntity<String> calendar(@PathVariable String token) {
    return ResponseEntity.ok().header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer")
        .header("Content-Disposition", "inline; filename=one-army.ics").body(feeds.calendar(token));
  }
}
