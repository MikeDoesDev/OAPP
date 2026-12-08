package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.web.bind.annotation.GetMapping;
import org.orgpoints.officer.PortalController;
import org.orgpoints.roster.InviteLinks;

class SignInDestinationTest {
  @Test
  void keepsCheckInDestination() {
    assertEquals("/check-in/Abc_123-xyz", SignInDestination.safe("/check-in/Abc_123-xyz"));
  }

  /** T10: a rotating QR code (?c=) survives Google sign-in, so the member lands back on a check-in that still works. */
  @Test
  void keepsARotatingQrCodeOnCheckInLinksOnly() {
    assertEquals("/check-in/Abc_123-xyz?c=ABCD2345", SignInDestination.safe("/check-in/Abc_123-xyz?c=ABCD2345"));
    for (String value : new String[] {"/check-in/Abc?c=abcd2345", "/check-in/Abc?c=ABCD234", "/check-in/Abc?c=ABCD23456", "/check-in/Abc?c=ABCD1890",
        "/check-in/Abc?c=ABCD2345&next=https://example.com", "/check-in/Abc?x=ABCD2345", "/join/Abc?c=ABCD2345", "/events?c=ABCD2345"})
      assertEquals("/", SignInDestination.safe(value), value);
  }

  @Test
  void keepsSignedInvitationLinks() {
    String signed = "/join/3f0c1a2b-aaaa-bbbb-cccc-1234567890ab.2." + "A".repeat(42) + "_";
    assertEquals(signed, SignInDestination.safe(signed));
    String real = "/join/" + new InviteLinks(null, "test-key", "").token(java.util.UUID.randomUUID(), 1);
    assertEquals(real, SignInDestination.safe(real), "the links InviteLinks makes survive sign-in");
    for (String value : new String[] {"/join/3f0c1a2b-aaaa-bbbb-cccc-1234567890ab.0." + "A".repeat(43), "/join/../api/me",
        "/join/3f0c1a2b-aaaa-bbbb-cccc-1234567890ab..", "/join/a.b.c", "/join/3f0c1a2b-aaaa-bbbb-cccc-1234567890ab.1." + "A".repeat(43) + "/x"})
      assertEquals("/", SignInDestination.safe(value), value);
  }

  @Test
  void keepsAppScreens() {
    for (String value : new String[] {"/progress", "/events", "/events/3f0c1a2b-aaaa-bbbb-cccc-1234567890ab", "/officer/requests",
        "/officer/members/3f0c1a2b-aaaa-bbbb-cccc-1234567890ab", "/group/portal", "/me"})
      assertEquals(value, SignInDestination.safe(value));
  }

  @Test
  void rejectsExternalAndMalformedDestinations() {
    for (String value : new String[] {"https://example.com", "//example.com", "/check-in/../secret", "/check-in/a?next=https://example.com",
        "/api/me", "/check-in/", "/check-in/a/b", "/events/../api/me", "/events?x=1", "/events/%2e%2e", "/unknown", "/apiary",
        "/officer/a/b/c/d", "/events//evil.example", "/progress.html", "/logout"})
      assertEquals("/", SignInDestination.safe(value), value);
    assertEquals("/", SignInDestination.safe(null));
  }

  /** The app shell is served for exactly the screens AppRoutes lists, and never for /api. */
  @Test
  void shellMappingsMatchTheRouteList() throws Exception {
    Set<String> mapped = Arrays.stream(PortalController.class.getDeclaredMethod("screen").getAnnotation(GetMapping.class).value())
        .collect(Collectors.toSet());
    assertEquals(Set.of(AppRoutes.patterns()), mapped);
    assertTrue(mapped.stream().noneMatch(p -> p.startsWith("/api")));
    assertFalse(AppRoutes.isScreen("/api/me"));
  }
}
