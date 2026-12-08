package org.orgpoints.notifications;

import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.util.Base64;

/**
 * Prints a new VAPID key pair for Render's environment (delivery plan step M2). Run from backend/ after a build:
 *
 * <pre>
 * mvn -q compile &amp;&amp; java -cp target/classes org.orgpoints.notifications.VapidKeys
 * </pre>
 *
 * The private key is a secret: paste it into Render only, never into code, docs or chat. Changing the pair later
 * means every device has to turn notifications on again.
 */
public final class VapidKeys {
  private VapidKeys() {}

  public static void main(String[] args) throws Exception {
    var pair = WebPushSender.newKeyPair();
    var encoder = Base64.getUrlEncoder().withoutPadding();
    System.out.println("VAPID_PUBLIC_KEY=" + encoder.encodeToString(WebPushSender.encodePoint((ECPublicKey) pair.getPublic())));
    System.out.println("VAPID_PRIVATE_KEY=" + encoder.encodeToString(WebPushSender.unsigned32(((ECPrivateKey) pair.getPrivate()).getS())));
    System.out.println("VAPID_SUBJECT=mailto:<the officers' shared address>");
  }
}
