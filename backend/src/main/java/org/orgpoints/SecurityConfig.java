package org.orgpoints;
import org.springframework.context.annotation.*;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
@Configuration
public class SecurityConfig {
 @Bean SecurityFilterChain security(HttpSecurity http) throws Exception {
  return http.authorizeHttpRequests(a->a
   .requestMatchers("/","/index.html","/assets/**","/favicon.ico","/favicon-32.png","/favicon-64.png","/apple-touch-icon.png","/oa-mark.png","/manifest.json","/icon-192.png","/icon-512.png","/icon-maskable-512.png","/error","/sign-in","/oauth2/**","/login/**","/check-in/**","/join/**").permitAll()
   .anyRequest().authenticated())
   .exceptionHandling(e->e.defaultAuthenticationEntryPointFor((req,res,ex)->{
    res.setStatus(401); res.setContentType("application/json"); res.getWriter().write("{\"code\":\"UNAUTHENTICATED\",\"message\":\"Sign in to continue.\"}");
   },req->req.getRequestURI().startsWith("/api/")))
   .csrf(c->c.csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse()))
   .oauth2Login(o->o.successHandler((request,response,authentication)->{
    var session=request.getSession(false);
    var destination=session==null?null:session.getAttribute("checkInDestination");
    if(session!=null) session.removeAttribute("checkInDestination");
    response.sendRedirect(SignInDestination.safe(destination instanceof String?(String)destination:null));
   }))
   .logout(l->l.logoutSuccessUrl("/"))
   .build();
 }
}
