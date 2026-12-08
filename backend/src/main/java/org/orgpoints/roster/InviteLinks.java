package org.orgpoints.roster;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Invitation links an officer can copy again later (docs/product-plan.md, B1).
 *
 * <p>A link is {@code <invitation id>.<version>.<signature>}, where the signature is an HMAC-SHA256 of the id and
 * version. The server can rebuild the link whenever a roster officer asks, and the database never stores anything
 * that works as a link on its own. Replacing a link bumps the version, so every older URL stops working.
 *
 * <p>The key comes from {@code INVITE_LINK_KEY} when it is set. {@code INVITE_LINK_KEY_PREVIOUS} is still accepted
 * during a key change. With no key set, one is generated once and kept in the database, so a deploy needs no extra
 * setup; setting the environment variable later replaces it (and every link then needs replacing).
 */
@Service
public class InviteLinks {
  private static final Logger log = LoggerFactory.getLogger(InviteLinks.class);
  private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();

  private final JdbcTemplate db;
  private final String configured;
  private final String previous;
  private volatile byte[] key;

  public InviteLinks(JdbcTemplate db, @Value("${app.invite-link-key:}") String configured,
      @Value("${app.invite-link-key-previous:}") String previous) {
    this.db = db;
    this.configured = configured == null ? "" : configured.trim();
    this.previous = previous == null ? "" : previous.trim();
  }

  public record Parsed(UUID id, int version) {}

  /** The token for an invitation at a version, e.g. {@code 3f2c….2.Q8x…}. */
  public String token(UUID id, int version) {
    return id + "." + version + "." + B64.encodeToString(sign(key(), id, version));
  }

  /** The invitation a token names, if its signature checks out. Empty for anything else, including legacy tokens. */
  public Optional<Parsed> parse(String token) {
    if (token == null) return Optional.empty();
    String[] parts = token.split("\\.");
    if (parts.length != 3) return Optional.empty();
    try {
      UUID id = UUID.fromString(parts[0]);
      int version = Integer.parseInt(parts[1]);
      byte[] given = Base64.getUrlDecoder().decode(parts[2]);
      if (version < 1) return Optional.empty();
      if (MessageDigest.isEqual(given, sign(key(), id, version))) return Optional.of(new Parsed(id, version));
      if (!previous.isEmpty() && MessageDigest.isEqual(given, sign(derive(previous), id, version))) return Optional.of(new Parsed(id, version));
      return Optional.empty();
    } catch (IllegalArgumentException e) {
      return Optional.empty();
    }
  }

  private byte[] key() {
    byte[] k = key;
    if (k != null) return k;
    synchronized (this) {
      if (key == null) key = configured.isEmpty() ? stored() : derive(configured);
      return key;
    }
  }

  private byte[] stored() {
    byte[] fresh = new byte[32];
    new SecureRandom().nextBytes(fresh);
    if (db.update("INSERT INTO app_secrets(name, value) VALUES ('invite_link_key', ?) ON CONFLICT (name) DO NOTHING", (Object) fresh) == 1) {
      log.info("Generated the invitation link key and stored it in the database. Set INVITE_LINK_KEY to manage it yourself.");
    }
    return db.queryForObject("SELECT value FROM app_secrets WHERE name = 'invite_link_key'", byte[].class);
  }

  private static byte[] derive(String secret) {
    try {
      return MessageDigest.getInstance("SHA-256").digest(secret.getBytes(StandardCharsets.UTF_8));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private static byte[] sign(byte[] key, UUID id, int version) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(key, "HmacSHA256"));
      return mac.doFinal((id + ":" + version).getBytes(StandardCharsets.UTF_8));
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
