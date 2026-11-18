package org.orgpoints;

import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Member profiles and the member directory.
 *
 * <p>Name and email come from the officer-managed roster and are not edited here. Every signed-in member can see
 * every active member's profile, except: phone only when the member turned on "show in directory", and email only
 * on your own profile. Socials are stored as handles and turned into links from a fixed URL per platform.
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
      Boolean phoneVisible,
      @Min(1) @Max(12) Integer birthdayMonth,
      @Min(1) @Max(31) Integer birthdayDay,
      Map<String, String> socials) {}

  private static ApiException bad(String message) {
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
    boolean phoneVisible = phone != null && Boolean.TRUE.equals(in.phoneVisible());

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
        INSERT INTO member_profiles (member_id, major, cc_year, grad_month, grad_year, phone, phone_visible, birthday_month, birthday_day, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, now())
        ON CONFLICT (member_id) DO UPDATE SET major = excluded.major, cc_year = excluded.cc_year,
          grad_month = excluded.grad_month, grad_year = excluded.grad_year, phone = excluded.phone,
          phone_visible = excluded.phone_visible, birthday_month = excluded.birthday_month,
          birthday_day = excluded.birthday_day, updated_at = now()""",
        member, blankToNull(in.major()), in.ccYear(), in.gradMonth(), in.gradYear(), phone, phoneVisible,
        in.birthdayMonth(), in.birthdayDay());
    db.update("DELETE FROM member_socials WHERE member_id = ?", member);
    for (var s : socials.entrySet()) {
      db.update("INSERT INTO member_socials (member_id, platform, handle) VALUES (?, ?, ?)", member, s.getKey(), s.getValue());
    }
  }

  private static final String PROFILE_COLUMNS = """
      m.id, m.display_name, m.role, p.major, p.cc_year, p.grad_month, p.grad_year,
      p.birthday_month, p.birthday_day, p.phone, COALESCE(p.phone_visible, false) AS phone_visible,
      EXISTS (SELECT 1 FROM member_photos ph WHERE ph.member_id = m.id) AS has_photo,
      (SELECT string_agg(ps.title, ', ' ORDER BY ps.sort) FROM member_positions mp JOIN positions ps ON ps.key = mp.position_key WHERE mp.member_id = m.id) AS positions""";

  /** A member's profile as {@code viewer} may see it. */
  public Map<String, Object> profile(UUID viewer, UUID member) {
    var rows = db.queryForList("""
        SELECT %s, m.email FROM members m LEFT JOIN member_profiles p ON p.member_id = m.id
        WHERE m.id = ? AND m.active""".formatted(PROFILE_COLUMNS), member);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Member not found.");
    var row = rows.getFirst();
    boolean self = viewer.equals(member);
    if (!self) {
      row.remove("email");
      if (!Boolean.TRUE.equals(row.get("phone_visible"))) row.put("phone", null);
    }
    var socials = new LinkedHashMap<String, String>();
    db.queryForList("SELECT platform, handle FROM member_socials WHERE member_id = ? ORDER BY platform", member)
        .forEach(s -> socials.put((String) s.get("platform"), (String) s.get("handle")));
    row.put("socials", socials);
    row.put("self", self);
    return row;
  }

  /** Every active member, for browsing. Never includes phone numbers or email. */
  public List<Map<String, Object>> directory() {
    return db.queryForList("""
        SELECT m.id, m.display_name, m.role, p.major, p.cc_year, p.grad_month, p.grad_year,
               EXISTS (SELECT 1 FROM member_photos ph WHERE ph.member_id = m.id) AS has_photo,
               (SELECT string_agg(ps.title, ', ' ORDER BY ps.sort) FROM member_positions mp JOIN positions ps ON ps.key = mp.position_key WHERE mp.member_id = m.id) AS positions
        FROM members m LEFT JOIN member_profiles p ON p.member_id = m.id
        WHERE m.active
        ORDER BY lower(m.display_name), m.id""");
  }

  public void setPhoto(UUID member, byte[] upload) {
    byte[] jpeg = photos.normalizeSquare(upload, PHOTO_SIZE);
    db.update("""
        INSERT INTO member_photos (member_id, image, updated_at) VALUES (?, ?, now())
        ON CONFLICT (member_id) DO UPDATE SET image = excluded.image, updated_at = now()""", member, jpeg);
  }

  public void deletePhoto(UUID member) {
    db.update("DELETE FROM member_photos WHERE member_id = ?", member);
  }

  public byte[] photo(UUID member) {
    var rows = db.queryForList("""
        SELECT ph.image FROM member_photos ph JOIN members m ON m.id = ph.member_id WHERE ph.member_id = ? AND m.active""", member);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "No photo.");
    return (byte[]) rows.getFirst().get("image");
  }
}
