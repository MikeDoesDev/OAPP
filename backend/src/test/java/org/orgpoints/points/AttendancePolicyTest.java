package org.orgpoints.points;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class AttendancePolicyTest {
 private final Instant opens=Instant.parse("2026-10-21T18:00:00Z");
 private final Instant closes=Instant.parse("2026-10-21T20:00:00Z");
 @Test void acceptsOpeningInstant() { assertTrue(AttendancePolicy.canCheckIn(true,false,opens,closes,opens)); }
 @Test void rejectsClosingInstant() { assertFalse(AttendancePolicy.canCheckIn(true,false,opens,closes,closes)); }
 @Test void rejectsEarlyClosedOrInactive() {
  assertFalse(AttendancePolicy.canCheckIn(true,false,opens,closes,opens.minusSeconds(1)));
  assertFalse(AttendancePolicy.canCheckIn(true,true,opens,closes,opens));
  assertFalse(AttendancePolicy.canCheckIn(false,false,opens,closes,opens));
 }
 @Test void progressClampsRemainingAndPreservesOverage() {
  assertEquals(new AttendancePolicy.CategoryProgress(4,6,2),AttendancePolicy.progress(4,6));
  assertEquals(new AttendancePolicy.CategoryProgress(5,3,0),AttendancePolicy.progress(5,3));
 }
}
