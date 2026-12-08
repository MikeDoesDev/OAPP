package org.orgpoints;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import jakarta.servlet.http.Cookie;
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
import org.springframework.test.context.support.TestPropertySourceUtils;
import org.springframework.test.web.servlet.*;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;
import tools.jackson.databind.ObjectMapper;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import org.orgpoints.events.ApiController;
import org.orgpoints.events.CalendarFeedSecurityTest;
import org.orgpoints.group.GoalController;
import org.orgpoints.group.PlacementController;
import org.orgpoints.members.OnboardingController;
import org.orgpoints.members.ProfileController;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.SecurityConfig;

/** Real MVC, CSRF, roster access, services and temporary Postgres. Only the two OAuth sessions are synthetic. */
class MemberExperienceJourneyTest {
  @Configuration @EnableWebMvc @EnableWebSecurity
  @Import({ApiErrors.class, SecurityConfig.class, ApiController.class, ProfileController.class,
      OnboardingController.class, PlacementController.class, GoalController.class})
  static class Web {
    @Bean ClientRegistrationRepository registrations() {
      return new CalendarFeedSecurityTest.Config().registrations();
    }
  }

  static TestDatabase db;
  static AnnotationConfigWebApplicationContext context;
  static MockMvc mvc;
  final ObjectMapper json = new ObjectMapper();

  @BeforeAll static void start() throws Exception {
    db = TestDatabase.start();
    context = new AnnotationConfigWebApplicationContext();
    context.setParent(db.services());
    context.setServletContext(new MockServletContext());
    TestPropertySourceUtils.addInlinedPropertiesToEnvironment(context, "app.public-url=http://localhost");
    context.register(Web.class);
    context.refresh();
    mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(context.getBean(FilterChainProxy.class)).build();
  }
  @AfterAll static void stop() throws Exception {
    if (context != null) context.close();
    if (db != null) db.close();
  }

