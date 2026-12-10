package org.orgpoints.notifications;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.context.annotation.*;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.orgpoints.events.CalendarFeedSecurityTest;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.SecurityConfig;

/** The Slack endpoints behind the real SecurityConfig (T17): sign-in, CSRF on every write, and only ever the member themselves. */
class SlackSecurityTest {
  @Configuration
  @EnableWebSecurity
  @EnableWebMvc
  @Import({SecurityConfig.class, SlackController.class, ApiErrors.class, Config.Csrf.class})
  static class Config {
    /** The app's /api/csrf (ApiController), without that controller's other dependencies. */
    @org.springframework.web.bind.annotation.RestController
    static class Csrf {
      @org.springframework.web.bind.annotation.GetMapping("/api/csrf")
      Map<String, String> csrf(org.springframework.security.web.csrf.CsrfToken token) {
        return Map.of("token", token.getToken(), "headerName", token.getHeaderName());
      }
    }
    @Bean Clock clock() { return Clock.systemUTC(); }
    @Bean Settings settings() { return mock(Settings.class); }
    @Bean SlackAccounts slack() { return mock(SlackAccounts.class); }
    @Bean MemberAccess access() { return mock(MemberAccess.class); }
    @Bean ClientRegistrationRepository registrations() { return new CalendarFeedSecurityTest.Config().registrations(); }
  }

  AnnotationConfigWebApplicationContext context;
  MockMvc mvc;
  SlackAccounts slack;
  UUID member = UUID.randomUUID(), other = UUID.randomUUID();

  @BeforeEach void start() {
    context = new AnnotationConfigWebApplicationContext();
    context.setServletContext(new MockServletContext());
    context.register(Config.class);
    context.refresh();
    mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(context.getBean(FilterChainProxy.class)).build();
    slack = context.getBean(SlackAccounts.class);
    when(context.getBean(MemberAccess.class).require(any())).thenReturn(new MemberAccess.Member(member, "Alex", "member"));
    when(slack.status(any())).thenReturn(new SlackAccounts.Status(true, false, "alex@example.com", Map.of()));
    when(slack.connect(any())).thenReturn(new SlackAccounts.Status(true, true, "alex@example.com", Map.of()));
  }
  @AfterEach void stop() { context.close(); }

  MockHttpSession session() {
    var id = new OidcIdToken("test-only", Instant.now(), Instant.now().plusSeconds(900),
        Map.of("sub", "test-alex", "email", "alex@example.com", "email_verified", true));
    var user = new DefaultOidcUser(List.of(), id);
    var session = new MockHttpSession();
    session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY,
        new SecurityContextImpl(new OAuth2AuthenticationToken(user, user.getAuthorities(), "google")));
    return session;
  }

  /** A write with a valid CSRF token, as the app sends it. */
  MockHttpServletRequestBuilder withCsrf(MockHttpServletRequestBuilder request, MockHttpSession session) throws Exception {
    var response = mvc.perform(get("/api/csrf").session(session)).andExpect(status().isOk()).andReturn().getResponse();
    var csrf = new tools.jackson.databind.ObjectMapper().readTree(response.getContentAsByteArray());
    return request.session(session).cookie(response.getCookie("XSRF-TOKEN"))
        .header(csrf.get("headerName").asString(), csrf.get("token").asString()).contentType("application/json");
  }

  @Test void everythingNeedsSignIn() throws Exception {
    mvc.perform(get("/api/me/slack")).andExpect(status().isUnauthorized());
    verifyNoInteractions(slack);
  }

  @Test void writesWithoutCsrfAreRefused() throws Exception {
    var session = session();
    mvc.perform(post("/api/me/slack").session(session)).andExpect(status().isForbidden());
    mvc.perform(delete("/api/me/slack").session(session)).andExpect(status().isForbidden());
    mvc.perform(post("/api/me/slack/preferences").session(session).contentType("application/json").content("{\"type\":\"POST\",\"enabled\":false}"))
        .andExpect(status().isForbidden());
    verify(slack, never()).connect(any());
    verify(slack, never()).disconnect(any());
    verify(slack, never()).preference(any(), any(), anyBoolean());
  }

  @Test void aMemberConnectsAndChangesOnlyThemselves() throws Exception {
    var session = session();
    mvc.perform(get("/api/me/slack").session(session)).andExpect(status().isOk())
        .andExpect(content().json("{\"available\":true,\"connected\":false,\"email\":\"alex@example.com\"}"));
    // Another member's ID in the body changes nothing: there is no way to name anyone but yourself.
    mvc.perform(withCsrf(post("/api/me/slack"), session).content("{\"memberId\":\"" + other + "\"}")).andExpect(status().isOk())
        .andExpect(content().json("{\"connected\":true}"));
    verify(slack).connect(member);
    mvc.perform(withCsrf(post("/api/me/slack/preferences"), session).content("{\"type\":\"POST\",\"enabled\":false,\"memberId\":\"" + other + "\"}"))
        .andExpect(status().isOk());
    verify(slack).preference(member, NotificationService.Type.POST, false);
    mvc.perform(withCsrf(delete("/api/me/slack"), session)).andExpect(status().isOk());
    verify(slack).disconnect(member);
    verify(slack, never()).connect(other);
  }

  @Test void refusalsFromTheServiceReachTheMember() throws Exception {
    var session = session();
    when(slack.connect(member)).thenThrow(new org.orgpoints.platform.ApiException(org.springframework.http.HttpStatus.FORBIDDEN, "SLACK_ACTIVE_ONLY", "Slack messages are for active members."));
    mvc.perform(withCsrf(post("/api/me/slack"), session)).andExpect(status().isForbidden())
        .andExpect(content().string(org.hamcrest.Matchers.containsString("Slack messages are for active members.")));
  }
}
