package org.orgpoints.platform;

import java.io.IOException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.filter.OncePerRequestFilter;
import org.orgpoints.officer.Settings;

/**
 * Applies the officer setting "Sign out after this long without activity" to signed-in sessions.
 * The value is cached for a minute so the setting isn't read from the database on every request;
 * a change therefore takes effect within a minute, on each member's next request.
 */
public class SessionIdleFilter extends OncePerRequestFilter {
  private static final long CACHE_MS = 60_000;

  private final Settings settings;
  private final org.springframework.session.web.http.CookieSerializer cookies;
  private volatile int cachedSeconds = 30 * 60;
  private volatile int cachedKeptSeconds = 30 * 24 * 3600;
  private volatile long cachedAt;

  public SessionIdleFilter(Settings settings) {
    this(settings, null);
  }

  /** {@code cookies} renews the lasting cookie of kept sessions; null skips renewal (tests). */
  public SessionIdleFilter(Settings settings, org.springframework.session.web.http.CookieSerializer cookies) {
    this.settings = settings;
    this.cookies = cookies;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    HttpSession session = request.getSession(false);
    if (session != null && request.getUserPrincipal() != null) {
      boolean kept = KeepSignedIn.kept(session);
      idleSeconds();
      int seconds = kept ? cachedKeptSeconds : cachedSeconds;
      if (session.getMaxInactiveInterval() != seconds) session.setMaxInactiveInterval(seconds);
      // Kept sessions: rewrite the lasting cookie about once a day, so its expiry moves forward while it's used.
      if (kept && cookies != null) {
        Object at = session.getAttribute(KeepSignedIn.RENEWED_AT);
        long now = System.currentTimeMillis();
        if (!(at instanceof Long last) || now - last > KeepSignedIn.RENEW_EVERY_MS) {
          request.setAttribute(KeepSignedIn.REQUEST_FLAG, true);
          cookies.writeCookieValue(new org.springframework.session.web.http.CookieSerializer.CookieValue(request, response, session.getId()));
          session.setAttribute(KeepSignedIn.RENEWED_AT, now);
        }
      }
    }
    chain.doFilter(request, response);
  }

  private int idleSeconds() {
    long now = System.currentTimeMillis();
    if (now - cachedAt > CACHE_MS) {
      try {
        cachedSeconds = settings.number(Settings.SESSION_IDLE_MINUTES) * 60;
        cachedKeptSeconds = settings.number(Settings.SESSION_KEPT_DAYS) * 24 * 3600;
      } catch (RuntimeException e) {
        // Keep the last known value: a database hiccup must never sign everyone out or block requests.
      }
      cachedAt = now;
    }
    return cachedSeconds;
  }
}
