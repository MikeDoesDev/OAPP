package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.session.web.http.CookieSerializer;
import org.orgpoints.officer.Settings;

/** docs/mobile-ux-plan.md item 1: kept sessions get a lasting, renewing cookie; others are unchanged. */
class KeepSignedInTest {
  final CookieSerializer cookies = new KeepSignedIn().cookieSerializer(true);

  private String write(MockHttpServletRequest request, String value) {
    var response = new MockHttpServletResponse();
    cookies.writeCookieValue(new CookieSerializer.CookieValue(request, response, value));
    return response.getHeader("Set-Cookie");
  }

  @Test void onlyKeptSessionsGetALastingCookie() {
    var plain = write(new MockHttpServletRequest(), "abc");
    assertTrue(plain.startsWith("SESSION="), plain);
    assertFalse(plain.contains("Max-Age"), "a browser-session cookie, as before: " + plain);
    assertTrue(plain.contains("HttpOnly") && plain.contains("Secure") && plain.contains("SameSite=Lax"), plain);

    var kept = new MockHttpServletRequest();
    kept.setAttribute(KeepSignedIn.REQUEST_FLAG, true);
    var header = write(kept, "abc");
    assertTrue(header.contains("Max-Age=" + KeepSignedIn.COOKIE_DAYS * 24 * 3600), header);

    // Signing out deletes the cookie even for a kept session.
    var signOut = write(kept, "");
    assertTrue(signOut.contains("Max-Age=0"), signOut);
  }

  @Test void theSignInChoiceDecides() {
    var request = new MockHttpServletRequest();
    var session = new MockHttpSession();
    request.setSession(session);
    KeepSignedIn.afterSignIn(request);
    assertTrue(KeepSignedIn.kept(session), "kept unless the member unticked it");
    assertNotNull(request.getAttribute(KeepSignedIn.REQUEST_FLAG));

    var declined = new MockHttpServletRequest();
    var other = new MockHttpSession();
    other.setAttribute(KeepSignedIn.CHOICE, false);
    declined.setSession(other);
    KeepSignedIn.afterSignIn(declined);
    assertFalse(KeepSignedIn.kept(other));
    assertNull(declined.getAttribute(KeepSignedIn.REQUEST_FLAG));
  }

  @Test void keptSessionsUseTheLongerLimitAndRenewTheirCookieDaily() throws Exception {
    var settings = org.mockito.Mockito.mock(Settings.class);
    org.mockito.Mockito.when(settings.number(Settings.SESSION_IDLE_MINUTES)).thenReturn(30);
    org.mockito.Mockito.when(settings.number(Settings.SESSION_KEPT_DAYS)).thenReturn(30);
    var filter = new SessionIdleFilter(settings, cookies);

    var session = new MockHttpSession();
    session.setAttribute(KeepSignedIn.SESSION_FLAG, true);
    session.setAttribute(KeepSignedIn.RENEWED_AT, System.currentTimeMillis() - 2 * KeepSignedIn.RENEW_EVERY_MS);
    var request = new MockHttpServletRequest();
    request.setSession(session);
    request.setUserPrincipal(() -> "member");
    var response = new MockHttpServletResponse();
    filter.doFilter(request, response, (req, res) -> { });
    assertEquals(30 * 24 * 3600, session.getMaxInactiveInterval());
    assertTrue(String.valueOf(response.getHeader("Set-Cookie")).contains("Max-Age="), "renewed after a day");

    var again = new MockHttpServletResponse();
    filter.doFilter(request, again, (req, res) -> { });
    assertNull(again.getHeader("Set-Cookie"), "not rewritten on every request");

    var plainSession = new MockHttpSession();
    var plain = new MockHttpServletRequest();
    plain.setSession(plainSession);
    plain.setUserPrincipal(() -> "member");
    filter.doFilter(plain, new MockHttpServletResponse(), (req, res) -> { });
    assertEquals(30 * 60, plainSession.getMaxInactiveInterval(), "unkept sessions keep the short limit");
  }
}
