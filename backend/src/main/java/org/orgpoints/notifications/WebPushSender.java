package org.orgpoints.notifications;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.*;
import java.time.Clock;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Sends one Web Push message using only the JDK (docs/delivery-plan.md T9).
 *
 * <p>Two standards, each in the order its RFC describes:
 * <ul>
 *   <li><b>RFC 8291</b>, message encryption: a fresh key pair and salt per message, ECDH with the browser's key, two
 *       HKDF steps (the first mixes in the browser's auth secret), then one AES-128-GCM record.</li>
 *   <li><b>RFC 8292</b>, VAPID: a short ES256 JWT that tells the push service which server is sending.</li>
 * </ul>
 * The caller decides what to do with the HTTP status (see {@link PushSubscriptions}).
 */
public class WebPushSender {
  /** Push services the server may POST to. Anything else could be an address a member chose (SSRF). */
  private static final List<String> HOSTS = List.of("fcm.googleapis.com", "web.push.apple.com");
  private static final List<String> HOST_SUFFIXES = List.of(".push.services.mozilla.com", ".notify.windows.com", ".push.apple.com");
  private static final int RECORD_SIZE = 4096;
  private static final Duration TIMEOUT = Duration.ofSeconds(10);
  private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
  private static final Base64.Decoder UNB64 = Base64.getUrlDecoder();

  /** The browser's side of a subscription: where to send, and its public key and auth secret (base64url). */
  public record Target(String endpoint, String p256dh, String auth) {}

  /** The server's VAPID identity. The public key is the 65-byte point browsers are given when they subscribe. */
  public record Vapid(String publicKey, ECPrivateKey privateKey, String subject) {}

  private final Vapid vapid;
  private final HttpClient http;
  private final Clock clock;
  private final SecureRandom random = new SecureRandom();

  public WebPushSender(Vapid vapid, HttpClient http, Clock clock) {
    this.vapid = vapid; this.http = http; this.clock = clock;
  }

  /** The base64url public key browsers subscribe with. */
  public String publicKey() {
    return vapid.publicKey();
  }

  public static boolean allowedEndpoint(String endpoint) {
    try {
      URI uri = new URI(endpoint);
      if (!"https".equals(uri.getScheme()) || uri.getRawUserInfo() != null || (uri.getPort() != -1 && uri.getPort() != 443)) return false;
      String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
      return HOSTS.contains(host) || HOST_SUFFIXES.stream().anyMatch(host::endsWith);
    } catch (Exception e) {
      return false;
    }
  }

  /** Encrypts and POSTs one message; returns the push service's HTTP status. */
  public int send(Target target, byte[] payload, String topic, Duration ttl) throws Exception {
    if (!allowedEndpoint(target.endpoint())) throw new IllegalArgumentException("Not a known push service");
    byte[] body = encrypt(payload, UNB64.decode(target.p256dh()), UNB64.decode(target.auth()), newKeyPair(), randomBytes(16));
    var request = HttpRequest.newBuilder(URI.create(target.endpoint())).timeout(TIMEOUT)
        .header("Authorization", "vapid t=" + vapidJwt(target.endpoint()) + ", k=" + vapid.publicKey())
        .header("Content-Encoding", "aes128gcm")
        .header("Content-Type", "application/octet-stream")
        .header("TTL", Long.toString(ttl.toSeconds()))
        .header("Urgency", "normal")
        .header("Topic", topic)
        .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
    return http.send(request, HttpResponse.BodyHandlers.discarding()).statusCode();
  }

  // ---- RFC 8291: message encryption ----

  /** RFC 8291 section 3, with the server's key pair and salt passed in so the Appendix A vector can be checked. */
  static byte[] encrypt(byte[] plaintext, byte[] uaPublic, byte[] authSecret, KeyPair asKeys, byte[] salt) throws GeneralSecurityException {
    byte[] asPublic = encodePoint((ECPublicKey) asKeys.getPublic());
    // 3.1 Shared secret: ECDH between the server's one-time key and the browser's key.
    byte[] ecdhSecret = ecdh(asKeys.getPrivate(), decodePoint(uaPublic));
    // 3.3 Combine it with the browser's auth secret: IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info" || 0 || ua_public || as_public).
    byte[] keyInfo = concat("WebPush: info\0".getBytes(StandardCharsets.US_ASCII), uaPublic, asPublic);
    byte[] ikm = hkdf(authSecret, ecdhSecret, keyInfo, 32);
    // 3.4 / RFC 8188 2.2: content key and nonce from the salt.
    byte[] cek = hkdf(salt, ikm, "Content-Encoding: aes128gcm\0".getBytes(StandardCharsets.US_ASCII), 16);
    byte[] nonce = hkdf(salt, ikm, "Content-Encoding: nonce\0".getBytes(StandardCharsets.US_ASCII), 12);
    // One record: the plaintext, then the 0x02 "last record" delimiter, sealed with AES-128-GCM.
    var cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(cek, "AES"), new GCMParameterSpec(128, nonce));
    byte[] ciphertext = cipher.doFinal(concat(plaintext, new byte[] {2}));
    // RFC 8188 2.1 header: salt (16) || record size (4) || key id length (1) || key id (the server's public key).
    byte[] header = ByteBuffer.allocate(16 + 4 + 1 + asPublic.length)
        .put(salt).putInt(RECORD_SIZE).put((byte) asPublic.length).put(asPublic).array();
    return concat(header, ciphertext);
  }

  /** HKDF-SHA-256 (RFC 5869): extract, then one expand block, cut to length (32 bytes at most is all we need). */
  static byte[] hkdf(byte[] salt, byte[] ikm, byte[] info, int length) throws GeneralSecurityException {
    byte[] prk = hmac(salt, ikm);
    return Arrays.copyOf(hmac(prk, concat(info, new byte[] {1})), length);
  }

  private static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
    var mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(data);
  }

  private static byte[] ecdh(PrivateKey own, PublicKey peer) throws GeneralSecurityException {
    var agreement = KeyAgreement.getInstance("ECDH");
    agreement.init(own);
    agreement.doPhase(peer, true);
    return agreement.generateSecret();
  }

  // ---- RFC 8292: VAPID ----

  /** An ES256 JWT for the endpoint's origin, valid for 12 hours (the RFC allows up to 24). */
  String vapidJwt(String endpoint) throws GeneralSecurityException {
    URI uri = URI.create(endpoint);
    String audience = uri.getScheme() + "://" + uri.getHost();
    long expires = clock.instant().plus(Duration.ofHours(12)).getEpochSecond();
    String header = b64("{\"typ\":\"JWT\",\"alg\":\"ES256\"}");
    String claims = b64("{\"aud\":\"" + audience + "\",\"exp\":" + expires + ",\"sub\":\"" + vapid.subject() + "\"}");
    // JWS wants the raw 64-byte r || s, not DER; the JDK's P1363 format gives exactly that.
    var signer = Signature.getInstance("SHA256withECDSAinP1363Format");
    signer.initSign(vapid.privateKey());
    signer.update((header + "." + claims).getBytes(StandardCharsets.US_ASCII));
    return header + "." + claims + "." + B64.encodeToString(signer.sign());
  }

  // ---- P-256 keys in the raw forms Web Push uses ----

  static final ECParameterSpec P256 = p256();

  private static ECParameterSpec p256() {
    try {
      var parameters = AlgorithmParameters.getInstance("EC");
      parameters.init(new ECGenParameterSpec("secp256r1"));
      return parameters.getParameterSpec(ECParameterSpec.class);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  static KeyPair newKeyPair() throws GeneralSecurityException {
    var generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(P256);
    return generator.generateKeyPair();
  }

  /** The uncompressed point: 0x04 || x (32) || y (32). */
  static byte[] encodePoint(ECPublicKey key) {
    return concat(new byte[] {4}, unsigned32(key.getW().getAffineX()), unsigned32(key.getW().getAffineY()));
  }

  static ECPublicKey decodePoint(byte[] point) throws GeneralSecurityException {
    if (point.length != 65 || point[0] != 4) throw new InvalidKeyException("Expected an uncompressed P-256 point");
    var w = new ECPoint(new BigInteger(1, Arrays.copyOfRange(point, 1, 33)), new BigInteger(1, Arrays.copyOfRange(point, 33, 65)));
    return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(w, P256));
  }

  /** A private key from its raw 32-byte scalar, as VAPID keys are usually written. */
  static ECPrivateKey decodePrivate(byte[] scalar) throws GeneralSecurityException {
    if (scalar.length != 32) throw new InvalidKeyException("Expected a 32-byte P-256 private key");
    return (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(new BigInteger(1, scalar), P256));
  }

  static byte[] unsigned32(BigInteger value) {
    byte[] bytes = value.toByteArray();
    byte[] out = new byte[32];
    int copy = Math.min(bytes.length, 32);
    System.arraycopy(bytes, bytes.length - copy, out, 32 - copy, copy);
    return out;
  }

  private byte[] randomBytes(int n) {
    byte[] out = new byte[n];
    random.nextBytes(out);
    return out;
  }

  private static String b64(String json) {
    return B64.encodeToString(json.getBytes(StandardCharsets.UTF_8));
  }

  static byte[] concat(byte[]... parts) {
    var out = new ByteArrayOutputStream();
    for (byte[] part : parts) out.writeBytes(part);
    return out.toByteArray();
  }
}