  private MockHttpSession session(String email) {
    var id = new OidcIdToken("test-only", Instant.now(), Instant.now().plusSeconds(900),
        Map.of("sub", "test-" + email, "email", email, "email_verified", true));
    var user = new DefaultOidcUser(java.util.List.of(), id);
    var auth = new OAuth2AuthenticationToken(user, user.getAuthorities(), "google");
    var session = new MockHttpSession();
    session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, new SecurityContextImpl(auth));
    return session;
  }

  private ResultActions write(MockHttpSession session, String path, Object body) throws Exception {
    var response = mvc.perform(get("/api/csrf").session(session)).andExpect(status().isOk()).andReturn().getResponse();
    var csrf = json.readTree(response.getContentAsByteArray());
    Cookie cookie = response.getCookie("XSRF-TOKEN");
    return mvc.perform(post(path).session(session).cookie(cookie)
        .header(csrf.get("headerName").asString(), csrf.get("token").asString())
        .contentType("application/json").content(json.writeValueAsBytes(body)));
  }

  @Test void upgradesAnExistingV24MemberWithoutChangingTheirRosterIdentityOrPhoto() {
    var source = db.bean(javax.sql.DataSource.class);
    var old = org.flywaydb.core.Flyway.configure().dataSource(source).schemas("upgrade_fixture").target("24").load();
    old.migrate();
    var id = UUID.randomUUID();
    db.db().update("""
        INSERT INTO upgrade_fixture.members(id,display_name,email,google_subject)
        VALUES (?,'Roster Alex','original@example.com','original-subject')""", id);
    db.db().update("INSERT INTO upgrade_fixture.member_profiles(member_id,major) VALUES (?,'Design')", id);
    byte[] oldPhoto = {1,2,3};
    db.db().update("INSERT INTO upgrade_fixture.member_photos(member_id,image) VALUES (?,?)", id, oldPhoto);
    org.flywaydb.core.Flyway.configure().dataSource(source).schemas("upgrade_fixture").load().migrate();
    var row = db.db().queryForMap("""
        SELECT m.email,m.google_subject,p.major,p.preferred_name,i.display_name,i.photo_revision,ph.image
        FROM upgrade_fixture.members m JOIN upgrade_fixture.member_profiles p ON p.member_id=m.id
        JOIN upgrade_fixture.member_public_identity i ON i.id=m.id
        JOIN upgrade_fixture.member_photos ph ON ph.member_id=m.id WHERE m.id=?""",id);
    Assertions.assertEquals("Roster Alex", row.get("display_name"));
    Assertions.assertEquals("original-subject", row.get("google_subject"));
    Assertions.assertEquals("original@example.com", row.get("email"));
    Assertions.assertEquals("Design", row.get("major"));
    Assertions.assertNull(row.get("preferred_name"));
    Assertions.assertNotNull(row.get("photo_revision"));
    Assertions.assertArrayEquals(oldPhoto, (byte[]) row.get("image"));
  }

  @Test void memberCompletesChecklistWithPrivateContactsAndManagerPlacement() throws Exception {
    var member = db.member("Alex", "member");
    var manager = db.member("Terry", "member");
    var semester = db.semester("Fall", "2026-08-01", "2026-12-01");
    var group = UUID.randomUUID();
    var founder = db.member("Founder", "officer");
    var positions = db.bean(Positions.class);
    positions.set(founder, founder.id(), "admin", true);
    positions.set(founder, manager.id(), "leadership", true);
    db.db().update("INSERT INTO leadership_groups(id,semester_id,name) VALUES (?,?,'Oak')", group, semester);
    var alex = session("alex@example.com");
    var terry = session("terry@example.com");
    String onboarding = "/api/me/onboarding?semester=" + semester;
    String queue = "/api/leadership/" + semester + "/placements";
    String placement = "/api/group/" + semester + "/placement";

    mvc.perform(get(onboarding)).andExpect(status().isUnauthorized());
    mvc.perform(post(placement).session(alex)).andExpect(status().isForbidden());
    mvc.perform(get(onboarding).session(alex)).andExpect(jsonPath("$.completed").value(0));
    write(alex, "/api/me/profile", Map.of("preferredName","Alex Rivera", "personalEmail","home@example.com",
        "schoolWorkEmail","school@example.com", "major","Design", "ccYear",26, "gradMonth",5, "gradYear",2028))
        .andExpect(status().isOk());
    mvc.perform(get("/api/me/profile").session(alex)).andExpect(jsonPath("$.email").value("alex@example.com"))
        .andExpect(jsonPath("$.personal_email").value("home@example.com"));
    mvc.perform(get("/api/members/" + member.id()).session(terry))
        .andExpect(jsonPath("$.display_name").value("Alex Rivera"))
        .andExpect(jsonPath("$.personal_email").doesNotHaveJsonPath())
        .andExpect(jsonPath("$.school_work_email").doesNotHaveJsonPath());

    write(alex, "/api/me/onboarding/points-reviewed", Map.of("semester", semester))
        .andExpect(status().isOk()).andExpect(jsonPath("$.completed").value(2));
    var result = write(alex, placement, Map.of()).andExpect(status().isOk())
        .andExpect(jsonPath("$.state").value("PENDING")).andReturn().getResponse();
    String request = json.readTree(result.getContentAsByteArray()).get("requestId").asString();
    mvc.perform(get("/api/group/" + semester).session(alex))
        .andExpect(jsonPath("$.placement.requestId").value(request)).andExpect(jsonPath("$.members").doesNotHaveJsonPath());
    mvc.perform(get(onboarding).session(alex)).andExpect(jsonPath("$.steps[2].state").value("WAITING"));
    mvc.perform(get(queue).session(alex)).andExpect(status().isForbidden());
    mvc.perform(get(queue).session(terry)).andExpect(status().isOk())
        .andExpect(jsonPath("$[0].id").value(request)).andExpect(jsonPath("$[0].name").value("Alex Rivera"));
    String decision = "/api/leadership/placements/" + request;
    write(terry, decision + "/approve", Map.of("groupId",group))
        .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ASSIGNED"));
    write(terry, decision + "/decline", Map.of("note", "Groups full"))
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("ALREADY_DECIDED"));
    mvc.perform(get("/api/group/" + semester).session(alex)).andExpect(jsonPath("$.assigned").value(true))
        .andExpect(jsonPath("$.group.id").value(group.toString())).andExpect(jsonPath("$.placement.state").value("ASSIGNED"));
    mvc.perform(get(onboarding).session(session("alex@example.com"))).andExpect(status().isOk())
        .andExpect(jsonPath("$.steps[2].placement").value("ASSIGNED")).andExpect(jsonPath("$.completed").value(3));
    write(alex, "/api/me/onboarding/dismiss", Map.of("semester", semester, "dismissed", true))
        .andExpect(status().isOk()).andExpect(jsonPath("$.dismissed").value(true));
    mvc.perform(get(onboarding).session(session("alex@example.com"))).andExpect(jsonPath("$.dismissed").value(true));
  }
}
