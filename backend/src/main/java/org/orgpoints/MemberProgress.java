package org.orgpoints;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * A member's whole standing for a semester: category points with pace, the Gladiator Dash checklist, and Semi
 * eligibility. The same answer is shown to the member (My progress) and to officers (member page), so officers
 * always see exactly the numbers a member sees.
 *
 * <p>Eligibility is computed only when officers have set the policy (Settings.GD_ELIGIBILITY). Until then the
 * status is POLICY_NOT_CONFIGURED and nothing is inferred.
 */
@Service
public class MemberProgress {
  private final AttendanceService attendance;
  private final GladiatorDash gladiatorDash;
  private final Settings settings;

  public MemberProgress(AttendanceService attendance, GladiatorDash gladiatorDash, Settings settings) {
    this.attendance = attendance;
    this.gladiatorDash = gladiatorDash;
    this.settings = settings;
  }

  public Map<String, Object> of(UUID member, UUID semester) {
    var result = new LinkedHashMap<>(attendance.progress(member, semester));
    var gd = gladiatorDash.status(member, semester);
    result.put("gd", gd);
    @SuppressWarnings("unchecked")
    var categories = (Map<String, PacePolicy.Standing>) result.get("categories");
    boolean categoriesComplete = categories.values().stream().allMatch(s -> s.remaining() == 0);
    result.put("eligibility", eligibility(settings.get(Settings.GD_ELIGIBILITY), categoriesComplete, Boolean.TRUE.equals(gd.get("complete"))));
    result.put("eligibilityRequiresGd", settings.get(Settings.GD_ELIGIBILITY).equals("REQUIRED"));
    return result;
  }

  /** POLICY_NOT_CONFIGURED until officers decide whether Gladiator Dash counts; then ELIGIBLE or NOT_YET. */
  static String eligibility(String policy, boolean categoriesComplete, boolean gdComplete) {
    switch (policy) {
      case "REQUIRED":
        return categoriesComplete && gdComplete ? "ELIGIBLE" : "NOT_YET";
      case "NOT_REQUIRED":
        return categoriesComplete ? "ELIGIBLE" : "NOT_YET";
      default:
        return "POLICY_NOT_CONFIGURED";
    }
  }
}
