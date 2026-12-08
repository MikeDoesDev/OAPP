package org.orgpoints.finance;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import org.orgpoints.platform.ApiException;

class PayoutsTest {
  @Test void venmoDropsTheAtAndChecksTheShape() {
    assertEquals("alex-member", Payouts.normalize("VENMO", " @alex-member "));
    assertThrows(ApiException.class, () -> Payouts.normalize("VENMO", "abc"));          // too short
    assertThrows(ApiException.class, () -> Payouts.normalize("VENMO", "alex member"));  // space
  }

  @Test void zelleTakesAPhoneOrAnEmail() {
    assertEquals("9795550100", Payouts.normalize("ZELLE", "(979) 555-0100"));
    assertEquals("9795550100", Payouts.normalize("ZELLE", "+1 979 555 0100"));
    assertEquals("alex@example.com", Payouts.normalize("ZELLE", "Alex@Example.com"));
    assertThrows(ApiException.class, () -> Payouts.normalize("ZELLE", "555-0100"));
    assertThrows(ApiException.class, () -> Payouts.normalize("ZELLE", "not an email"));
  }

  @Test void onlyVenmoOrZelle() {
    assertThrows(ApiException.class, () -> Payouts.normalize("CASHAPP", "$alex"));
  }
}
