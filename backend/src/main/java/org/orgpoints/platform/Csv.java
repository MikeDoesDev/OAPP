package org.orgpoints.platform;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.springframework.http.ContentDisposition;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

/**
 * A spreadsheet file officers download (event attendance, semester points, reimbursements). Opens cleanly in Excel
 * and Google Sheets: RFC 4180 quoting, CRLF line ends, UTF-8 with a byte-order mark so Excel reads accents.
 *
 * <p>Text that a spreadsheet would run as a formula (starting with =, +, -, @, tab or carriage return) gets a leading
 * apostrophe, so a member's name or purpose can never become a formula on an officer's computer. Numbers are
 * written as they are.
 */
public final class Csv {
  private static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
  private static final MediaType TEXT_CSV = new MediaType("text", "csv", StandardCharsets.UTF_8);

  private final String fileName;
  private final StringBuilder text = new StringBuilder("\uFEFF");
  private int rows;

  /** Starts a file with its header row. Name it with {@link #fileName(String...)}. */
  public Csv(String fileName, String... headers) {
    this.fileName = fileName;
    add(headers);
  }

  /** Adds one row. A cell is text, a number, or null for empty. */
  public Csv row(Object... cells) {
    add(cells);
    rows++;
    return this;
  }

  /** Rows added after the header. */
  public int rows() {
    return rows;
  }

  private void add(Object[] cells) {
    for (int i = 0; i < cells.length; i++) {
      if (i > 0) text.append(',');
      text.append(cell(cells[i]));
    }
    text.append("\r\n");
  }

  static String cell(Object value) {
    if (value == null) return "";
    if (value instanceof Number) return value.toString();
    String s = value.toString();
    if (!s.isEmpty() && "=+-@\t\r".indexOf(s.charAt(0)) >= 0) s = "'" + s;
    if (s.contains("\"") || s.contains(",") || s.contains("\n") || s.contains("\r")) s = '"' + s.replace("\"", "\"\"") + '"';
    return s;
  }

  public byte[] bytes() {
    return text.toString().getBytes(StandardCharsets.UTF_8);
  }

  /** The download: an attachment that is never cached, since it holds member data. */
  public ResponseEntity<byte[]> download() {
    return ResponseEntity.ok()
        .contentType(TEXT_CSV)
        .header("Content-Disposition", ContentDisposition.attachment().filename(fileName).build().toString())
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .body(bytes());
  }

  /** "one-army-attendance-chapter-meeting-2026-11-10.csv": lower case and hyphens, safe on every computer. */
  public static String fileName(String... parts) {
    var name = new StringBuilder("one-army");
    for (String part : parts) {
      String slug = part.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
      if (slug.length() > 40) slug = slug.substring(0, 40).replaceAll("-$", "");
      if (!slug.isEmpty()) name.append('-').append(slug);
    }
    return name + ".csv";
  }

  /** A database time as Central date and time, "2026-11-10 18:05", or null. */
  public static String centralTime(Object timestamp) {
    return timestamp == null ? null : TIME.format(((Timestamp) timestamp).toInstant().atZone(CENTRAL));
  }

  /** A database time as its Central date, "2026-11-10", or null. */
  public static String centralDate(Object timestamp) {
    return timestamp == null ? null : ((Timestamp) timestamp).toInstant().atZone(CENTRAL).toLocalDate().toString();
  }
}
