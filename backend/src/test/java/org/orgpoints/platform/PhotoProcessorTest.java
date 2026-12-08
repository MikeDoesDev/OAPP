package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.*;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Random;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

/** Photo normalization with realistic phone-sized images. No database needed. */
class PhotoProcessorTest {
  final PhotoProcessor processor = new PhotoProcessor();

  /** Smooth gradients plus mild noise: compresses roughly like a real camera photo. */
  static BufferedImage photo(int w, int h) {
    var img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
    var random = new Random(7);
    int[] row = new int[w];
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        int n = random.nextInt(9) - 4;
        int r = clamp(x * 255 / w + n), g = clamp(y * 255 / h + n), b = clamp(128 + (int) (60 * Math.sin(x / 90.0 + y / 70.0)) + n);
        row[x] = (r << 16) | (g << 8) | b;
      }
      img.setRGB(0, y, w, 1, row, 0, w);
    }
    return img;
  }

  static int clamp(int v) {
    return Math.max(0, Math.min(255, v));
  }

  /** A plain grey image with a solid red block in its top-left corner, to track rotation. */
  static BufferedImage marked(int w, int h) {
    var img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) img.setRGB(x, y, x < 60 && y < 60 ? 0xff0000 : 0x808080);
    return img;
  }

  static byte[] encode(BufferedImage img, String format) {
    try {
      var out = new ByteArrayOutputStream();
      assertTrue(ImageIO.write(img, format, out), "encoder available for " + format);
      return out.toByteArray();
    } catch (IOException e) {
      throw new RuntimeException(e);
    }
  }

  static BufferedImage decode(byte[] bytes) {
    try {
      return ImageIO.read(new ByteArrayInputStream(bytes));
    } catch (IOException e) {
      throw new RuntimeException(e);
    }
  }

  /** Inserts a real EXIF APP1 segment (big-endian TIFF, IFD0 with an Orientation tag) plus a trailing marker. */
  static byte[] withExif(byte[] jpeg, int orientation, String marker) {
    var tiff = new ByteArrayOutputStream();
    tiff.writeBytes(new byte[] {'M', 'M', 0, 42, 0, 0, 0, 8}); // header, IFD0 at offset 8
    tiff.writeBytes(new byte[] {0, 1});                          // one entry
    tiff.writeBytes(new byte[] {0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, (byte) orientation, 0, 0}); // Orientation, SHORT, 1
    tiff.writeBytes(new byte[] {0, 0, 0, 0});                    // no next IFD
    tiff.writeBytes(marker.getBytes(StandardCharsets.ISO_8859_1));
    byte[] body = tiff.toByteArray();
    var out = new ByteArrayOutputStream();
    out.write(jpeg, 0, 2); // SOI
    int length = 2 + 6 + body.length;
    out.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xE1, (byte) (length >> 8), (byte) length});
    out.writeBytes(new byte[] {'E', 'x', 'i', 'f', 0, 0});
    out.writeBytes(body);
    out.write(jpeg, 2, jpeg.length - 2);
    return out.toByteArray();
  }

  static boolean contains(byte[] haystack, String needle) {
    return new String(haystack, StandardCharsets.ISO_8859_1).contains(needle);
  }

  static boolean isJpeg(byte[] b) {
    return b.length > 2 && (b[0] & 0xff) == 0xFF && (b[1] & 0xff) == 0xD8;
  }

  static boolean isRed(int rgb) {
    int r = (rgb >> 16) & 0xff, g = (rgb >> 8) & 0xff, b = rgb & 0xff;
    return r > 190 && g < 90 && b < 90;
  }

  @Test
  void typicalTwelveMegapixelPhoneJpegIsAcceptedAndShrunk() {
    byte[] input = encode(photo(4032, 3024), "jpg");
    byte[] out = processor.normalize(input);
    assertTrue(isJpeg(out));
    var img = decode(out);
    assertEquals(1600, img.getWidth());
    assertEquals(1200, img.getHeight());
    assertTrue(out.length < 1_000_000, "stored photo should be well under 1 MB, was " + out.length);
  }

  @Test
  void twentyFourMegapixelPhotoIsAccepted() {
    var img = decode(processor.normalize(encode(photo(6048, 4032), "jpg")));
    assertEquals(1600, img.getWidth());
    assertEquals(1067, img.getHeight(), 1);
  }

  @Test
  void smallImagesAreNotUpscaled() {
    var img = decode(processor.normalize(encode(photo(400, 300), "png")));
    assertEquals(400, img.getWidth());
    assertEquals(300, img.getHeight());
  }

  @Test
  void exifRotationIsAppliedBeforeMetadataIsDropped() {
    byte[] base = encode(marked(400, 300), "jpg");

    byte[] rotated = processor.normalize(withExif(base, 6, "GPS-30.6187,-96.3365")); // rotate 90 clockwise
    assertFalse(contains(rotated, "GPS-30.6187"));
    assertFalse(contains(rotated, "Exif"));
    var six = decode(rotated);
    assertEquals(300, six.getWidth());
    assertEquals(400, six.getHeight());
    assertTrue(isRed(six.getRGB(six.getWidth() - 25, 25)), "top-left block moves to top-right");
    assertFalse(isRed(six.getRGB(25, 25)));

    var three = decode(processor.normalize(withExif(base, 3, "")));  // 180
    assertTrue(isRed(three.getRGB(three.getWidth() - 25, three.getHeight() - 25)));

    var eight = decode(processor.normalize(withExif(base, 8, "")));  // 90 counter-clockwise
    assertEquals(300, eight.getWidth());
    assertTrue(isRed(eight.getRGB(25, eight.getHeight() - 25)), "top-left block moves to bottom-left");

    var one = decode(processor.normalize(withExif(base, 1, "")));
    assertTrue(isRed(one.getRGB(25, 25)));
  }

  @Test
  void transparentPngBecomesJpegOnWhite() {
    var img = new BufferedImage(50, 50, BufferedImage.TYPE_INT_ARGB);
    var out = decode(processor.normalize(encode(img, "png")));
    int rgb = out.getRGB(25, 25);
    assertTrue(((rgb >> 16) & 0xff) > 240 && (rgb & 0xff) > 240, "transparent areas render white");
  }

  @Test
  void hugeDimensionsAreRejectedBeforeDecoding() {
    byte[] jpeg = encode(photo(64, 48), "jpg");
    // Rewrite the SOF0 frame header to claim 20000 x 20000 pixels without allocating them.
    for (int i = 2; i < jpeg.length - 8; i++) {
      if ((jpeg[i] & 0xff) == 0xFF && (jpeg[i + 1] & 0xff) == 0xC0) {
        jpeg[i + 5] = (byte) (20000 >> 8); jpeg[i + 6] = (byte) 20000;
        jpeg[i + 7] = (byte) (20000 >> 8); jpeg[i + 8] = (byte) 20000;
        break;
      }
    }
    var e = assertThrows(ApiException.class, () -> processor.normalize(jpeg));
    assertTrue(e.getMessage().contains("megapixels"));
  }

  @Test
  void rejectsNonImagesGifEmptyAndOversizedFiles() {
    assertThrows(ApiException.class, () -> processor.normalize("not an image".getBytes()));
    assertThrows(ApiException.class, () -> processor.normalize(encode(photo(20, 20), "gif")));
    assertThrows(ApiException.class, () -> processor.normalize(new byte[0]));
    assertThrows(ApiException.class, () -> processor.normalize(new byte[(int) PhotoProcessor.MAX_INPUT_BYTES + 1]));
  }

  @Test
  void contentTypeMatchesStoredBytes() {
    assertEquals("image/png", PhotoProcessor.contentType(encode(photo(10, 10), "png")).toString());
    assertEquals("image/jpeg", PhotoProcessor.contentType(processor.normalize(encode(photo(10, 10), "png"))).toString());
  }

  @Test
  void profilePhotosAreSquareAndSmall() {
    var wide = decode(processor.normalizeSquare(encode(photo(4032, 3024), "jpg"), 512));
    assertEquals(512, wide.getWidth());
    assertEquals(512, wide.getHeight());
    var small = decode(processor.normalizeSquare(encode(photo(300, 200), "png"), 512));
    assertEquals(200, small.getWidth(), "no upscaling: crop to the short side");
    assertEquals(200, small.getHeight());
  }
}
