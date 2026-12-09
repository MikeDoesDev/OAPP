package org.orgpoints.members;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Alumni can use the directory, the alumni map, their own profile (with the saved Venmo or Zelle they may share,
 * D18) and phone notifications, and nothing else (docs/decisions.md D6d):
 * never points, attendance, events, check-in, groups, requests or resources. Enforced here, on the server, for every
 * API request, so a hidden screen can't be reached by typing its address.
 */
@Component
public class AlumniGate extends OncePerRequestFilter {
  /** The only API paths an alumnus may call. */
  static final List<Pattern> ALLOWED = List.of(
      Pattern.compile("/api/me"), Pattern.compile("/api/me/profile(/.*)?"), Pattern.compile("/api/me/work"),
      Pattern.compile("/api/members(/[^/]+(/photo)?)?"), Pattern.compile("/api/alumni/map"),
      // The saved Venmo or Zelle only: never reimbursement requests (T26).
      Pattern.compile("/api/me/payout"),
      Pattern.compile("/api/csrf"), Pattern.compile("/api/health"), Pattern.compile("/api/logout"),
      // Phone notifications carry no points (T9).
      Pattern.compile("/api/push/config"), Pattern.compile("/api/me/push-subscriptions(/test)?"));

  private final JdbcTemplate db;

  public AlumniGate(JdbcTemplate db) { this.db = db; }

  static boolean allowed(String path) {
    return ALLOWED.stream().anyMatch(p -> p.matcher(path).matches());
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    String path = request.getRequestURI();
    return !path.startsWith("/api/") || allowed(path);
  }

  @Override
  protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
    var auth = SecurityContextHolder.getContext().getAuthentication();
    if (auth != null && auth.getPrincipal() instanceof OidcUser user && user.getEmail() != null) {
      Boolean alumnus = db.query("""
          SELECT NOT active AND alumni_since IS NOT NULL FROM members WHERE google_subject=? OR (google_subject IS NULL AND email=?)""",
          rs -> rs.next() ? rs.getBoolean(1) : null, user.getSubject(), user.getEmail().trim().toLowerCase(Locale.ROOT));
      if (Boolean.TRUE.equals(alumnus)) {
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setContentType("application/json");
        response.getWriter().write("{\"code\":\"ALUMNI_LIMIT\",\"message\":\"As an alumnus you can use the directory, the map and your own profile.\"}");
        return;
      }
    }
    chain.doFilter(request, response);
  }
}
