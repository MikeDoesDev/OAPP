package org.orgpoints;
/** Only application-owned QR paths may be remembered across OAuth sign-in. */
public final class SignInDestination {
 private SignInDestination() {}
 public static String safe(String value) {
  return value!=null && value.matches("/(?:check-in|join)/[A-Za-z0-9_-]{1,128}") ? value : "/";
 }
}
