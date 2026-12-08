package org.orgpoints.platform;

import java.io.IOException;
import java.security.Principal;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Per-caller request limits: signed-in members are keyed by their account, everyone else by IP address.
 * Registered after Spring Security (see SecurityConfig) so the signed-in user is known.
 *
 * <p>Behind a hosting proxy, set server.forward-headers-strategy=framework so the IP is the visitor's, not the proxy's.
 */
public class RateLimitFilter extends OncePerRequestFilter {
  private final RateLimiter limiter;

  public RateLimitFilter(RateLimiter limiter) {
    this.limiter = limiter;
  }

  static RateLimiter.Rule ruleFor(String method, String path) {
    if (path.equals("/sign-in") || path.startsWith("/oauth2/authorization/") || path.startsWith("/login/oauth2/")) return RateLimiter.Rule.SIGN_IN;
    if (!path.startsWith("/api/")) return null;
    boolean write = !method.equals("GET") && !method.equals("HEAD") && !method.equals("OPTIONS");
    if (write && path.startsWith("/api/check-ins/")) return RateLimiter.Rule.CHECK_IN;
    if (write && path.equals("/api/me/push-subscriptions/test")) return RateLimiter.Rule.PUSH_TEST;
    if (write && (path.endsWith("/photo") || path.endsWith("/photos"))) return RateLimiter.Rule.UPLOAD;
    return write ? RateLimiter.Rule.WRITE : RateLimiter.Rule.READ;
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    var rule = ruleFor(request.getMethod(), request.getRequestURI());
    if (rule != null) {
      Principal user = request.getUserPrincipal();
      String caller = user != null ? "user:" + user.getName() : "ip:" + request.getRemoteAddr();
      long retryAfter = limiter.hit(rule, caller);
      if (retryAfter > 0) {
        response.setStatus(429);
        response.setHeader("Retry-After", String.valueOf(retryAfter));
        response.setContentType("application/json");
        response.getWriter().write("{\"code\":\"RATE_LIMITED\",\"message\":\"Too many requests. Wait a minute and try again.\"}");
        return;
      }
    }
    chain.doFilter(request, response);
  }
}
