package org.orgpoints;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Hosting platforms such as Heroku hand the app its database as {@code DATABASE_URL=postgres://user:pass@host:5432/db}.
 * Spring needs a JDBC address with the user and password apart, so this turns the first form into Spring settings:
 * SSL required, and a small connection pool (Heroku Postgres Essential-0 allows 20 connections; 5 leaves room for
 * backups, {@code heroku pg:psql} and a deploy's old and new app overlapping).
 *
 * <p>A local {@code jdbc:postgresql://...} address is left alone, so nothing changes for local runs.
 */
final class HostedDatabase {
  static final String POOL_SIZE = "5";

  private HostedDatabase() {}

  /** Spring settings for a {@code postgres://} address, or none for any other value (including a JDBC address). */
  static Map<String, String> settings(String databaseUrl, String poolSizeOverride) {
    if (databaseUrl == null) return Map.of();
    String url = databaseUrl.trim();
    if (!url.startsWith("postgres://") && !url.startsWith("postgresql://")) return Map.of();
    URI uri = URI.create(url);
    if (uri.getHost() == null || uri.getRawPath() == null || uri.getRawPath().length() < 2) {
      throw new IllegalStateException("DATABASE_URL must look like postgres://user:password@host:5432/database");
    }
    String user = null;
    String password = null;
    if (uri.getRawUserInfo() != null) {
      String[] parts = uri.getRawUserInfo().split(":", 2);
      user = decode(parts[0]);
      if (parts.length > 1) password = decode(parts[1]);
    }
    int port = uri.getPort() == -1 ? 5432 : uri.getPort();
    String query = uri.getRawQuery();
    boolean sslGiven = query != null && query.contains("sslmode=");
    String params = query == null ? "" : query;
    if (!sslGiven) params = params.isEmpty() ? "sslmode=require" : params + "&sslmode=require";

    var out = new LinkedHashMap<String, String>();
    out.put("spring.datasource.url", "jdbc:postgresql://" + uri.getHost() + ":" + port + uri.getRawPath() + "?" + params);
    if (user != null) out.put("spring.datasource.username", user);
    if (password != null) out.put("spring.datasource.password", password);
    if (poolSizeOverride == null || poolSizeOverride.isBlank()) out.put("spring.datasource.hikari.maximum-pool-size", POOL_SIZE);
    return out;
  }

  /** Applies {@link #settings} as system properties, which outrank application.yml. Never prints the password. */
  static void applyFromEnvironment() {
    settings(System.getenv("DATABASE_URL"), System.getenv("DATABASE_POOL_SIZE")).forEach(System::setProperty);
  }

  private static String decode(String value) {
    return URLDecoder.decode(value, StandardCharsets.UTF_8);
  }
}
