package org.orgpoints.group;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

/**
 * Weekly leadership challenges: publishing, marking done, dated entry logs, removal history and group standings.
 *
 * Two kinds can be published (T43, decision D28), each on the format it always had:
 *  - completion, "Everyone does it": each member marks it done once; the group's score is members done / group size.
 *  - count, "Group total":           amounts add up, with up to two decimals (pounds lifted, miles run). No target.
 *
 * Three older formats are no longer published. Challenges that have them still take entries and keep their results:
 *  - daily:      one entry per calendar day; progress = distinct days logged.
 *  - rounds:     entries add up, whole numbers only.
 *  - distance:   entries add up, with up to two decimals.
 *
 * Scoring (how groups are ranked):
 *  - CAPPED_AVERAGE: each participant's progress toward the target, capped at 100%, averaged per group. "Everyone does it",
 *                    and every challenge published before totals existed.
 *  - TOTAL:          everything the group logged, added up (distinct days for daily). The default for a group total.
 *  - PER_MEMBER:     the total divided by the group's participants frozen at publication, so a quiet member counts.
 * Standings always carry the total and per-member numbers; the scoring only decides the order.
 *
 * Challenge scores never touch attendance points. Participants, and so each group's size, are frozen at publication.
 */
@Service
public class ChallengeService {
  static final ZoneId CENTRAL = ZoneId.of("America/Chicago");
  static final Set<String> SCORINGS = Set.of("CAPPED_AVERAGE", "TOTAL", "PER_MEMBER");
  /**
   * What the target column (NOT NULL, above zero) holds for a group total, which has none. No earlier count challenge
   * can have it, since their targets were whole numbers. The API answers it as null.
   */
  static final BigDecimal NO_TARGET = new BigDecimal("0.01");
  static final int MAX_UNIT_LABEL = 12;
  static final BigDecimal MAX_ENTRY = new BigDecimal("100000"); // a lifting session can be tens of thousands of lb
  static final BigDecimal MAX_DISTANCE_ENTRY = new BigDecimal("1000");

  /** Per-participant progress for challenge alias c; requires a lateral join over challenge_logs l. */
  static final String PROGRESS = """
      CASE c.format
        WHEN 'daily' THEN count(DISTINCT l.entry_date)::numeric
        WHEN 'completion' THEN LEAST(count(l.id), 1)::numeric
        ELSE coalesce(sum(l.amount), 0)
      END""";

  static final int MAX_PHOTOS_PER_CHALLENGE = 20;

  private final JdbcTemplate db;
  private final Clock clock;
  private final PhotoProcessor photos;

  public ChallengeService(JdbcTemplate db, Clock clock, PhotoProcessor photos) {
    this.db = db;
    this.clock = clock;
    this.photos = photos;
  }

  public record NewChallenge(
      @NotBlank @Size(max = 160) String title,
      @NotBlank @Size(max = 2000) String instructions,
      @NotBlank String format,
      @Size(max = MAX_UNIT_LABEL) String unit,
      /** Only the form from before T43 sends one, so it marks a phone that needs the new version. See RetiredChallenges. */
      BigDecimal target,
      @NotNull LocalDate startsOn,
      @NotNull LocalDate endsOn,
      String scoring) {}

  public record NewLog(
      @NotNull LocalDate entryDate,
      @DecimalMin("0.01") @DecimalMax("100000") BigDecimal amount,
      @Size(max = 500) String note) {}

  public record Removal(@Size(max = 500) String reason) {}

  LocalDate today() {
    return LocalDate.now(clock.withZone(CENTRAL));
  }

  boolean isManager(UUID member, UUID semester) {
    return Positions.leadsChallenges(db, member, semester);
  }

  private void requireManager(UUID member, UUID semester) {
    if (!isManager(member, semester)) {
      throw new ApiException(HttpStatus.FORBIDDEN, "LEADERSHIP_ONLY",
          "Only a Leadership Officer can do that.");
    }
  }

