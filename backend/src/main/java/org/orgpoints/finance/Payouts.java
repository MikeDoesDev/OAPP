package org.orgpoints.finance;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.orgpoints.platform.ApiException;

/**
 * How a member wants to be paid back (F2, F3): Venmo username or Zelle phone/email. Saved per member and copied onto
 * each reimbursement. Private: read only by the member and by finance reviewers (through the queue), and by members and
 * alumni on the member's profile only while the member shares it (docs/decisions.md D18).
 */
@Service
public class Payouts {
  private static final Pattern VENMO = Pattern.compile("^[A-Za-z0-9_-]{5,30}$");
  private static final Pattern EMAIL = Pattern.compile("^[^@\\s]{1,64}@[^@\\s]+\\.[^@\\s]{2,}$");
  private final JdbcTemplate db;

  public Payouts(JdbcTemplate db) { this.db = db; }

  static ApiException bad(String message) { return new ApiException(HttpStatus.BAD_REQUEST, "PAYOUT", message); }

  /** The stored form of a handle, or a 400 that says what to fix. */
  static String normalize(String method, String raw) {
    String s = raw == null ? "" : raw.trim();
    if ("VENMO".equals(method)) {
      if (s.startsWith("@")) s = s.substring(1);
      if (!VENMO.matcher(s).matches()) throw bad("Enter your Venmo username: 5 to 30 letters, numbers, - or _.");
      return s;
    }
    if ("ZELLE".equals(method)) {
      if (s.contains("@")) {
        if (s.length() > 254 || !EMAIL.matcher(s).matches()) throw bad("Enter the email address your Zelle uses.");
        return s.toLowerCase(Locale.ROOT);
      }
      String digits = s.replaceAll("\\D", "");
      if (digits.length() == 11 && digits.startsWith("1")) digits = digits.substring(1);
      if (digits.length() != 10) throw bad("Enter the phone number your Zelle uses, with area code.");
      return digits;
    }
    throw bad("Choose Venmo or Zelle.");
  }

  /** The member's saved method, or null. */
  public Map<String, Object> saved(UUID member) {
    var rows = db.queryForList("SELECT method, handle FROM member_payout WHERE member_id = ?", member);
    if (rows.isEmpty()) return null;
    var out = new LinkedHashMap<String, Object>();
    out.put("method", rows.getFirst().get("method"));
    out.put("handle", rows.getFirst().get("handle"));
    return out;
  }

  /** Saves (or replaces) the member's method. Returns the stored handle. */
  public String save(UUID member, String method, String raw) {
    String handle = normalize(method, raw);
    db.update("""
        INSERT INTO member_payout (member_id, method, handle) VALUES (?, ?, ?)
        ON CONFLICT (member_id) DO UPDATE SET method = EXCLUDED.method, handle = EXCLUDED.handle, updated_at = now()""",
        member, method, handle);
    return handle;
  }

  public void forget(UUID member) {
    db.update("DELETE FROM member_payout WHERE member_id = ?", member);
  }
}
