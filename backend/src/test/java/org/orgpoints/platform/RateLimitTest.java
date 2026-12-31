package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RateLimitTest {
  /** A clock the test can move forward. */
  static class MovableClock extends Clock {
    Instant now = Instant.parse("2026-11-12T18:00:05Z");
    @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
    @Override public Clock withZone(java.time.ZoneId zone) { return this; }
    @Override public Instant instant() { return now; }
  }

  @Test
  void limitsPerCallerAndResetsEachMinute() {
    var clock = new MovableClock();
    var limiter = new RateLimiter(clock);
    for (int i = 0; i < 30; i++) assertEquals(0, limiter.hit(RateLimiter.Rule.CHECK_IN, "user:a"));
    assertEquals(55, limiter.hit(RateLimiter.Rule.CHECK_IN, "user:a"), "31st in the minute is refused, retry at the next minute");
    assertEquals(0, limiter.hit(RateLimiter.Rule.CHECK_IN, "user:b"), "other callers unaffected");
    assertEquals(0, limiter.hit(RateLimiter.Rule.UPLOAD, "user:a"), "rules are counted separately");
    clock.now = clock.now.plusSeconds(60);
    assertEquals(0, limiter.hit(RateLimiter.Rule.CHECK_IN, "user:a"), "new minute, new budget");
    assertTrue(limiter.trackedKeys() <= 2, "old windows are swept so memory stays bounded");
  }

  @Test
  void pushTestAllowsThreeAnHour() {
    var clock = new MovableClock();
    var limiter = new RateLimiter(clock);
    for (int i = 0; i < 3; i++) assertEquals(0, limiter.hit(RateLimiter.Rule.PUSH_TEST, "user:a"));
    assertEquals(3595, limiter.hit(RateLimiter.Rule.PUSH_TEST, "user:a"), "4th in the hour waits for the next hour");
    clock.now = clock.now.plusSeconds(30 * 60);
    assertTrue(limiter.hit(RateLimiter.Rule.PUSH_TEST, "user:a") > 0, "the window survives the per-minute sweep");
    clock.now = clock.now.plusSeconds(30 * 60);
    assertEquals(0, limiter.hit(RateLimiter.Rule.PUSH_TEST, "user:a"), "new hour, new budget");
  }

  @Test
  void requestsMapToTheRightRule() {
    assertEquals(RateLimiter.Rule.SIGN_IN, RateLimitFilter.ruleFor("GET", "/sign-in"));
    assertEquals(RateLimiter.Rule.SIGN_IN, RateLimitFilter.ruleFor("GET", "/oauth2/authorization/google"));
    assertEquals(RateLimiter.Rule.CHECK_IN, RateLimitFilter.ruleFor("POST", "/api/check-ins/abc"));
    assertEquals(RateLimiter.Rule.READ, RateLimitFilter.ruleFor("GET", "/api/check-ins/abc"));
    assertEquals(RateLimiter.Rule.UPLOAD, RateLimitFilter.ruleFor("POST", "/api/me/profile/photo"));
    assertEquals(RateLimiter.Rule.UPLOAD, RateLimitFilter.ruleFor("POST", "/api/leadership/goals/x/photos"));
    assertEquals(RateLimiter.Rule.WRITE, RateLimitFilter.ruleFor("POST", "/api/me/absences"));
    assertEquals(RateLimiter.Rule.READ, RateLimitFilter.ruleFor("GET", "/api/me/events"));
    assertEquals(RateLimiter.Rule.PUSH_TEST, RateLimitFilter.ruleFor("POST", "/api/me/push-subscriptions/test"));
    assertEquals(RateLimiter.Rule.WRITE, RateLimitFilter.ruleFor("POST", "/api/me/push-subscriptions"));
    assertNull(RateLimitFilter.ruleFor("GET", "/assets/index.js"), "static files are not limited");
  }

  @Test
  void overTheLimitGets429WithRetryAfterAndNeverReachesTheApp() throws Exception {
    var filter = new RateLimitFilter(new RateLimiter(new MovableClock()));
    var reached = new AtomicInteger();
    for (int i = 0; i < 301; i++) {
      var request = new MockHttpServletRequest("GET", "/sign-in");
      request.setRemoteAddr("203.0.113.9");
      var response = new MockHttpServletResponse();
      filter.doFilter(request, response, new MockFilterChain() {
        @Override public void doFilter(jakarta.servlet.ServletRequest q, jakarta.servlet.ServletResponse s) { reached.incrementAndGet(); }
      });
      if (i == 300) {
        assertEquals(429, response.getStatus());
        assertEquals("55", response.getHeader("Retry-After"));
        assertTrue(response.getContentAsString().contains("RATE_LIMITED"));
      }
    }
    assertEquals(300, reached.get());
  }
}
