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

/** The push endpoints behind the real SecurityConfig: sign-in, CSRF on every write, and 3 tests an hour. */
class PushSecurityTest {
  @Configuration
  @EnableWebSecurity
  @EnableWebMvc
  @Import({SecurityConfig.class, PushController.class, ApiErrors.class, Config.Csrf.class})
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
    @Bean PushSubscriptions push() { return mock(PushSubscriptions.class); }
    @Bean MemberAccess access() { return mock(MemberAccess.class); }
    @Bean ClientRegistrationRepository registrations() { return new CalendarFeedSecurityTest.Config().registrations(); }
  }

  static final String DEVICE = "{\"endpoint\":\"https://fcm.googleapis.com/fcm/send/x\",\"p256dh\":\"k\",\"auth\":\"a\"}";
  static final String ENDPOINT = "{\"endpoint\":\"https://fcm.googleapis.com/fcm/send/x\"}";
  AnnotationConfigWebApplicationContext context;
  MockMvc mvc;
  PushSubscriptions push;
  UUID member = UUID.randomUUID();

  @BeforeEach void start() {
    context = new AnnotationConfigWebApplicationContext();
    context.setServletContext(new MockServletContext());
    context.register(Config.class);
    context.refresh();
    mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(context.getBean(FilterChainProxy.class)).build();
    push = context.getBean(PushSubscriptions.class);
    when(context.getBean(MemberAccess.class).require(any())).thenReturn(new MemberAccess.Member(member, "Alex", "member"));
    when(push.config()).thenReturn(new PushSubscriptions.Config(false, null));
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
    mvc.perform(get("/api/push/config")).andExpect(status().isUnauthorized());
    verifyNoInteractions(push);
  }

  @Test void writesWithoutCsrfAreRefused() throws Exception {
    var session = session();
    mvc.perform(post("/api/me/push-subscriptions").session(session).contentType("application/json").content(DEVICE)).andExpect(status().isForbidden());
    mvc.perform(delete("/api/me/push-subscriptions").session(session).contentType("application/json").content(ENDPOINT)).andExpect(status().isForbidden());
    mvc.perform(post("/api/me/push-subscriptions/test").session(session).contentType("application/json").content(ENDPOINT)).andExpect(status().isForbidden());
    verify(push, never()).save(any(), any());
    verify(push, never()).remove(any(), any());
    verify(push, never()).sendTest(any(), any());
  }

  @Test void signedInMemberManagesOwnDevices() throws Exception {
    var session = session();
    mvc.perform(get("/api/push/config").session(session)).andExpect(status().isOk()).andExpect(content().json("{\"enabled\":false,\"publicKey\":null}"));
    mvc.perform(withCsrf(post("/api/me/push-subscriptions"), session).content(DEVICE)).andExpect(status().isOk());
    verify(push).save(eq(member), eq(new PushSubscriptions.Device("https://fcm.googleapis.com/fcm/send/x", "k", "a", null)));
    mvc.perform(withCsrf(post("/api/me/push-subscriptions/test"), session).content(ENDPOINT)).andExpect(status().isAccepted());
    verify(push).sendTest(member, "https://fcm.googleapis.com/fcm/send/x");
    mvc.perform(withCsrf(delete("/api/me/push-subscriptions"), session).content(ENDPOINT)).andExpect(status().isOk());
    verify(push).remove(member, "https://fcm.googleapis.com/fcm/send/x");
  }

  @Test void testIsLimitedToThreeAnHour() throws Exception {
    var session = session();
    for (int i = 0; i < 3; i++) mvc.perform(withCsrf(post("/api/me/push-subscriptions/test"), session).content(ENDPOINT)).andExpect(status().isAccepted());
    mvc.perform(withCsrf(post("/api/me/push-subscriptions/test"), session).content(ENDPOINT))
        .andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
    verify(push, times(3)).sendTest(any(), any());
  }
}
