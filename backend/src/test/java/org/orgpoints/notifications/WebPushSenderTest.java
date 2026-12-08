package org.orgpoints.notifications;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.Signature;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class WebPushSenderTest {
  static byte[] b64(String value) { return Base64.getUrlDecoder().decode(value); }
  static String b64(byte[] value) { return Base64.getUrlEncoder().withoutPadding().encodeToString(value); }

  /** RFC 8291 Appendix A: the published inputs must give the published message, byte for byte. */
  @Test void encryptsTheRfc8291AppendixAExample() throws Exception {
    var asPrivate = WebPushSender.decodePrivate(b64("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"));
    var asPublic = WebPushSender.decodePoint(b64("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"));
    byte[] message = WebPushSender.encrypt(
        "When I grow up, I want to be a watermelon".getBytes(StandardCharsets.US_ASCII),
        b64("BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"),
        b64("BTBZMqHH6r4Tts7J_aSIgg"),
        new KeyPair(asPublic, asPrivate),
        b64("DGv6ra1nlYgDCS1FRnbzlw"));
    assertEquals("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_"
        + "yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN", b64(message));
  }

  @Test void vapidJwtVerifiesWithThePublicKeyAndNamesTheOrigin() throws Exception {
    var keys = WebPushSender.newKeyPair();
    String publicKey = b64(WebPushSender.encodePoint((java.security.interfaces.ECPublicKey) keys.getPublic()));
    var clock = Clock.fixed(Instant.parse("2026-12-08T12:00:00Z"), ZoneOffset.UTC);
    var sender = new WebPushSender(new WebPushSender.Vapid(publicKey, (java.security.interfaces.ECPrivateKey) keys.getPrivate(), "mailto:officers@example.com"), null, clock);
    String[] jwt = sender.vapidJwt("https://fcm.googleapis.com/fcm/send/abc").split("\\.");
    assertEquals(3, jwt.length);
    var json = new ObjectMapper();
    assertEquals("ES256", json.readTree(b64(jwt[0])).get("alg").asString());
    var claims = json.readTree(b64(jwt[1]));
    assertEquals("https://fcm.googleapis.com", claims.get("aud").asString());
    assertEquals("mailto:officers@example.com", claims.get("sub").asString());
    assertEquals(Instant.parse("2026-12-09T00:00:00Z").getEpochSecond(), claims.get("exp").asLong());
    byte[] signature = b64(jwt[2]);
    assertEquals(64, signature.length, "raw r || s, as JWS requires");
    var verifier = Signature.getInstance("SHA256withECDSAinP1363Format");
    verifier.initVerify(WebPushSender.decodePoint(b64(publicKey)));
    verifier.update((jwt[0] + "." + jwt[1]).getBytes(StandardCharsets.US_ASCII));
    assertTrue(verifier.verify(signature));
    verifier.initVerify(WebPushSender.newKeyPair().getPublic());
    verifier.update((jwt[0] + "." + jwt[1]).getBytes(StandardCharsets.US_ASCII));
    assertFalse(verifier.verify(signature), "another key must not verify it");
  }

  @Test void onlyKnownPushServicesAreAllowed() {
    for (String ok : List.of("https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc",
        "https://web.push.apple.com/QGx", "https://wns2-by3p.notify.windows.com/w/?token=abc", "https://api.push.apple.com/x",
        "https://FCM.googleapis.com:443/fcm/send/abc"))
      assertTrue(WebPushSender.allowedEndpoint(ok), ok);
    for (String bad : List.of("http://fcm.googleapis.com/fcm/send/abc", "https://fcm.googleapis.com.evil.example/x",
        "https://evil.example/fcm.googleapis.com", "https://user@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x",
        "https://localhost/x", "https://169.254.169.254/latest", "https://push.services.mozilla.com.example/x",
        "https://notify.windows.com/x", "ftp://web.push.apple.com/x", "not a url", ""))
      assertFalse(WebPushSender.allowedEndpoint(bad), bad);
  }
}