  private static ApiException bad(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "CHALLENGE", message);
  }

  private static ApiException conflict(String message) {
    return new ApiException(HttpStatus.CONFLICT, "CHALLENGE", message);
  }

  private static boolean isWhole(BigDecimal value) {
    return value.stripTrailingZeros().scale() <= 0;
  }

  @Transactional
  public UUID publish(UUID actor, UUID semester, NewChallenge r) {
    requireManager(actor, semester);
    if (r.target() != null) throw RetiredGoals.updated();
    String format = r.format().trim();
    if (!format.equals("completion") && !format.equals("count")) throw bad("Choose Everyone does it or Group total.");
    if (r.endsOn().isBefore(r.startsOn())) throw bad("End date must be on or after the start date.");
    if (r.endsOn().isBefore(today())) throw bad("Choose an end date that hasn't passed.");
    long days = ChronoUnit.DAYS.between(r.startsOn(), r.endsOn()) + 1;
    if (days > 120) throw bad("Challenges can run for at most 120 days.");

    boolean everyone = format.equals("completion");
    String unit = everyone ? "completion" : r.unit() == null ? "" : r.unit().trim();
    if (unit.length() > MAX_UNIT_LABEL) throw bad("Keep the unit to " + MAX_UNIT_LABEL + " characters, for example \"lb\".");
    BigDecimal target = everyone ? BigDecimal.ONE : NO_TARGET;
    String scoring = scoring(format, r.scoring());

    UUID id = UUID.randomUUID();
    db.update("""
        INSERT INTO leadership_challenges
          (id, semester_id, title, instructions, unit, target, starts_on, ends_on, format, scoring, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        id, semester, r.title().trim(), r.instructions().trim(), unit, target,
        r.startsOn(), r.endsOn(), format, scoring, actor);
    // Group sizes are frozen here. Graduated and deactivated members keep their group row, but can't take part.
    int participants = db.update("""
        INSERT INTO challenge_participants (challenge_id, group_id, member_id)
        SELECT ?, g.group_id, g.member_id FROM group_members g JOIN members m ON m.id = g.member_id AND m.active
        WHERE g.semester_id = ?""", id, semester);
    if (participants == 0) throw conflict("Assign members to groups before publishing a challenge.");
    db.update("INSERT INTO leadership_audit(id,actor_id,semester_id,action,subject_id,detail) VALUES (?,?,?,'publish',?,?)",
        UUID.randomUUID(), actor, semester, id, "Published challenge: " + r.title().trim());
    return id;
  }

  /**
   * How a new challenge ranks groups. "Everyone does it" is always the share of the group that's done: a total of
   * "done" is a head count that favors big groups. A group total ranks by total (the default) or per member.
   */
  static String scoring(String format, String requested) {
    String scoring = requested == null || requested.isBlank() ? null : requested.trim().toUpperCase();
    if (scoring != null && !SCORINGS.contains(scoring)) throw bad("Choose Total or Per member.");
    if (format.equals("completion")) {
      if (scoring != null && !scoring.equals("CAPPED_AVERAGE")) {
        throw bad("Everyone does it is scored by how many finish, not by a total.");
      }
      return "CAPPED_AVERAGE";
    }
    if (scoring == null) return "TOTAL";
    if (scoring.equals("CAPPED_AVERAGE")) throw bad("Rank this challenge by Total or Per member.");
    return scoring;
  }

  /** Every challenge in the semester with the caller's own progress and a timing status. */
  public List<Map<String, Object>> list(UUID member, UUID semester) {
    LocalDate today = today();
    var rows = db.queryForList("""
        SELECT c.id, c.title, c.instructions, c.format, c.unit, NULLIF(c.target, ?) AS target, c.starts_on, c.ends_on, c.scoring,
               (p.member_id IS NOT NULL) AS participating, x.progress AS my_progress
        FROM leadership_challenges c
        LEFT JOIN challenge_participants p ON p.challenge_id = c.id AND p.member_id = ?
        CROSS JOIN LATERAL (
          SELECT %s AS progress FROM challenge_logs l
          WHERE l.challenge_id = c.id AND l.member_id = ? AND l.voided_at IS NULL
        ) x
        WHERE c.semester_id = ?
        ORDER BY c.starts_on DESC, c.created_at DESC""".formatted(PROGRESS),
        NO_TARGET, member, member, semester);
    for (var row : rows) {
      LocalDate start = ((java.sql.Date) row.get("starts_on")).toLocalDate();
      LocalDate end = ((java.sql.Date) row.get("ends_on")).toLocalDate();
      row.put("status", today.isBefore(start) ? "upcoming" : today.isAfter(end) ? "past" : "active");
    }
    return rows;
  }

  /**
   * One row per group, ranked by the challenge's scoring: the capped-average score, the total, and the total per
   * frozen participant. Only the viewer's own group is marked `mine`, and only that row carries `you`, the viewer's
   * own contribution. No row ever lists members: groups are ranked, members never are (D14).
   */
  public List<Map<String, Object>> standings(UUID viewer, UUID challenge) {
    return db.queryForList("""
        SELECT name, participants, completed, score, total, per_member, mine,
               CASE WHEN mine THEN you END AS you
        FROM (
          SELECT g.name, c.scoring, count(*) AS participants,
                 count(*) FILTER (WHERE x.progress >= c.target) AS completed,
                 round(100 * avg(LEAST(x.progress / c.target, 1)), 1) AS score,
                 sum(x.progress) AS total,
                 round(sum(x.progress) / count(*), 2) AS per_member,
                 bool_or(p.member_id = ?) AS mine,
                 sum(x.progress) FILTER (WHERE p.member_id = ?) AS you
          FROM challenge_participants p
          JOIN leadership_challenges c ON c.id = p.challenge_id
          JOIN leadership_groups g ON g.id = p.group_id
          CROSS JOIN LATERAL (
            SELECT %s AS progress FROM challenge_logs l
            WHERE l.challenge_id = p.challenge_id AND l.member_id = p.member_id AND l.voided_at IS NULL
          ) x
          WHERE p.challenge_id = ?
          GROUP BY g.id, g.name, c.scoring
        ) s
        ORDER BY CASE scoring WHEN 'TOTAL' THEN total WHEN 'PER_MEMBER' THEN per_member ELSE score END DESC, name"""
        .formatted(PROGRESS), viewer, viewer, challenge);
  }

  /** The format and dates of a challenge this member can log in now, or why they can't. */
  private record Open(String format, LocalDate startsOn, LocalDate today) {}

  /** Locks the participant's row, so two taps at the same moment can't both pass the duplicate checks. */
  private Open open(UUID member, UUID challenge) {
    var rows = db.queryForList("""
        SELECT c.format, c.starts_on, c.ends_on
        FROM challenge_participants p JOIN leadership_challenges c ON c.id = p.challenge_id
        WHERE p.challenge_id = ? AND p.member_id = ?
        FOR UPDATE OF p""", challenge, member);
    if (rows.isEmpty()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "NOT_PARTICIPANT",
          "You were not in a group when this challenge was published.");
    }
    var c = rows.getFirst();
    LocalDate start = ((java.sql.Date) c.get("starts_on")).toLocalDate();
    LocalDate end = ((java.sql.Date) c.get("ends_on")).toLocalDate();
    LocalDate today = today();
    if (today.isBefore(start)) throw conflict("This challenge has not started yet.");
    if (today.isAfter(end)) throw conflict("This challenge has ended. Ask your Leadership Officer about corrections.");
    return new Open((String) c.get("format"), start, today);
  }

  /**
   * "Everyone does it": marks the member done, or takes it back, until midnight Central on the last day. Doing either
   * twice is harmless. Taking back your own mark leaves no trace; a Leadership Officer's removal does (see remove).
   */
  @Transactional
  public void done(UUID member, UUID challenge, boolean on) {
    Open c = open(member, challenge);
    if (!c.format().equals("completion")) throw conflict("This challenge adds up amounts. Log yours instead.");
    if (on) {
      if (activeLogs(challenge, member, null) == 0) insertLog(challenge, member, c.today(), BigDecimal.ONE, null);
      return;
    }
    var mine = db.queryForList("""
        SELECT id FROM challenge_logs WHERE challenge_id = ? AND member_id = ? AND voided_at IS NULL
        FOR UPDATE""", UUID.class, challenge, member);
    for (UUID id : mine) {
      db.update("DELETE FROM challenge_log_photos WHERE log_id = ?", id); // from before T43, when an entry could have one
      db.update("DELETE FROM challenge_logs WHERE id = ?", id);
    }
  }

  private UUID insertLog(UUID challenge, UUID member, LocalDate on, BigDecimal amount, String note) {
    UUID id = UUID.randomUUID();
    db.update("""
        INSERT INTO challenge_logs (id, challenge_id, member_id, entry_date, amount, note)
        VALUES (?, ?, ?, ?, ?, ?)""", id, challenge, member, on, amount, note);
    return id;
  }

  @Transactional
  public UUID log(UUID member, UUID challenge, NewLog r) {
    Open c = open(member, challenge);
    if (r.entryDate().isBefore(c.startsOn()) || r.entryDate().isAfter(c.today())) {
      throw bad("Choose a date between the challenge start and today.");
    }

    BigDecimal amount;
    switch (c.format()) {
      case "completion" -> { // only the previous frontend logs one; the app marks it done
        amount = BigDecimal.ONE;
        if (activeLogs(challenge, member, null) > 0) throw conflict("You already marked this challenge complete.");
      }
      case "daily" -> {
        amount = BigDecimal.ONE;
        if (activeLogs(challenge, member, r.entryDate()) > 0) throw conflict("That day is already logged.");
      }
      case "rounds" -> {
        amount = r.amount();
        if (amount == null || !isWhole(amount)) throw bad("Enter a whole number.");
        requireAtMost(MAX_ENTRY, amount);
      }
      case "count", "distance" -> {
        amount = r.amount();
        if (amount == null) throw bad("Enter an amount.");
        if (amount.stripTrailingZeros().scale() > 2) throw bad("Use at most two decimal places.");
        requireAtMost(c.format().equals("count") ? MAX_ENTRY : MAX_DISTANCE_ENTRY, amount);
      }
      default -> throw conflict("This challenge has an unknown format.");
    }

    String note = r.note() == null || r.note().isBlank() ? null : r.note().trim();
    return insertLog(challenge, member, r.entryDate(), amount, note);
  }

  private static void requireAtMost(BigDecimal max, BigDecimal amount) {
    if (amount.compareTo(max) > 0) throw bad("That entry is too large. Split it or check the number.");
  }

  private int activeLogs(UUID challenge, UUID member, LocalDate onDate) {
    Integer n = onDate == null
        ? db.queryForObject("SELECT count(*) FROM challenge_logs WHERE challenge_id = ? AND member_id = ? AND voided_at IS NULL",
            Integer.class, challenge, member)
        : db.queryForObject("SELECT count(*) FROM challenge_logs WHERE challenge_id = ? AND member_id = ? AND entry_date = ? AND voided_at IS NULL",
            Integer.class, challenge, member, onDate);
    return n == null ? 0 : n;
  }

  private static final String LOG_COLUMNS = """
      l.id, l.member_id, m.display_name, l.entry_date, l.amount, l.note, l.created_at,
      l.voided_at, l.void_reason, v.display_name AS voided_by_name""";

  /** Entries from the caller's own challenge group: the accountability feed. */
  public List<Map<String, Object>> groupLogs(UUID member, UUID challenge) {
    var groups = db.queryForList(
        "SELECT group_id FROM challenge_participants WHERE challenge_id = ? AND member_id = ?", challenge, member);
    if (groups.isEmpty()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "This content is restricted to your group.");
    }
    return db.queryForList("""
        SELECT %s, ph.id AS photo_id
        FROM challenge_logs l
        JOIN challenge_participants p ON p.challenge_id = l.challenge_id AND p.member_id = l.member_id
        JOIN member_public_identity m ON m.id = l.member_id
        LEFT JOIN member_public_identity v ON v.id = l.voided_by
        LEFT JOIN challenge_log_photos ph ON ph.log_id = l.id
        WHERE l.challenge_id = ? AND p.group_id = ?
        ORDER BY l.entry_date DESC, l.created_at DESC
        LIMIT 200""".formatted(LOG_COLUMNS), challenge, groups.getFirst().get("group_id"));
  }

  /** Every entry in a challenge, for the Leadership Officer's review. Contains no personal goals or photos. */
  public List<Map<String, Object>> review(UUID member, UUID challenge) {
    requireManager(member, semesterOf(challenge));
    return db.queryForList("""
        SELECT %s, g.name AS group_name
        FROM challenge_logs l
        JOIN challenge_participants p ON p.challenge_id = l.challenge_id AND p.member_id = l.member_id
        JOIN leadership_groups g ON g.id = p.group_id
        JOIN member_public_identity m ON m.id = l.member_id
        LEFT JOIN member_public_identity v ON v.id = l.voided_by
        WHERE l.challenge_id = ?
        ORDER BY l.created_at DESC
        LIMIT 500""".formatted(LOG_COLUMNS), challenge);
  }

  private UUID semesterOf(UUID challenge) {
    var rows = db.queryForList("SELECT semester_id FROM leadership_challenges WHERE id = ?", challenge);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Challenge not found.");
    return (UUID) rows.getFirst().get("semester_id");
  }

  /**
   * Members may remove their own entries while the challenge is open. The Leadership Officer may remove
   * any entry at any time but must give a reason. The row is kept with who removed it and why.
   */
  @Transactional
  public void remove(UUID actor, UUID logId, String reason) {
    var rows = db.queryForList("""
        SELECT l.member_id, l.voided_at, c.semester_id, c.ends_on
        FROM challenge_logs l JOIN leadership_challenges c ON c.id = l.challenge_id
        WHERE l.id = ?
        FOR UPDATE OF l""", logId);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Entry not found.");
    var row = rows.getFirst();
    if (row.get("voided_at") != null) throw conflict("That entry was already removed.");

    boolean owner = actor.equals(row.get("member_id"));
    boolean manager = isManager(actor, (UUID) row.get("semester_id"));
    String text = reason == null ? "" : reason.trim();
    if (!owner && !manager) {
      throw new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "You can only remove your own entries.");
    }
    if (!manager && today().isAfter(((java.sql.Date) row.get("ends_on")).toLocalDate())) {
      throw conflict("This challenge has ended. Ask your Leadership Officer about corrections.");
    }
    if (!owner && text.isEmpty()) throw bad("Give a reason for removing a member's entry.");
    if (text.isEmpty()) text = "Removed by the member";
    db.update("UPDATE challenge_logs SET voided_at = now(), voided_by = ?, void_reason = ? WHERE id = ?",
        actor, text, logId);
    // A removed entry no longer counts, and its optional photo goes with it.
    db.update("DELETE FROM challenge_log_photos WHERE log_id = ?", logId);
    db.update("INSERT INTO leadership_audit(id,actor_id,semester_id,action,subject_id,detail) VALUES (?,?,?,'remove_entry',?,?)",
        UUID.randomUUID(), actor, row.get("semester_id"), logId, text);
  }

  // --- Photos on challenge entries ---

  /** Attach one photo to the caller's own active entry while the challenge is open. "Everyone does it" takes none (D28). */
  @Transactional
  public UUID attachPhoto(UUID member, UUID logId, byte[] upload) {
    var rows = db.queryForList("""
        SELECT l.member_id, l.voided_at, l.challenge_id, c.ends_on, c.format
        FROM challenge_logs l JOIN leadership_challenges c ON c.id = l.challenge_id
        WHERE l.id = ?
        FOR UPDATE OF l""", logId);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Entry not found.");
    var row = rows.getFirst();
    if (!member.equals(row.get("member_id"))) {
      throw new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "You can only add photos to your own entries.");
    }
    if (row.get("voided_at") != null) throw conflict("That entry was removed.");
    if ("completion".equals(row.get("format"))) throw conflict("This challenge doesn't take photos.");
    if (today().isAfter(((java.sql.Date) row.get("ends_on")).toLocalDate())) throw conflict("This challenge has ended.");
    Integer existing = db.queryForObject("SELECT count(*) FROM challenge_log_photos WHERE log_id = ?", Integer.class, logId);
    if (existing != null && existing > 0) throw conflict("This entry already has a photo. Delete it first to replace it.");
    Integer mine = db.queryForObject("""
        SELECT count(*) FROM challenge_log_photos ph JOIN challenge_logs l ON l.id = ph.log_id
        WHERE l.challenge_id = ? AND ph.member_id = ?""", Integer.class, row.get("challenge_id"), member);
    if (mine != null && mine >= MAX_PHOTOS_PER_CHALLENGE) {
      throw conflict("You can attach at most " + MAX_PHOTOS_PER_CHALLENGE + " photos per challenge.");
    }
    byte[] png = photos.normalize(upload);
    UUID id = UUID.randomUUID();
    db.update("INSERT INTO challenge_log_photos (id, log_id, member_id, image) VALUES (?, ?, ?, ?)", id, logId, member, png);
    return id;
  }

  /**
   * Photo bytes for a viewer in the same challenge group as the entry owner. Leadership Officer status
   * does not grant access: review and standings never include photos.
   */
  public byte[] photo(UUID viewer, UUID photoId) {
    var rows = db.queryForList("""
        SELECT ph.image
        FROM challenge_log_photos ph
        JOIN challenge_logs l ON l.id = ph.log_id
        JOIN challenge_participants owner ON owner.challenge_id = l.challenge_id AND owner.member_id = l.member_id
        JOIN challenge_participants me ON me.challenge_id = l.challenge_id AND me.member_id = ?
        WHERE ph.id = ? AND me.group_id = owner.group_id""", viewer, photoId);
    if (rows.isEmpty()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "This content is restricted to your group.");
    }
    return (byte[]) rows.getFirst().get("image");
  }

  /** Uploaders can delete their own photo at any time, including after the challenge ends. */
  public void deletePhoto(UUID member, UUID photoId) {
    if (db.update("DELETE FROM challenge_log_photos WHERE id = ? AND member_id = ?", photoId, member) != 1) {
      throw new ApiException(HttpStatus.FORBIDDEN, "GROUP_ACCESS", "You can only delete your own photos.");
    }
  }
}
