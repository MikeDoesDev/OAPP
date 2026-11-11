package org.orgpoints;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Validates an uploaded image and re-encodes it as PNG. Decoding and re-encoding the pixels drops every
 * piece of source metadata (EXIF, GPS location, camera details) and rejects files that only claim to be images.
 */
@Component
public class PhotoProcessor {
  static final long MAX_INPUT_BYTES = 5L * 1024 * 1024;
  static final long MAX_PIXELS = 12_000_000L;
  static final int MAX_OUTPUT_BYTES = 10 * 1024 * 1024;

  private static ApiException bad(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "PHOTO", message);
  }

  public byte[] toPng(byte[] input) {
    if (input == null || input.length == 0 || input.length > MAX_INPUT_BYTES) {
      throw bad("Use an image up to 5 MB.");
    }
    try (var stream = ImageIO.createImageInputStream(new ByteArrayInputStream(input))) {
      var readers = ImageIO.getImageReaders(stream);
      if (!readers.hasNext()) throw bad("Use a JPEG or PNG image.");
      var reader = readers.next();
      try {
        reader.setInput(stream);
        String format = reader.getFormatName();
        if (!format.equalsIgnoreCase("JPEG") && !format.equalsIgnoreCase("PNG")) {
          throw bad("Use a JPEG or PNG image.");
        }
        if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS) {
          throw bad("Use an image of at most 12 megapixels.");
        }
        var image = reader.read(0);
        var out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        if (out.size() > MAX_OUTPUT_BYTES) throw bad("Image is too large after processing.");
        return out.toByteArray();
      } finally {
        reader.dispose();
      }
    } catch (IOException e) {
      throw bad("That image could not be read. Use a JPEG or PNG image.");
    }
  }
}
