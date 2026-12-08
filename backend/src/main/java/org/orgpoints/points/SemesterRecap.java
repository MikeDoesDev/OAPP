package org.orgpoints.points;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.orgpoints.events.MemberEvents;
import org.orgpoints.members.Alumni;
import org.orgpoints.platform.ApiException;

/**
 * "Your semester": one member's own recap, for the recap screen and its share card (docs/guide/points-and-requests.md).
 *
 * <p>Own data only, never anyone else's and never a comparison with other members (D14). Alumni get nothing (D6d).
 * It opens {@value #OPENS_DAYS_BEFORE_END} days before the semester's last day and stays available for past semesters.
 * Every number comes from the same records My progress and My events use, so the recap can't disagree with them.
 */
@Service
public class SemesterRecap {
  static final int OPENS_DAYS_BEFORE_END = 14;
  private static final ZoneId CENTRAL = ZoneId.of("America/Chicago");

  private final JdbcTemplate db;
  private final AttendanceService attendance;
  private final MemberEvents events;
  private final GladiatorDash gladiatorDash;

  public SemesterRecap(JdbcTemplate db, AttendanceService attendance, MemberEvents events, GladiatorDash gladiatorDash) {
    this.db = db;
    this.attendance = attendance;
    this.events = events;
    this.gladiatorDash = gladiatorDash;
  }

  /** The first day the recap is available, or null when the semester has no end date (then only once closed). */
  static LocalDate opensOn(LocalDate endsOn) {
    return endsOn == null ? null : endsOn.minusDays(OPENS_DAYS_BEFORE_END);
  }

  public Map<String, Object> of(UUID member, UUID semester) {
    if (Alumni.isAlumnus(db, member)) throw notFound("NOT_FOUND", "Not found.");
    var rows = db.queryForList("SELECT name, starts_on, ends_on, closed_at FROM semesters WHERE id = ?", semester);
    if (rows.isEmpty()) throw notFound("NOT_FOUND", "Semester not found.");
    var row = rows.getFirst();
    LocalDate endsOn = row.get("ends_on") == null ? null : ((java.sql.Date) row.get("ends_on")).toLocalDate();
    LocalDate opens = opensOn(endsOn);
    boolean open = row.get("closed_at") != null || (opens != null && !attendance.today().isBefore(opens));
    if (!open) {
      throw notFound("RECAP_NOT_READY", opens == null
          ? "Your recap opens when this semester ends."
          : "Your recap opens on " + opens + ", two weeks before the semester ends.");
    }

    var result = new LinkedHashMap<String, Object>();
    var semesterInfo = new LinkedHashMap<String, Object>();
    semesterInfo.put("id", semester);
    semesterInfo.put("name", row.get("name"));
    semesterInfo.put("startsOn", row.get("starts_on"));
    semesterInfo.put("endsOn", endsOn);
    result.put("semester", semesterInfo);
    String name = db.queryForObject("SELECT display_name FROM members WHERE id = ?", String.class, member);
    result.put("firstName", name == null ? "" : name.trim().split("\\s+")[0]);

    var categories = new ArrayList<Map<String, Object>>();
    var standings = (Map<?, ?>) attendance.progress(member, semester).get("categories");
    standings.forEach((category, value) -> {
      var standing = (PacePolicy.Standing) value;
      categories.add(Map.of("name", category, "earned", standing.earned(), "required", standing.required(),
          "complete", standing.remaining() == 0));
    });
    result.put("categories", categories);
    result.put("categoriesCompleted", categories.stream().filter(c -> (boolean) c.get("complete")).count());

    var eventList = events.list(member, semester);
    var summary = (Map<?, ?>) eventList.get("summary");
    var attended = new ArrayList<Map<String, Object>>();
    for (var event : (List<?>) eventList.get("events")) {
      var e = (Map<?, ?>) event;
      if ("ATTENDED".equals(e.get("status")) || "LATE".equals(e.get("status"))) attended.add(Map.of(
          "title", e.get("title"),
          "on", ((Timestamp) e.get("starts_at")).toInstant().atZone(CENTRAL).toLocalDate()));
    }
    result.put("eventsAttended", attended.size());
    result.put("firstEvent", attended.isEmpty() ? null : attended.getFirst());
    result.put("busiestMonth", busiestMonth(attended.stream().map(e -> (LocalDate) e.get("on")).toList()));
    result.put("mandatoryHeld", summary.get("mandatoryHeld"));
    result.put("mandatoryAttended", summary.get("mandatoryAttended"));
    result.put("mandatoryPercent", summary.get("mandatoryPercent"));
    result.put("longestStreak", summary.get("longestStreak"));

    result.put("gdComplete", gladiatorDash.status(member, semester).get("complete"));
    result.put("goalsCompleted", db.queryForObject("""
        SELECT count(*) FROM personal_goals g JOIN leadership_groups lg ON lg.id = g.group_id
        WHERE g.member_id = ? AND lg.semester_id = ? AND g.completed_at IS NOT NULL""", Integer.class, member, semester));
    result.put("challengeRounds", db.queryForObject("""
        SELECT count(*) FROM challenge_logs l JOIN leadership_challenges c ON c.id = l.challenge_id
        WHERE l.member_id = ? AND c.semester_id = ? AND l.voided_at IS NULL""", Integer.class, member, semester));
    return result;
  }

  /** The month with the most events attended (the earlier one on a tie), or null with none. */
  static Map<String, Object> busiestMonth(List<LocalDate> attendedOn) {
    var byMonth = new TreeMap<YearMonth, Integer>();
    attendedOn.forEach(day -> byMonth.merge(YearMonth.from(day), 1, Integer::sum));
    YearMonth best = null;
    for (var entry : byMonth.entrySet()) {
      if (best == null || entry.getValue() > byMonth.get(best)) best = entry.getKey();
    }
    return best == null ? null : Map.of("month", best.toString(), "events", byMonth.get(best));
  }

  private static ApiException notFound(String code, String message) {
    return new ApiException(HttpStatus.NOT_FOUND, code, message);
  }
}
