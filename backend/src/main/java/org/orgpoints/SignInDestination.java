package org.orgpoints;

/**
 * Where to send a member after Google sign-in. Only the app's own paths may be remembered across sign-in:
 * QR check-in and invitation links, and the app's screens. Anything else (other sites, /api, odd characters)
 * falls back to the home page, so the "next" parameter can never be used to redirect somewhere unexpected.
 */
public final class SignInDestination {
  private SignInDestination() {}

  public static String safe(String value) {
    if (value == null) return "/";
    if (value.matches("/(?:check-in|join)/[A-Za-z0-9_-]{1,128}")) return value;
    return AppRoutes.isScreen(value) ? value : "/";
  }
}
