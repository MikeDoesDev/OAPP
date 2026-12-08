package org.orgpoints.points;
import java.time.Instant;
public final class AttendancePolicy {
 private AttendancePolicy() {}
 public static boolean canCheckIn(boolean active,boolean closed,Instant opens,Instant closes,Instant now) {
  return active && !closed && !now.isBefore(opens) && now.isBefore(closes);
 }
 public record CategoryProgress(int earned,int required,int remaining) {}
 public static CategoryProgress progress(int earned,int required) {
  return new CategoryProgress(earned,required,Math.max(0,required-earned));
 }
}
