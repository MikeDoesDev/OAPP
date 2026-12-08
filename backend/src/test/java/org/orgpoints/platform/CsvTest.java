package org.orgpoints.platform;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/** The shared CSV writer: files that open cleanly in Excel and Google Sheets and can't carry formulas. */
class CsvTest {
  private static String text(Csv csv) {
    return new String(csv.bytes(), StandardCharsets.UTF_8);
  }

  @Test void startsWithAByteOrderMarkAndEndsEveryLineWithCrlf() {
    var csv = new Csv("x.csv", "Member", "Points").row("José Núñez", 3);
    byte[] bytes = csv.bytes();
    assertArrayEquals(new byte[] {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF}, java.util.Arrays.copyOf(bytes, 3), "UTF-8 BOM so Excel reads accents");
    assertEquals("\uFEFFMember,Points\r\nJosé Núñez,3\r\n", text(csv));
    assertEquals(1, csv.rows(), "the header row isn't counted");
  }

  @Test void quotesOnlyWhatNeedsQuotingAndDoublesQuotes() {
    assertEquals("plain", Csv.cell("plain"));
    assertEquals("\"Snacks, water\"", Csv.cell("Snacks, water"));
    assertEquals("\"The \"\"big\"\" meeting\"", Csv.cell("The \"big\" meeting"));
    assertEquals("\"two\nlines\"", Csv.cell("two\nlines"));
    assertEquals("\"two\r\nlines\"", Csv.cell("two\r\nlines"));
    assertEquals("", Csv.cell(null));
    assertEquals("", Csv.cell(""));
  }

  @Test void textThatWouldRunAsAFormulaGetsAnApostrophe() {
    assertEquals("'=SUM(A1:A9)", Csv.cell("=SUM(A1:A9)"));
    assertEquals("'+1", Csv.cell("+1"));
    assertEquals("'-2+3", Csv.cell("-2+3"));
    assertEquals("'@SUM(A1)", Csv.cell("@SUM(A1)"));
    assertEquals("'\tcmd", Csv.cell("\tcmd"));
    assertEquals("\"'\rcmd\"", Csv.cell("\rcmd"), "guarded, then quoted for the line break");
    assertEquals("\"'=1,2\"", Csv.cell("=1,2"));
    assertEquals("a=b", Csv.cell("a=b"), "only the first character matters");
  }

  @Test void numbersAreWrittenAsTheyAre() {
    assertEquals("-2", Csv.cell(-2), "a number is never a formula");
    assertEquals("23.50", Csv.cell(new BigDecimal("23.50")));
  }

  @Test void fileNamesAreLowerCaseHyphenatedAndShort() {
    assertEquals("one-army-attendance-chapter-meeting-2026-11-10.csv", Csv.fileName("attendance", "Chapter Meeting!", "2026-11-10"));
    assertEquals("one-army-member-points-fall-2026-2026-12-08.csv", Csv.fileName("member-points", "Fall 2026", "2026-12-08"));
    assertEquals("one-army-attendance-2026-11-10.csv", Csv.fileName("attendance", "¿¡", "2026-11-10"), "nothing left of the title");
    String longTitle = Csv.fileName("x", "a".repeat(39) + " bbbb");
    assertEquals("one-army-x-" + "a".repeat(39) + ".csv", longTitle, "cut at 40 characters without a trailing hyphen");
  }

  @Test void timesAndDatesAreCentral() {
    var evening = Timestamp.from(Instant.parse("2026-11-11T01:30:00Z"));
    assertEquals("2026-11-10 19:30", Csv.centralTime(evening));
    assertEquals("2026-11-10", Csv.centralDate(evening));
    assertNull(Csv.centralTime(null));
    assertNull(Csv.centralDate(null));
  }

  @Test void theDownloadIsAnUncachedUtf8Attachment() {
    var response = new Csv("one-army-test.csv", "Member").download();
    assertEquals("text/csv;charset=UTF-8", response.getHeaders().getContentType().toString());
    assertEquals("attachment; filename=\"one-army-test.csv\"", response.getHeaders().getFirst("Content-Disposition"));
    assertEquals("no-store", response.getHeaders().getCacheControl());
    assertEquals("nosniff", response.getHeaders().getFirst("X-Content-Type-Options"));
  }
}
