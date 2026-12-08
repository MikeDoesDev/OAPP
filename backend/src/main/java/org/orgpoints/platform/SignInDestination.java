package org.orgpoints.platform;

/**
 * Where to send a member after Google sign-in. Only the app's own paths may be remembered across sign-in:
 * QR check-in and invitation links, and the app's screens. Anything else (other sites, /api, odd characters)
 * falls back to the home page, so the "next" parameter can never be used to redirect somewhere unexpected.
 * A check-in link keeps its rotating QR code (?c=, RotatingQr), which is the only query that survives.
 */
public final class SignInDestination {
  private SignInDestination() {}

  public static String safe(String value) {
    if (value == null) return "/";
    if (value.matches("/(?:check-in|join)/[A-Za-z0-9_-]{1,128}")) return value;
    if (value.matches("/check-in/[A-Za-z0-9_-]{1,128}\\?c=[A-Z2-7]{8}")) return value;
    // Signed invitation links: <invitation id>.<version>.<signature> (InviteLinks). Exact shape, so no ".." can slip in.
    if (value.matches("/join/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.[1-9][0-9]{0,5}\\.[A-Za-z0-9_-]{43}")) return value;
    return AppRoutes.isScreen(value) ? value : "/";
  }
}
