package org.orgpoints.platform;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageWriteParam;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;

/**
 * Turns an uploaded phone photo into a small, metadata-free JPEG.
 *
 * <ol>
 *   <li>Accepts JPEG or PNG up to {@link #MAX_INPUT_BYTES} and {@link #MAX_PIXELS} (checked from the header,
 *       before any pixels are decoded).</li>
 *   <li>Decodes at reduced resolution when the source is much larger than needed, so a 48 MP photo stays cheap.</li>
 *   <li>Scales so the longest edge is at most {@link #MAX_EDGE} pixels (never upscales).</li>
 *   <li>Applies the EXIF orientation, so portrait phone photos are not stored sideways.</li>
 *   <li>Writes a fresh JPEG. Only pixels are carried over: EXIF, GPS location and camera details are dropped.</li>
 * </ol>
 */
@Component
public class PhotoProcessor {
  public static final long MAX_INPUT_BYTES = 20L * 1024 * 1024;
  static final long MAX_PIXELS = 60_000_000L;
  static final int MAX_EDGE = 1600;
  static final float JPEG_QUALITY = 0.85f;

  private static ApiException bad(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "PHOTO", message);
  }

  /** Content type of stored bytes. Photos saved before this change are PNG; newer ones are JPEG. */
  public static MediaType contentType(byte[] stored) {
    return stored.length > 0 && (stored[0] & 0xff) == 0x89 ? MediaType.IMAGE_PNG : MediaType.IMAGE_JPEG;
  }

  public byte[] normalize(byte[] input) {
    if (input == null || input.length == 0) throw bad("Choose a photo to upload.");
    if (input.length > MAX_INPUT_BYTES) throw bad("Use a photo up to 20 MB.");
    int orientation = exifOrientation(input);
    BufferedImage decoded = decode(input);
    BufferedImage scaled = scale(decoded);
    BufferedImage upright = orient(scaled, orientation);
    return writeJpeg(upright);
  }

  /** Profile photo: upright, center-cropped to a square, at most {@code size} px, metadata removed. */
  public byte[] normalizeSquare(byte[] input, int size) {
    if (input == null || input.length == 0) throw bad("Choose a photo to upload.");
    if (input.length > MAX_INPUT_BYTES) throw bad("Use a photo up to 20 MB.");
    int orientation = exifOrientation(input);
    BufferedImage upright = orient(scale(decode(input)), orientation);
    int side = Math.min(upright.getWidth(), upright.getHeight());
    BufferedImage square = upright.getSubimage((upright.getWidth() - side) / 2, (upright.getHeight() - side) / 2, side, side);
    int target = Math.min(size, side);
    return writeJpeg(target == side ? draw(square, side, side) : scaleTo(square, target, target));
  }

  private BufferedImage decode(byte[] input) {
    try (var stream = ImageIO.createImageInputStream(new ByteArrayInputStream(input))) {
      var readers = ImageIO.getImageReaders(stream);
      if (!readers.hasNext()) throw bad("Use a JPEG or PNG photo.");
      var reader = readers.next();
      try {
        reader.setInput(stream, true, true); // ignore metadata while reading
        String format = reader.getFormatName();
        if (!format.equalsIgnoreCase("JPEG") && !format.equalsIgnoreCase("PNG")) throw bad("Use a JPEG or PNG photo.");
        int width = reader.getWidth(0), height = reader.getHeight(0);
        if ((long) width * height > MAX_PIXELS) throw bad("Use a photo of at most 60 megapixels.");
        ImageReadParam param = reader.getDefaultReadParam();
        // Keep at least twice the target resolution so the final downscale stays sharp.
        int step = Math.max(1, Math.max(width, height) / (2 * MAX_EDGE));
        if (step > 1) param.setSourceSubsampling(step, step, 0, 0);
        return reader.read(0, param);
      } finally {
        reader.dispose();
      }
    } catch (IOException e) {
      throw bad("That photo could not be read. Use a JPEG or PNG photo.");
    }
  }

  /** Progressive halving with bilinear filtering, then a final resize; flattens transparency onto white. */
  static BufferedImage scale(BufferedImage source) {
    int w = source.getWidth(), h = source.getHeight();
    double factor = Math.min(1.0, (double) MAX_EDGE / Math.max(w, h));
    int targetW = Math.max(1, (int) Math.round(w * factor)), targetH = Math.max(1, (int) Math.round(h * factor));
    return scaleTo(source, targetW, targetH);
  }

  static BufferedImage scaleTo(BufferedImage source, int targetW, int targetH) {
    int w = source.getWidth(), h = source.getHeight();
    BufferedImage current = source;
    int cw = w, ch = h;
    while (cw / 2 >= targetW && ch / 2 >= targetH) {
      cw /= 2;
      ch /= 2;
      current = draw(current, cw, ch);
    }
    return draw(current, targetW, targetH);
  }

  private static BufferedImage draw(BufferedImage source, int w, int h) {
    var out = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
    Graphics2D g = out.createGraphics();
    try {
      g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
      g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
      g.setColor(Color.WHITE);
      g.fillRect(0, 0, w, h);
      g.drawImage(source, 0, 0, w, h, null);
    } finally {
      g.dispose();
    }
    return out;
  }

  /** Maps each stored pixel to its display position for EXIF orientations 2-8. */
  static BufferedImage orient(BufferedImage src, int orientation) {
    if (orientation < 2 || orientation > 8) return src;
    int w = src.getWidth(), h = src.getHeight();
    boolean swap = orientation >= 5;
    var out = new BufferedImage(swap ? h : w, swap ? w : h, BufferedImage.TYPE_INT_RGB);
    int[] row = new int[w];
    for (int y = 0; y < h; y++) {
      src.getRGB(0, y, w, 1, row, 0, w);
      for (int x = 0; x < w; x++) {
        int dx, dy;
        switch (orientation) {
          case 2 -> { dx = w - 1 - x; dy = y; }
          case 3 -> { dx = w - 1 - x; dy = h - 1 - y; }
          case 4 -> { dx = x; dy = h - 1 - y; }
          case 5 -> { dx = y; dy = x; }
          case 6 -> { dx = h - 1 - y; dy = x; }
          case 7 -> { dx = h - 1 - y; dy = w - 1 - x; }
          default -> { dx = y; dy = w - 1 - x; } // 8
        }
        out.setRGB(dx, dy, row[x]);
      }
    }
    return out;
  }

  private static byte[] writeJpeg(BufferedImage image) {
    var writers = ImageIO.getImageWritersByFormatName("jpeg");
    if (!writers.hasNext()) throw new IllegalStateException("No JPEG encoder available");
    var writer = writers.next();
    var out = new ByteArrayOutputStream();
    try (var stream = ImageIO.createImageOutputStream(out)) {
      writer.setOutput(stream);
      ImageWriteParam param = writer.getDefaultWriteParam();
      param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
      param.setCompressionQuality(JPEG_QUALITY);
      writer.write(null, new IIOImage(image, null, null), param); // no metadata carried over
    } catch (IOException e) {
      throw new IllegalStateException("Could not encode photo", e);
    } finally {
      writer.dispose();
    }
    return out.toByteArray();
  }

  /**
   * Reads the Orientation tag (0x0112) from a JPEG's EXIF APP1 segment. Returns 1 (upright) when absent,
   * unreadable or not a JPEG. Bounds-checked throughout: malformed metadata never fails the upload.
   */
  static int exifOrientation(byte[] b) {
    try {
      if (b.length < 4 || (b[0] & 0xff) != 0xFF || (b[1] & 0xff) != 0xD8) return 1;
      int i = 2;
      while (i + 4 <= b.length && (b[i] & 0xff) == 0xFF) {
        int marker = b[i + 1] & 0xff;
        if (marker == 0xDA || marker == 0xD9) return 1; // image data starts: no EXIF before it
        int length = ((b[i + 2] & 0xff) << 8) | (b[i + 3] & 0xff);
        int start = i + 4, end = i + 2 + length;
        if (length < 2 || end > b.length) return 1;
        if (marker == 0xE1 && length >= 16 && b[start] == 'E' && b[start + 1] == 'x' && b[start + 2] == 'i'
            && b[start + 3] == 'f' && b[start + 4] == 0 && b[start + 5] == 0) {
          return tiffOrientation(b, start + 6, end);
        }
        i = end;
      }
    } catch (RuntimeException ignored) {
      // Fall through to upright.
    }
    return 1;
  }

  private static int tiffOrientation(byte[] b, int tiff, int end) {
    boolean little = b[tiff] == 'I' && b[tiff + 1] == 'I';
    if (!little && !(b[tiff] == 'M' && b[tiff + 1] == 'M')) return 1;
    int ifd = tiff + (int) u32(b, tiff + 4, little);
    if (ifd < tiff || ifd + 2 > end) return 1;
    int count = u16(b, ifd, little);
    for (int k = 0; k < count; k++) {
      int entry = ifd + 2 + k * 12;
      if (entry + 12 > end) return 1;
      if (u16(b, entry, little) == 0x0112) {
        int value = u16(b, entry + 8, little);
        return value >= 1 && value <= 8 ? value : 1;
      }
    }
    return 1;
  }

  private static int u16(byte[] b, int i, boolean little) {
    return little ? (b[i] & 0xff) | ((b[i + 1] & 0xff) << 8) : ((b[i] & 0xff) << 8) | (b[i + 1] & 0xff);
  }

  private static long u32(byte[] b, int i, boolean little) {
    return little
        ? (b[i] & 0xffL) | ((b[i + 1] & 0xffL) << 8) | ((b[i + 2] & 0xffL) << 16) | ((b[i + 3] & 0xffL) << 24)
        : ((b[i] & 0xffL) << 24) | ((b[i + 1] & 0xffL) << 16) | ((b[i + 2] & 0xffL) << 8) | (b[i + 3] & 0xffL);
  }
}
