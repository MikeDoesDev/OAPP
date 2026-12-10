package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.web.FilterChainProxy;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import org.orgpoints.officer.PortalController;
import org.orgpoints.officer.Settings;

/**
 * Cache headers on each kind of path (T8a), through the real SecurityConfig: hashed build files are kept for a year;
 * the app shell, service worker and manifest are always checked, so a release shows at once; icons, whose names never
 * change, are kept for a day and then checked; /api keeps "no-store".
 * The files come from src/test/resources/static, standing in for the built app.
 */
class StaticFileCachingTest {

  static final String FOREVER = "max-age=31536000, public, immutable";
  static final String ALWAYS_CHECK = "no-cache";
  static final String A_DAY = "max-age=86400, must-revalidate, public";
  static final String NEVER_STORE = "no-cache, no-store, max-age=0, must-revalidate";

  @Configuration
  @EnableWebSecurity
  @EnableWebMvc
  @Import({SecurityConfig.class, StaticFileCaching.class, PortalController.class, HealthController.class, ApiErrors.class})
  static class Config {
    @Bean Clock clock() { return Clock.systemUTC(); }
    @Bean Settings settings() { return mock(Settings.class); }
    @Bean org.springframework.jdbc.core.JdbcTemplate jdbc() { return mock(org.springframework.jdbc.core.JdbcTemplate.class); }
    @Bean ClientRegistrationRepository registrations() {
      return new InMemoryClientRegistrationRepository(ClientRegistration.withRegistrationId("google")
          .clientId("test-client").clientSecret("test-only").authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
          .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}").scope("openid", "email")
          .authorizationUri("https://example.invalid/authorize").tokenUri("https://example.invalid/token")
          .jwkSetUri("https://example.invalid/keys").userInfoUri("https://example.invalid/userinfo").userNameAttributeName("sub").build());
    }
  }

  private AnnotationConfigWebApplicationContext context;
  private MockMvc mvc;

  @BeforeEach
  void start() {
    context = new AnnotationConfigWebApplicationContext();
    context.setServletContext(new MockServletContext());
    context.register(Config.class);
    context.refresh();
    mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(context.getBean(FilterChainProxy.class)).build();
  }

  @AfterEach
  void stop() {
    context.close();
  }

  @Test
  void hashedBuildFilesAreKeptForAYear() throws Exception {
    mvc.perform(get("/assets/index-T8a.js").servletPath("/assets/index-T8a.js"))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", FOREVER));
  }

  @Test
  void theAppShellServiceWorkerAndManifestAreAlwaysChecked() throws Exception {
    for (String path : new String[]{"/index.html", "/sw.js", "/manifest.json"}) {
      mvc.perform(get(path).servletPath(path))
          .andExpect(status().isOk())
          .andExpect(header().string("Cache-Control", ALWAYS_CHECK))
          .andExpect(header().doesNotExist("Expires"))
          .andExpect(header().exists("Last-Modified")); // so the check is a small "304 Not Modified"
    }
  }

  @Test
  void iconsAndLaunchImagesAreKeptForADayThenChecked() throws Exception {
    for (String path : new String[]{"/favicon-32.png", "/apple-touch-icon.png", "/icon-192.png", "/startup/1170x2532.png"}) {
      mvc.perform(get(path).servletPath(path))
          .andExpect(status().isOk())
          .andExpect(header().string("Cache-Control", A_DAY))
          .andExpect(header().exists("Last-Modified")); // so the check after a day is a small "304 Not Modified"
    }
  }

  @Test
  void theHomePageAndEveryScreenAddressServeThatSameShell() throws Exception {
    // MockMvc records a forward without following it; /index.html itself is covered above.
    mvc.perform(get("/")).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
    for (String path : new String[]{"/progress", "/officer/requests/gd", "/events/123", "/privacy"}) {
      mvc.perform(get(path).servletPath(path)).andExpect(status().isOk()).andExpect(forwardedUrl("/index.html"));
    }
  }

  @Test
  void theLaunchStartupImagesLoadSignedOut() throws Exception {
    // T21: an iPhone fetches these when the app is added to the Home Screen, before anyone has signed in.
    String path = "/startup/1170x2532.png";
    mvc.perform(get(path).servletPath(path))
        .andExpect(result -> assertNotEquals(401, result.getResponse().getStatus(), path + " must not need sign-in"));
  }

  @Test
  void apiAnswersKeepTheirNoStoreHeaders() throws Exception {
    mvc.perform(get("/api/health").servletPath("/api/health"))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", NEVER_STORE));
    mvc.perform(get("/api/me").servletPath("/api/me"))
        .andExpect(status().isUnauthorized())
        .andExpect(header().string("Cache-Control", NEVER_STORE));
  }
}
