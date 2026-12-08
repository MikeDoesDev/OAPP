package org.orgpoints.platform;

import java.util.Arrays;
import java.util.regex.Pattern;

/**
 * The browser app's own screen addresses (client-side routes), e.g. /events/123 or /officer/roster.
 * The server answers these with the app shell (index.html); the screens then load their data from /api,
 * which always checks sign-in and role. Keep this list in step with the routes in frontend/src/app/App.tsx.
 */
public final class AppRoutes {
  private AppRoutes() {}

  /** First path segment of every screen. Never include "api". */
  static final String[] SECTIONS = {
    "progress", "events", "attendance", "group", "members", "me", "officer",
    "more", "bulletin", "polls", "docs", "notifications"
  };

  /** Spring path patterns covering every screen, for request mappings and security rules. */
  static String[] patterns() {
    return Arrays.stream(SECTIONS).flatMap(s -> java.util.stream.Stream.of("/" + s, "/" + s + "/**")).toArray(String[]::new);
  }

  /** A screen path: a known section plus up to three simple segments, with no query, dots or encoded characters. */
  private static final Pattern SCREEN =
      Pattern.compile("/(?:" + String.join("|", SECTIONS) + ")(?:/[A-Za-z0-9_-]{1,128}){0,3}");

  static boolean isScreen(String path) {
    return path != null && SCREEN.matcher(path).matches();
  }
}
