package org.orgpoints;

import java.io.IOException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Applies the officer setting "Sign out after this long without activity" to signed-in sessions.
 * The value is cached for a minute so the setting isn't read from the database on every request;
 * a change therefore takes effect within a minute, on each member's next request.
 */
public class SessionIdleFilter extends OncePerRequestFilter {
  private static final long CACHE_MS = 60_000;

  private final Settings settings;
  private volatile int cachedSeconds = 30 * 60;
  private volatile long cachedAt;

  public SessionIdleFilter(Settings settings) {
    this.settings = settings;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    HttpSession session = request.getSession(false);
    if (session != null && request.getUserPrincipal() != null) {
      int seconds = idleSeconds();
      if (session.getMaxInactiveInterval() != seconds) session.setMaxInactiveInterval(seconds);
    }
    chain.doFilter(request, response);
  }

  private int idleSeconds() {
    long now = System.currentTimeMillis();
    if (now - cachedAt > CACHE_MS) {
      try {
        cachedSeconds = settings.number(Settings.SESSION_IDLE_MINUTES) * 60;
      } catch (RuntimeException e) {
        // Keep the last known value: a database hiccup must never sign everyone out or block requests.
      }
      cachedAt = now;
    }
    return cachedSeconds;
  }
}
