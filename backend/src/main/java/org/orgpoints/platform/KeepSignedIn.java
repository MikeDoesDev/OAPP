package org.orgpoints.platform;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;

/**
 * "Keep me signed in on this device" (docs/mobile-ux-plan.md, item 1).
 *
 * <p>Without it, the session cookie has no expiry, so phones drop it when the installed app is fully closed and
 * members sign in every time. A kept session gets a cookie that lasts {@link #COOKIE_DAYS} days and is renewed (at
 * most once a day) while it's used; its server-side idle limit is the "kept sessions" setting. Sessions that weren't
 * kept behave exactly as before. Sessions live in the database (Spring Session JDBC), so restarts and deploys don't
 * end them.
 */
@Configuration
public class KeepSignedIn {
  /** Set on the request whenever the session cookie should be written as a lasting cookie. */
  static final String REQUEST_FLAG = "org.orgpoints.keepSignedIn";
  /** On the session: this member chose to stay signed in here. */
  static final String SESSION_FLAG = "keepSignedIn";
  /** On the session before Google sign-in: the choice from the sign-in screen. */
  public static final String CHOICE = "keepSignedInChoice";
  /** On the session: when the lasting cookie was last written (epoch millis). */
  static final String RENEWED_AT = "keepSignedInRenewedAt";
  static final int COOKIE_DAYS = 90;
  static final long RENEW_EVERY_MS = 24L * 3600 * 1000;

  /** The same cookie Spring Boot would make (name SESSION, HttpOnly, SameSite=Lax), plus an expiry for kept sessions. */
  @Bean
  CookieSerializer cookieSerializer(@Value("${server.servlet.session.cookie.secure:true}") boolean secure) {
    var serializer = new DefaultCookieSerializer() {
      @Override
      public void writeCookieValue(CookieValue cookieValue) {
        // An empty value means "delete the cookie" (sign out); leave that alone.
        if (cookieValue.getCookieValue() != null && !cookieValue.getCookieValue().isEmpty()
            && cookieValue.getRequest().getAttribute(REQUEST_FLAG) != null) {
          cookieValue.setCookieMaxAge(COOKIE_DAYS * 24 * 3600);
        }
        super.writeCookieValue(cookieValue);
      }
    };
    serializer.setCookieName("SESSION");
    serializer.setCookiePath("/");
    serializer.setUseHttpOnlyCookie(true);
    serializer.setSameSite("Lax");
    serializer.setUseSecureCookie(secure);
    return serializer;
  }

  static boolean kept(HttpSession session) {
    return session != null && Boolean.TRUE.equals(session.getAttribute(SESSION_FLAG));
  }

  /** Called right after Google sign-in: applies the choice made on the sign-in screen (default: keep). */
  static void afterSignIn(HttpServletRequest request) {
    HttpSession session = request.getSession(false);
    if (session == null) return;
    Object choice = session.getAttribute(CHOICE);
    session.removeAttribute(CHOICE);
    if (Boolean.FALSE.equals(choice)) {
      session.removeAttribute(SESSION_FLAG);
      return;
    }
    session.setAttribute(SESSION_FLAG, true);
    session.setAttribute(RENEWED_AT, System.currentTimeMillis());
    request.setAttribute(REQUEST_FLAG, true);
  }
}
