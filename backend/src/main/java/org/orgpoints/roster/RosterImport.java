package org.orgpoints.roster;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.platform.ApiException;

/**
 * Bulk roster import from pasted text: one member per line, "Name, email", "email, Name" or tab-separated
 * (pasted from Google Sheets). A header row is skipped. Everyone is added as a member (never an officer);
 * existing emails are left alone, inactive members are not reactivated. Preview first, then import.
 */
@Service
public class RosterImport {
  public static final int MAX_ROWS = 500;
  static final Pattern EMAIL = Pattern.compile("^[^@\\s,;]+@[^@\\s,;]+\\.[^@\\s,;]+$");

  private final JdbcTemplate db;

  public RosterImport(JdbcTemplate db) {
    this.db = db;
  }

  public record ImportRequest(@NotBlank @Size(max = 100_000) String text, boolean dryRun) {}

  record Parsed(List<Map<String, Object>> add, List<Map<String, Object>> existing, List<Map<String, Object>> problems) {}

  static Map<String, Object> row(int line, String name, String email, String note) {
    var m = new LinkedHashMap<String, Object>();
    m.put("line", line);
    m.put("name", name);
    m.put("email", email);
    if (note != null) m.put("note", note);
    return m;
  }

  Parsed parse(String text) {
    var add = new ArrayList<Map<String, Object>>();
    var existing = new ArrayList<Map<String, Object>>();
    var problems = new ArrayList<Map<String, Object>>();
    var seen = new HashSet<String>();
    String[] lines = text.split("\\r?\\n");
    int counted = 0;
    for (int i = 0; i < lines.length; i++) {
      String raw = lines[i].strip();
      if (raw.isEmpty()) continue;
      String[] cells = raw.split("\\t|,|;");
      String email = null;
      var nameParts = new ArrayList<String>();
      for (String cell : cells) {
        String c = cell.strip().replaceAll("^\"|\"$", "").strip();
        if (c.isEmpty()) continue;
        if (email == null && c.contains("@")) email = c.toLowerCase(Locale.ROOT);
        else nameParts.add(c);
      }
      String name = String.join(" ", nameParts).replaceAll("\\s+", " ").strip();
      if (email == null) {
        if (i == 0 || raw.toLowerCase(Locale.ROOT).contains("email")) continue; // header row
        problems.add(row(i + 1, name, null, "No email address on this line"));
        continue;
      }
      if (++counted > MAX_ROWS) throw new ApiException(HttpStatus.BAD_REQUEST, "ROSTER_IMPORT", "Import at most " + MAX_ROWS + " members at a time.");
      if (!EMAIL.matcher(email).matches()) { problems.add(row(i + 1, name, email, "Not a valid email address")); continue; }
      if (name.isEmpty()) { problems.add(row(i + 1, null, email, "Missing name")); continue; }
      if (name.length() > 120) { problems.add(row(i + 1, name.substring(0, 120), email, "Name is too long")); continue; }
      if (!seen.add(email)) { problems.add(row(i + 1, name, email, "Listed twice in this paste")); continue; }
      add.add(row(i + 1, name, email, null));
    }
    if (!add.isEmpty()) {
      var emails = add.stream().map(r -> (String) r.get("email")).toList();
      var known = new HashSet<String>();
      var placeholders = String.join(",", emails.stream().map(e -> "?").toList());
      db.queryForList("SELECT email, active FROM members WHERE email IN (" + placeholders + ")", emails.toArray())
          .forEach(r -> known.add((String) r.get("email")));
      var still = new ArrayList<Map<String, Object>>();
      for (var r : add) {
        if (known.contains(r.get("email"))) { r.put("note", "Already on the roster"); existing.add(r); }
        else still.add(r);
      }
      add = still;
    }
    return new Parsed(add, existing, problems);
  }

  @Transactional
  public Map<String, Object> run(UUID officer, ImportRequest request) {
    var parsed = parse(request.text());
    int added = 0;
    if (!request.dryRun()) {
      for (var r : parsed.add()) {
        String email = (String) r.get("email");
        if (db.update("INSERT INTO members(id, email, display_name) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING", UUID.randomUUID(), email, r.get("name")) == 1) {
          db.update("INSERT INTO roster_audit(id, actor_id, action, email) VALUES (?, ?, 'IMPORT', ?)", UUID.randomUUID(), officer, email);
          added++;
        }
      }
    }
    var result = new LinkedHashMap<String, Object>();
    result.put("dryRun", request.dryRun());
    result.put("toAdd", parsed.add());
    result.put("alreadyOnRoster", parsed.existing());
    result.put("problems", parsed.problems());
    result.put("added", added);
    return result;
  }
}
