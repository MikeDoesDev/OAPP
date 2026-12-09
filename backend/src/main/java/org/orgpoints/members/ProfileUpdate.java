package org.orgpoints.members;

import com.fasterxml.jackson.annotation.JsonSetter;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

/** The flat profile POST. Legacy fields are replaced. Identity fields are edited only when supplied. */
public final class ProfileUpdate {
  @Valid @JsonUnwrapped public ProfileService.ProfileInput profile;

  // Setters run for explicit JSON null. An omitted key never enters the map.
  private final Map<String, String> edits = new HashMap<>();
  private static final Pattern WORD = Pattern.compile("(?U)\\S+");
  private static final Pattern OUTER_SPACE = Pattern.compile("(?U)^\\s+|\\s+$");
  private static final Set<String> STATUS_KINDS = Set.of("ACTIVE", "AWAY", "CUSTOM");

  boolean editsIdentity() {
    return !edits.isEmpty();
  }

  private static String value(JsonNode field, String label, int maxLength) {
    if (field == null || field.isNull()) return null;
    if (!field.isString()) throw ProfileService.bad(label + " must be text.");
    String text = OUTER_SPACE.matcher(field.stringValue()).replaceAll("");
    if (text.isEmpty()) return null;
    if (text.indexOf('\0') >= 0) throw ProfileService.bad(label + " contains an invalid character.");
    if (text.codePointCount(0, text.length()) > maxLength) {
      throw ProfileService.bad(label + " must be at most " + maxLength + " characters.");
    }
    return text;
  }

  @JsonSetter("preferredName")
  void setPreferredName(JsonNode input) {
    String name = value(input, "Preferred name", 160);
    if (name != null && name.codePoints().anyMatch(Character::isISOControl)) {
      throw ProfileService.bad("Preferred name contains a control character.");
    }
    edits.put("preferred_name", name);
  }

  @JsonSetter("bio")
  void setBio(JsonNode input) {
    edits.put("bio", value(input, "Bio", Integer.MAX_VALUE));
  }

  @JsonSetter("statusKind")
  void setStatusKind(JsonNode input) {
    String kind = value(input, "Status", 6);
    if (kind != null && !STATUS_KINDS.contains(kind)) {
      throw ProfileService.bad("Choose Active, Away or Custom.");
    }
    edits.put("status_kind", kind);
  }

  @JsonSetter("statusText")
  void setStatusText(JsonNode input) {
    edits.put("status_text", value(input, "Custom status", 120));
  }

  @JsonSetter("pronouns")
  void setPronouns(JsonNode input) {
    String pronouns = value(input, "Pronouns", 40);
    if (pronouns != null && pronouns.codePoints().anyMatch(Character::isISOControl)) {
      throw ProfileService.bad("Pronouns contain a control character.");
    }
    edits.put("pronouns", pronouns);
  }

  @JsonSetter("accent")
  void setAccent(JsonNode input) {
    String accent = value(input, "Color", 20);
    if (accent != null && !ProfileAccents.KEYS.contains(accent)) throw ProfileService.bad("Choose one of the profile colors.");
    edits.put("accent", accent);
  }

  @JsonSetter("personalEmail")
  void setPersonalEmail(JsonNode input) {
    edits.put("personal_email", value(input, "Personal email", 254));
  }

  @JsonSetter("schoolWorkEmail")
  void setSchoolWorkEmail(JsonNode input) {
    edits.put("school_work_email", value(input, "School/work email", 254));
  }

  @Email public String getPersonalEmail() { return edits.get("personal_email"); }
  @Email public String getSchoolWorkEmail() { return edits.get("school_work_email"); }

  record Identity(String preferredName, String bio, String statusKind, String statusText,
                  String personalEmail, String schoolWorkEmail, String pronouns, String accent) {}

  Identity applyTo(Map<String, Object> current) {
    String about = edits.getOrDefault("bio", (String) current.get("bio"));
    if (about != null && WORD.matcher(about).results().limit(151).count() > 150) {
      throw ProfileService.bad("Use at most 150 words in your bio.");
    }
    String kind = edits.getOrDefault("status_kind", (String) current.get("status_kind"));
    String previousText = "CUSTOM".equals(kind) ? (String) current.get("status_text") : null;
    String text = edits.getOrDefault("status_text", previousText);
    if ("CUSTOM".equals(kind) && text == null) throw ProfileService.bad("Enter a short custom status.");
    if (!"CUSTOM".equals(kind) && text != null) throw ProfileService.bad("Choose Custom to enter status text.");
    return new Identity(edits.getOrDefault("preferred_name", (String) current.get("preferred_name")),
        about, kind, text, edits.getOrDefault("personal_email", (String) current.get("personal_email")),
        edits.getOrDefault("school_work_email", (String) current.get("school_work_email")),
        edits.getOrDefault("pronouns", (String) current.get("pronouns")),
        edits.getOrDefault("accent", (String) current.get("accent")));
  }
}
