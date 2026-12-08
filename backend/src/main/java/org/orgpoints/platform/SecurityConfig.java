package org.orgpoints.platform;
import org.springframework.context.annotation.*;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.orgpoints.officer.Settings;
@Configuration
public class SecurityConfig {
 /** The app's own scripts and styles only; images may be data/blob URLs (QR, previews); no framing. */
 static final String CSP="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
 @Bean RateLimiter rateLimiter(java.time.Clock clock){return new RateLimiter(clock);}
 @Bean SecurityFilterChain security(HttpSecurity http,RateLimiter rateLimiter,Settings settings,org.springframework.beans.factory.ObjectProvider<org.springframework.session.web.http.CookieSerializer> cookies) throws Exception {
  return http.headers(h->h
    .contentSecurityPolicy(c->c.policyDirectives(CSP))
    .referrerPolicy(r->r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
    .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy","camera=(), microphone=(), geolocation=(), payment=(), usb=()")))
   .addFilterAfter(new RateLimitFilter(rateLimiter),AnonymousAuthenticationFilter.class)
   .addFilterAfter(new SessionIdleFilter(settings,cookies.getIfAvailable()),AnonymousAuthenticationFilter.class)
   .authorizeHttpRequests(a->a
   .requestMatchers(request -> "GET".equals(request.getMethod()) && request.getServletPath().matches("/api/calendar/feeds/[A-Za-z0-9_-]{43}\\.ics")).permitAll()
   .requestMatchers("/","/index.html","/assets/**","/favicon.ico","/favicon-32.png","/favicon-64.png","/apple-touch-icon.png","/oa-mark.png","/manifest.json","/sw.js","/icon-192.png","/icon-512.png","/icon-maskable-512.png","/startup/**","/error","/api/health","/api/health/database","/sign-in","/privacy","/oauth2/**","/login/**","/check-in/**","/join/**").permitAll()
   // Screen addresses return only the public app shell; every /api call behind them still requires sign-in and role.
   .requestMatchers(AppRoutes.patterns()).permitAll()
   .anyRequest().authenticated())
   .exceptionHandling(e->e.defaultAuthenticationEntryPointFor((req,res,ex)->{
    res.setStatus(401); res.setContentType("application/json"); res.getWriter().write("{\"code\":\"UNAUTHENTICATED\",\"message\":\"Sign in to continue.\"}");
   },req->req.getRequestURI().startsWith("/api/")))
   .csrf(c->c.csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse()))
   .oauth2Login(o->o.successHandler((request,response,authentication)->{
    var session=request.getSession(false);
    var destination=session==null?null:session.getAttribute("checkInDestination");
    if(session!=null) session.removeAttribute("checkInDestination");
    KeepSignedIn.afterSignIn(request);
    response.sendRedirect(SignInDestination.safe(destination instanceof String?(String)destination:null));
   }))
   .logout(l->l.logoutSuccessUrl("/"))
   .build();
 }
}
