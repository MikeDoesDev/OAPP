package org.orgpoints.platform;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Hosting platforms (Heroku, Supabase) hand the app its database as
 * {@code DATABASE_URL=postgres://user:password@host:5432/db}. Spring needs a JDBC address with the user and password
 * apart, so this turns the first form into Spring settings: SSL required, and a small connection pool (5 leaves room
 * for backups, a console session and a deploy's old and new app overlapping).
 *
 * <p>The address is split by hand rather than with {@link java.net.URI}, because people paste passwords exactly as
 * Supabase or Heroku show them: characters such as {@code # ? / % + [ ]} must work without URL-encoding. The user ends
 * at the first {@code :}, the password runs to the last {@code @}, and valid {@code %XX} sequences are decoded (a
 * {@code +} stays a plus). A local {@code jdbc:postgresql://...} address is left alone.
 */
public final class HostedDatabase {
  static final String POOL_SIZE = "5";
  static final String EXAMPLE = "postgres://user:password@host:5432/database";

  private HostedDatabase() {}

  /** Spring settings for a {@code postgres://} address, or none for any other value (including a JDBC address). */
  static Map<String, String> settings(String databaseUrl, String poolSizeOverride) {
    if (databaseUrl == null) return Map.of();
    String url = databaseUrl.trim();
    String scheme = url.startsWith("postgres://") ? "postgres://" : url.startsWith("postgresql://") ? "postgresql://" : null;
    if (scheme == null) return Map.of();

    String rest = url.substring(scheme.length());
    int at = rest.lastIndexOf('@');
    String userInfo = at >= 0 ? rest.substring(0, at) : null;
    String location = at >= 0 ? rest.substring(at + 1) : rest;

    int slash = location.indexOf('/');
    if (slash <= 0 || slash == location.length() - 1) throw new IllegalStateException("DATABASE_URL must look like " + EXAMPLE);
    String hostPort = location.substring(0, slash);
    String pathAndQuery = location.substring(slash + 1);
    int question = pathAndQuery.indexOf('?');
    String database = question >= 0 ? pathAndQuery.substring(0, question) : pathAndQuery;
    String query = question >= 0 ? pathAndQuery.substring(question + 1) : "";
    if (database.isEmpty() || hostPort.isEmpty()) throw new IllegalStateException("DATABASE_URL must look like " + EXAMPLE);

    String host = hostPort;
    String port = "5432";
    int colon = hostPort.lastIndexOf(':');
    if (colon > 0 && !hostPort.endsWith("]")) {
      host = hostPort.substring(0, colon);
      port = hostPort.substring(colon + 1);
      if (!port.matches("\\d{1,5}")) throw new IllegalStateException("DATABASE_URL has an unreadable port; it must look like " + EXAMPLE);
    }

    String user = null;
    String password = null;
    if (userInfo != null) {
      int split = userInfo.indexOf(':');
      user = decode(split >= 0 ? userInfo.substring(0, split) : userInfo);
      if (split >= 0) password = decode(userInfo.substring(split + 1));
    }

    String params = query;
    if (!query.contains("sslmode=")) params = params.isEmpty() ? "sslmode=require" : params + "&sslmode=require";

    var out = new LinkedHashMap<String, String>();
    out.put("spring.datasource.url", "jdbc:postgresql://" + host + ":" + port + "/" + database + "?" + params);
    if (user != null && !user.isEmpty()) out.put("spring.datasource.username", user);
    if (password != null) out.put("spring.datasource.password", password);
    if (poolSizeOverride == null || poolSizeOverride.isBlank()) out.put("spring.datasource.hikari.maximum-pool-size", POOL_SIZE);
    return out;
  }

  /** Applies {@link #settings} as system properties, which outrank application.yml. Never prints the password. */
  public static void applyFromEnvironment() {
    var settings = settings(System.getenv("DATABASE_URL"), System.getenv("DATABASE_POOL_SIZE"));
    settings.forEach(System::setProperty);
    if (!settings.isEmpty()) {
      String jdbc = settings.get("spring.datasource.url");
      System.out.println("Database: using DATABASE_URL for " + jdbc.substring("jdbc:postgresql://".length(), jdbc.indexOf('/', "jdbc:postgresql://".length())));
    }
  }

  /** Decodes valid %XX sequences as UTF-8 and leaves everything else, including '+' and a lone '%', as typed. */
  static String decode(String value) {
    var bytes = new ByteArrayOutputStream();
    byte[] raw = value.getBytes(StandardCharsets.UTF_8);
    for (int i = 0; i < raw.length; i++) {
      if (raw[i] == '%' && i + 2 < raw.length && isHex(raw[i + 1]) && isHex(raw[i + 2])) {
        bytes.write(Integer.parseInt(new String(raw, i + 1, 2, StandardCharsets.US_ASCII), 16));
        i += 2;
      } else {
        bytes.write(raw[i]);
      }
    }
    return bytes.toString(StandardCharsets.UTF_8);
  }

  private static boolean isHex(byte b) {
    return (b >= '0' && b <= '9') || (b >= 'a' && b <= 'f') || (b >= 'A' && b <= 'F');
  }
}
