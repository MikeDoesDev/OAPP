package org.orgpoints.community;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Positions;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;

/**
 * T39: the Slack channel settings change through the officer Settings endpoint, which only an Admin may use once
 * there is one (the existing settings permission), and every change is audited.
 */
class SlackChannelSettingsPermissionTest {
  static TestDatabase database;
  PolicyController controller;
  Settings settings;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { if (database != null) database.close(); }
  @BeforeEach void seed() {
    database.reset();
    settings = database.bean(Settings.class);
    controller = new PolicyController(database.bean(MemberAccess.class), settings, null, null, null, null, null, null, null, null);
  }

  static OidcUser user(String email) {
    var token = new OidcIdToken("test-only", Instant.now(), Instant.now().plusSeconds(300), Map.of("sub", email, "email", email, "email_verified", true));
    return new DefaultOidcUser(List.of(), token);
  }

  HttpStatus refused(String email, String key, String value) {
    return assertThrows(ApiException.class, () -> controller.setSetting(user(email), key, new PolicyController.SettingValue(value))).status;
  }

  @Test void onlyAnAdminChangesTheSlackChannelSettings() {
    var admin = database.member("Andrew Admin", "officer");
    database.member("Olivia Officer", "officer");
    database.member("Alex Member", "member");
    database.bean(Positions.class).set(admin, admin.id(), "admin", true);

    assertEquals(HttpStatus.FORBIDDEN, refused("alex.member@example.com", Settings.SLACK_CHANNEL_ENABLED, "true"));
    assertEquals(HttpStatus.FORBIDDEN, refused("olivia.officer@example.com", Settings.SLACK_CHANNEL_ID, "C0123ABCD"));
    assertEquals(HttpStatus.FORBIDDEN, refused("olivia.officer@example.com", Settings.SLACK_CHANNEL_REMINDERS, "MANDATORY"));
    assertFalse(settings.flag(Settings.SLACK_CHANNEL_ENABLED));
    assertEquals("", settings.get(Settings.SLACK_CHANNEL_ID));

    controller.setSetting(user("andrew.admin@example.com"), Settings.SLACK_CHANNEL_ENABLED, new PolicyController.SettingValue("true"));
    controller.setSetting(user("andrew.admin@example.com"), Settings.SLACK_CHANNEL_ID, new PolicyController.SettingValue("C0123ABCD"));
    controller.setSetting(user("andrew.admin@example.com"), Settings.SLACK_CHANNEL_REMINDERS, new PolicyController.SettingValue("MANDATORY"));
    assertEquals(HttpStatus.UNPROCESSABLE_ENTITY, refused("andrew.admin@example.com", Settings.SLACK_CHANNEL_ID, "#oapp"));
    assertEquals(List.of("Post announcements in a Slack channel: Off → On", "Slack channel ID: Not set → C0123ABCD",
        "Event reminders in the channel: Every event → Mandatory events"),
        database.db().queryForList("SELECT detail FROM audit_log WHERE action='SETTING_CHANGED' ORDER BY created_at", String.class));
  }
}
