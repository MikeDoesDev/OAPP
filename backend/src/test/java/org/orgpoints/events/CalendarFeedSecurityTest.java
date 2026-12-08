package org.orgpoints.events;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.time.Clock;
import java.util.UUID;
import org.junit.jupiter.api.*;
import org.springframework.context.annotation.*;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.client.registration.*;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.notifications.NotificationController;
import org.orgpoints.notifications.NotificationService;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.HealthController;
import org.orgpoints.platform.SecurityConfig;

/** Exercises the real SecurityConfig: only an exact GET token route is anonymously accessible. */
public class CalendarFeedSecurityTest {
  @Configuration
  @EnableWebSecurity
  @EnableWebMvc
  @Import({SecurityConfig.class, CalendarFeedController.class, NotificationController.class, HealthController.class, ApiErrors.class})
  public static class Config {
    @Bean Clock clock() { return Clock.systemUTC(); }
    @Bean Settings settings() { return mock(Settings.class); }
    @Bean CalendarFeedService feeds() { return mock(CalendarFeedService.class); }
    @Bean NotificationService notifications() { return mock(NotificationService.class); }
    @Bean MemberAccess access() { return mock(MemberAccess.class); }
    @Bean org.springframework.jdbc.core.JdbcTemplate jdbc() { return mock(org.springframework.jdbc.core.JdbcTemplate.class); }
    @Bean public ClientRegistrationRepository registrations() {
      return new InMemoryClientRegistrationRepository(ClientRegistration.withRegistrationId("google")
          .clientId("test-client").clientSecret("test-only").authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
          .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}").scope("openid", "email")
          .authorizationUri("https://example.invalid/authorize").tokenUri("https://example.invalid/token")
          .jwkSetUri("https://example.invalid/keys").userInfoUri("https://example.invalid/userinfo").userNameAttributeName("sub").build());
    }
  }
  AnnotationConfigWebApplicationContext context;
  MockMvc mvc;
  @BeforeEach void start() {
    context = new AnnotationConfigWebApplicationContext();
    context.setServletContext(new MockServletContext());
    context.register(Config.class); context.refresh();
    mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(context.getBean(FilterChainProxy.class)).build();
  }
  @AfterEach void stop() { context.close(); }

  @Test void exactTokenGetIsPublicAndNoStore() throws Exception {
    String token = "a".repeat(43);
    when(context.getBean(CalendarFeedService.class).calendar(token)).thenReturn("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n");
    String path = "/api/calendar/feeds/" + token + ".ics";
    mvc.perform(get(path).servletPath(path)).andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(header().string("Referrer-Policy", "no-referrer"))
        .andExpect(content().contentTypeCompatibleWith("text/calendar"));
  }

  @Test void healthCheckIsPublicButOnlyThatExactPath() throws Exception {
    mvc.perform(get("/api/health").servletPath("/api/health")).andExpect(status().isOk()).andExpect(content().json("{\"status\":\"UP\"}"));
    mvc.perform(get("/api/health/details")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/healthz")).andExpect(status().isUnauthorized());
  }

  @Test void databaseHealthIsPublicAndReportsTheDatabase() throws Exception {
    var jdbc = context.getBean(org.springframework.jdbc.core.JdbcTemplate.class);
    when(jdbc.queryForObject("SELECT 1", Integer.class)).thenReturn(1);
    mvc.perform(get("/api/health/database").servletPath("/api/health/database")).andExpect(status().isOk())
        .andExpect(content().json("{\"status\":\"UP\",\"database\":\"UP\"}"))
        .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("Cache-Control", "no-store"));
    when(jdbc.queryForObject("SELECT 1", Integer.class)).thenThrow(new org.springframework.dao.DataAccessResourceFailureException("paused"));
    mvc.perform(get("/api/health/database").servletPath("/api/health/database")).andExpect(status().isServiceUnavailable())
        .andExpect(content().json("{\"status\":\"DOWN\",\"database\":\"DOWN\"}"));
    mvc.perform(get("/api/health").servletPath("/api/health")).andExpect(status().isOk());
  }

  /** Browsers fetch the service worker before anyone signs in (mobile-ux-plan item 12); it holds no member data. */
  @Test void serviceWorkerFileIsPublic() throws Exception {
    mvc.perform(get("/sw.js").servletPath("/sw.js"))
        .andExpect(result -> org.junit.jupiter.api.Assertions.assertNotEquals(401, result.getResponse().getStatus(), "/sw.js must not need sign-in"));
    mvc.perform(get("/sw.js.map")).andExpect(status().isUnauthorized());
  }

  @Test void neighboringRoutesAndManagementStayPrivateAndWritesRequireCsrf() throws Exception {
    for (String path : new String[]{"/api/me/calendar-feed", "/api/me/notifications", "/api/me/notifications/preferences",
        "/api/calendar/feeds", "/api/calendar/feeds/short.ics", "/api/calendar/feeds/" + "a".repeat(43) + ".ics/extra"}) {
      mvc.perform(get(path)).andExpect(status().isUnauthorized());
    }
    mvc.perform(post("/api/calendar/feeds/" + "a".repeat(43) + ".ics")).andExpect(status().isForbidden());
    mvc.perform(post("/api/me/calendar-feed/revoke")).andExpect(status().isForbidden());
    mvc.perform(head("/api/calendar/feeds/" + "a".repeat(43) + ".ics")).andExpect(status().isUnauthorized());
    verifyNoInteractions(context.getBean(CalendarFeedService.class), context.getBean(NotificationService.class));
  }

  @Test void controllersDeriveOwnerFromRosterAndRejectInactiveMembers() {
    MemberAccess access = context.getBean(MemberAccess.class);
    CalendarFeedService feeds = context.getBean(CalendarFeedService.class);
    NotificationService notifications = context.getBean(NotificationService.class);
    OidcUser user = mock(OidcUser.class);
    UUID owner = UUID.randomUUID(), semester = UUID.randomUUID();
    when(access.require(user)).thenReturn(new MemberAccess.Member(owner, "Member", "member"));
    var calendarController = context.getBean(CalendarFeedController.class);
    var notificationController = context.getBean(NotificationController.class);
    calendarController.status(user);
    calendarController.rotate(user, new CalendarFeedController.Rotation(semester));
    calendarController.revoke(user);
    notificationController.feed(user, semester);
    verify(feeds).status(owner); verify(feeds).rotate(owner, semester); verify(feeds).revoke(owner);
    verify(notifications).feed(owner, semester);
    reset(feeds, notifications);
    when(access.require(user)).thenThrow(new ApiException(org.springframework.http.HttpStatus.FORBIDDEN, "MEMBERSHIP_REQUIRED", "Inactive"));
    assertThrows(ApiException.class, () -> calendarController.status(user));
    assertThrows(ApiException.class, () -> calendarController.rotate(user, new CalendarFeedController.Rotation(semester)));
    assertThrows(ApiException.class, () -> calendarController.revoke(user));
    assertThrows(ApiException.class, () -> notificationController.feed(user, semester));
    assertThrows(ApiException.class, () -> notificationController.preferences(user));
    assertThrows(ApiException.class, () -> notificationController.preference(user, new NotificationController.Preference(NotificationService.Type.POST, false)));
    assertThrows(ApiException.class, () -> notificationController.read(user, new NotificationController.Read(semester, java.util.List.of())));
    verifyNoInteractions(feeds, notifications);
  }
}
