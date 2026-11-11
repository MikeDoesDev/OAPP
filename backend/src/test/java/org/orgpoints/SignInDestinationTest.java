package org.orgpoints;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class SignInDestinationTest {
 @Test void keepsCheckInDestination() {
  assertEquals("/check-in/Abc_123-xyz",SignInDestination.safe("/check-in/Abc_123-xyz"));
 }
 @Test void rejectsExternalAndMalformedDestinations() {
  for(String value:new String[]{"https://example.com","//example.com","/check-in/../secret","/check-in/a?next=https://example.com","/api/me","/check-in/","/check-in/a/b"}) assertEquals("/",SignInDestination.safe(value));
  assertEquals("/",SignInDestination.safe(null));
 }
}
