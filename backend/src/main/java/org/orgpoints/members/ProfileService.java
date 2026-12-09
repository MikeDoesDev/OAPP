package org.orgpoints.members;

import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

/**
 * Member profiles and the member directory.
 *
 * <p>Member-facing names use the preferred name with a roster fallback. The roster remains the
 * source of sign-in identity. Email, phone and the saved Venmo or Zelle reach other members and alumni only when
 * their owner shares them (docs/decisions.md D18); otherwise only the owner receives them.
 */
@Service
public class ProfileService {
  static final int PHOTO_SIZE = 512;
  static final Set<String> PLATFORMS = Set.of("instagram", "linkedin", "snapchat", "x", "tiktok");

  private final JdbcTemplate db;
  private final PhotoProcessor photos;

  public ProfileService(JdbcTemplate db, PhotoProcessor photos) {
    this.db = db;
    this.photos = photos;
  }

  public record ProfileInput(
      @Size(max = 80) String major,
      @Min(0) @Max(99) Integer ccYear,
      @Min(1) @Max(12) Integer gradMonth,
      @Min(2000) @Max(2100) Integer gradYear,
      @Size(max = 25) String phone,
      @Min(1) @Max(12) Integer birthdayMonth,
      @Min(1) @Max(31) Integer birthdayDay,
      Map<String, String> socials) {}

  /** Which contact items a member shares (D18). A null item stays as it is, so one box can change on its own. */
  public record Sharing(Boolean email, Boolean phone, Boolean payout) {}

  private static final RowMapper<Map<String, Boolean>> SHARING = (rs, n) -> Map.of(
      "email", rs.getBoolean("email_visible"), "phone", rs.getBoolean("phone_visible"), "payout", rs.getBoolean("payout_visible"));

