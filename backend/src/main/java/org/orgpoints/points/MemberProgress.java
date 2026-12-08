package org.orgpoints.points;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Service;

/**
 * A member's standing for a semester: category points with pace, and the Gladiator Dash checklist. The same answer
 * is shown to the member (My progress) and to officers (member page), so officers see exactly what a member sees.
 *
 * <p>Point requirements for restricted events such as Semi are per event (EventRequirements), not part of this.
 */
@Service
public class MemberProgress {
  private final AttendanceService attendance;
  private final GladiatorDash gladiatorDash;

  public MemberProgress(AttendanceService attendance, GladiatorDash gladiatorDash) {
    this.attendance = attendance;
    this.gladiatorDash = gladiatorDash;
  }

  public Map<String, Object> of(UUID member, UUID semester) {
    var result = new LinkedHashMap<>(attendance.progress(member, semester));
    result.remove("eligibility");
    result.put("gd", gladiatorDash.status(member, semester));
    return result;
  }
}
