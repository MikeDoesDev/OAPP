package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.Mockito.mock;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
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
 * The privacy notice (T4) must open without signing in, because Google's reviewers and new members read it before
 * they have an account. Exercises the real SecurityConfig and PortalController: /privacy is public and returns the
 * app shell, while everything under /api still requires sign-in.
 */
class PrivacyNoticeSecurityTest {

  @Configuration
  @EnableWebSecurity
  @EnableWebMvc
  @Import({SecurityConfig.class, PortalController.class, HealthController.class, ApiErrors.class})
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
  void privacyNoticeOpensSignedOutAndServesTheAppShell() throws Exception {
    mvc.perform(get("/privacy").servletPath("/privacy"))
        .andExpect(status().isOk())
        .andExpect(forwardedUrl("/index.html"));
  }

  @Test
  void signInStaysPublicTheSameWay() throws Exception {
    mvc.perform(get("/sign-in").servletPath("/sign-in"))
        .andExpect(result -> assertNotEquals(401, result.getResponse().getStatus(), "/sign-in must not need sign-in"));
  }

  @Test
  void onlyTheExactPrivacyAddressIsOpened() throws Exception {
    mvc.perform(get("/privacy/anything").servletPath("/privacy/anything")).andExpect(status().isUnauthorized());
    mvc.perform(get("/privacy.json").servletPath("/privacy.json")).andExpect(status().isUnauthorized());
  }

  @Test
  void everyApiAddressStillRequiresSignIn() throws Exception {
    for (String path : new String[]{"/api/privacy", "/api/me", "/api/me/profile", "/api/members", "/api/officer/roster",
        "/api/me/point-requests", "/api/semesters"}) {
      mvc.perform(get(path).servletPath(path)).andExpect(status().isUnauthorized());
    }
  }
}