  static ApiException bad(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "PROFILE", message);
  }

  private static String blankToNull(String s) {
    return s == null || s.isBlank() ? null : s.trim();
  }

  /** Digits only; accepts "(979) 555-0100", "979.555.0100", "+1 979 555 0100". */
  static String cleanPhone(String raw) {
    String value = blankToNull(raw);
    if (value == null) return null;
    String digits = value.replaceAll("[^0-9]", "");
    if (digits.length() < 10 || digits.length() > 15) throw bad("Enter a phone number with area code.");
    return digits;
  }

  /** Accepts "name" or "@name"; rejects links so a profile can only point at the fixed platform URL. */
  static String cleanHandle(String raw) {
    String value = blankToNull(raw);
    if (value == null) return null;
    if (value.startsWith("@")) value = value.substring(1);
    if (!value.matches("[A-Za-z0-9._-]{1,60}")) throw bad("Enter just your username for each social, like jsmith or @jsmith.");
    return value;
  }

  @Transactional
  public void save(UUID member, ProfileInput in) {
    if ((in.gradMonth() == null) != (in.gradYear() == null)) throw bad("Choose both a graduation month and year, or neither.");
    if ((in.birthdayMonth() == null) != (in.birthdayDay() == null)) throw bad("Choose both a birthday month and day, or neither.");
    if (in.birthdayMonth() != null && in.birthdayDay() > YearMonth.of(2024, in.birthdayMonth()).lengthOfMonth()) {
      throw bad("That birthday isn't a real date.");
    }
    String phone = cleanPhone(in.phone());

    var socials = new LinkedHashMap<String, String>();
    if (in.socials() != null) {
      for (var entry : in.socials().entrySet()) {
        String platform = entry.getKey() == null ? "" : entry.getKey().toLowerCase(Locale.ROOT);
        if (!PLATFORMS.contains(platform)) throw bad("Unsupported social: " + entry.getKey());
        String handle = cleanHandle(entry.getValue());
        if (handle != null) socials.put(platform, handle);
      }
    }

    db.update("""
        INSERT INTO member_profiles (member_id, major, cc_year, grad_month, grad_year, phone, birthday_month, birthday_day, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, now())
        ON CONFLICT (member_id) DO UPDATE SET major = excluded.major, cc_year = excluded.cc_year,
          grad_month = excluded.grad_month, grad_year = excluded.grad_year, phone = excluded.phone,
          birthday_month = excluded.birthday_month, birthday_day = excluded.birthday_day, updated_at = now()""",
        member, blankToNull(in.major()), in.ccYear(), in.gradMonth(), in.gradYear(), phone,
        in.birthdayMonth(), in.birthdayDay());
    db.update("DELETE FROM member_socials WHERE member_id = ?", member);
    for (var s : socials.entrySet()) {
      db.update("INSERT INTO member_socials (member_id, platform, handle) VALUES (?, ?, ?)", member, s.getKey(), s.getValue());
    }
  }

  @Transactional
  public void save(UUID member, ProfileUpdate update) {
    // The legacy upsert locks this member's profile until commit, including first-time saves.
    save(member, update.profile);
    if (!update.editsIdentity()) return;
    var current = db.queryForMap("""
        SELECT preferred_name, bio, status_kind, status_text, personal_email, school_work_email, pronouns, accent
        FROM member_profiles WHERE member_id = ?""", member);
    var identity = update.applyTo(current);
    db.update("""
        UPDATE member_profiles SET preferred_name = ?, bio = ?, status_kind = ?, status_text = ?,
          personal_email = ?, school_work_email = ?, pronouns = ?, accent = ? WHERE member_id = ?""",
        identity.preferredName(), identity.bio(), identity.statusKind(), identity.statusText(),
        identity.personalEmail(), identity.schoolWorkEmail(), identity.pronouns(), identity.accent(), member);
  }

  /** Turns contact items on or off for other members and alumni. Returns what is shared now. */
  @Transactional
  public Map<String, Boolean> share(UUID member, Sharing change) {
    if (change.email() == null && change.phone() == null && change.payout() == null) throw bad("Choose what to share.");
    return db.queryForObject("""
        INSERT INTO member_profiles (member_id, email_visible, phone_visible, payout_visible, updated_at)
        VALUES (?, COALESCE(?::boolean, false), COALESCE(?::boolean, false), COALESCE(?::boolean, false), now())
        ON CONFLICT (member_id) DO UPDATE SET
          email_visible = COALESCE(?::boolean, member_profiles.email_visible),
          phone_visible = COALESCE(?::boolean, member_profiles.phone_visible),
          payout_visible = COALESCE(?::boolean, member_profiles.payout_visible), updated_at = now()
        RETURNING email_visible, phone_visible, payout_visible""", SHARING,
        member, change.email(), change.phone(), change.payout(), change.email(), change.phone(), change.payout());
  }

  /**
   * The contact items a member shares, read live, so a removed phone or payout method simply disappears. Emails are
   * their contact emails, or the sign-in email when they set none. Venmo or Zelle is only the saved method, never
   * anything from a reimbursement request.
   */
  Map<String, Object> sharedContact(UUID member) {
    var row = db.queryForMap("""
        SELECT CASE WHEN p.email_visible THEN m.email END AS sign_in_email,
               CASE WHEN p.email_visible THEN p.personal_email END AS personal_email,
               CASE WHEN p.email_visible THEN p.school_work_email END AS school_work_email,
               CASE WHEN p.phone_visible THEN p.phone END AS phone,
               CASE WHEN p.payout_visible THEN pay.method END AS payout_method,
               CASE WHEN p.payout_visible THEN pay.handle END AS payout_handle
        FROM members m LEFT JOIN member_profiles p ON p.member_id = m.id
        LEFT JOIN member_payout pay ON pay.member_id = m.id WHERE m.id = ?""", member);
    var emails = Stream.of(row.get("personal_email"), row.get("school_work_email"))
        .filter(Objects::nonNull).distinct().toList();
    if (emails.isEmpty() && row.get("sign_in_email") != null) emails = List.of(row.get("sign_in_email"));
    var contact = new LinkedHashMap<String, Object>();
    contact.put("emails", emails);
    contact.put("phone", row.get("phone"));
    contact.put("payout", row.get("payout_method") == null ? null
        : Map.of("method", row.get("payout_method"), "handle", row.get("payout_handle")));
    return contact;
  }

  /**
   * The member's group this semester (the newest one, which the app opens on: the order of {@code Semesters.list}).
   * Alumni have none.
   */
  private static final String DIRECTORY_COLUMNS = """
      i.id, i.display_name, m.role, p.major, p.cc_year, p.grad_month, p.grad_year, i.has_photo, i.photo_revision,
      p.status_kind, p.status_text, p.pronouns, p.accent,
      CASE WHEN m.active THEN (SELECT g.name FROM group_members gm JOIN leadership_groups g ON g.id = gm.group_id
           WHERE gm.member_id = m.id AND gm.semester_id =
             (SELECT s.id FROM semesters s ORDER BY s.starts_on DESC NULLS LAST, s.name DESC LIMIT 1)) END AS group_name,
      CASE WHEN m.id = ? OR EXISTS (SELECT 1 FROM members viewer WHERE viewer.id = ? AND viewer.active AND viewer.role = 'officer')
           THEN m.display_name END AS roster_name,
      (SELECT string_agg(ps.title, ', ' ORDER BY ps.sort) FROM member_positions mp JOIN positions ps ON ps.key = mp.position_key WHERE mp.member_id = m.id) AS positions,
      (m.alumni_since IS NOT NULL AND NOT m.active) AS alumnus, w.employer, w.job_title, w.industry, w.metro_id, mt.name AS metro_name, mt.state AS metro_state,
      COALESCE(w.mentoring, false) AS mentoring, COALESCE(w.career_questions, false) AS career_questions""";

  private static final String PROFILE_FROM = """
      FROM members m JOIN member_public_identity i ON i.id = m.id
      LEFT JOIN member_profiles p ON p.member_id = m.id
      LEFT JOIN member_work w ON w.member_id = m.id LEFT JOIN metros mt ON mt.id = w.metro_id""";

  /**
   * "Member since": the first semester the member was placed in a group. The roster keeps no join date, so this is
   * the earliest one the app knows; null until they've been in a group.
   */
  private static final String MEMBER_SINCE = """
      (SELECT s.name FROM group_members gm JOIN semesters s ON s.id = gm.semester_id
       WHERE gm.member_id = m.id ORDER BY s.starts_on NULLS LAST, s.name LIMIT 1)""";

  /** Active members, and alumni (who stay in the directory, D6). Deactivated members are neither. */
  private static final String LISTED = "(m.active OR m.alumni_since IS NOT NULL)";

  /** A member's profile as {@code viewer} may see it. */
  public Map<String, Object> profile(UUID viewer, UUID member) {
    boolean self = viewer.equals(member);
    // Work contact email (D6c): shown to members and alumni unless its owner hides it; always to the owner.
    String ownerColumns = (self ? ", m.email, p.personal_email, p.school_work_email, p.phone, COALESCE(w.contact_email_visible, true) AS contact_email_visible" : "")
        + ", CASE WHEN " + self + " OR COALESCE(w.contact_email_visible, true) THEN w.contact_email END AS contact_email, w.confirmed_at AS work_confirmed_at";
    var rows = db.queryForList("""
        SELECT %s, p.preferred_name, p.bio, p.birthday_month, p.birthday_day, %s AS member_since %s
        %s WHERE m.id = ? AND %s""".formatted(DIRECTORY_COLUMNS, MEMBER_SINCE, ownerColumns, PROFILE_FROM, LISTED), viewer, viewer, member);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Member not found.");
    var row = rows.getFirst();
    row.remove("roster_name", null);
    var socials = new LinkedHashMap<String, String>();
    db.queryForList("SELECT platform, handle FROM member_socials WHERE member_id = ? ORDER BY platform", member)
        .forEach(s -> socials.put((String) s.get("platform"), (String) s.get("handle")));
    row.put("socials", socials);
    row.put("contact", sharedContact(member));
    if (self) {
      // Without a profile row nothing is shared yet: getBoolean reads the missing values as false.
      row.put("sharing", db.queryForObject("""
          SELECT p.email_visible, p.phone_visible, p.payout_visible
          FROM members m LEFT JOIN member_profiles p ON p.member_id = m.id WHERE m.id = ?""", SHARING, member));
      var payout = db.queryForList("SELECT method, handle FROM member_payout WHERE member_id = ?", member);
      row.put("payout", payout.isEmpty() ? null : payout.getFirst());
    }
    row.put("self", self);
    return row;
  }

  /** Every active member, for browsing. Never includes phone numbers or email. */
  public List<Map<String, Object>> directory() {
    return directory(null);
  }

  public List<Map<String, Object>> directory(UUID viewer) {
    var rows = db.queryForList("""
        SELECT %s %s WHERE %s ORDER BY lower(i.display_name), i.id""".formatted(DIRECTORY_COLUMNS, PROFILE_FROM, LISTED), viewer, viewer);
    rows.forEach(row -> row.remove("roster_name", null));
    return rows;
  }

  public UUID setPhoto(UUID member, byte[] upload) {
    byte[] jpeg = photos.normalizeSquare(upload, PHOTO_SIZE);
    return db.queryForObject("""
        INSERT INTO member_photos (member_id, image, updated_at) VALUES (?, ?, now())
        ON CONFLICT (member_id) DO UPDATE SET image = excluded.image, revision = excluded.revision,
          updated_at = excluded.updated_at
        RETURNING revision""", UUID.class, member, jpeg);
  }

  public void deletePhoto(UUID member) {
    db.update("DELETE FROM member_photos WHERE member_id = ?", member);
  }

  public byte[] photo(UUID member) {
    var rows = db.queryForList("""
        SELECT ph.image FROM member_photos ph JOIN members m ON m.id = ph.member_id WHERE ph.member_id = ? AND (m.active OR m.alumni_since IS NOT NULL)""", member);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No photo.");
    return (byte[]) rows.getFirst().get("image");
  }
}
