package org.orgpoints.group;

import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;

/** "My month" (docs/product-plan.md §7). Only ever the signed-in member's own goals. */
@RestController
@RequestMapping("/api/me/goals")
public class GoalMonthController {
  private final MemberAccess access;
  private final GoalMonth months;

  public GoalMonthController(MemberAccess access, GoalMonth months) { this.access = access; this.months = months; }

  /** {@code month} like "2026-11". */
  @GetMapping("/month")
  Object month(@AuthenticationPrincipal OidcUser user, @RequestParam String month) {
    var member = access.require(user);
    YearMonth ym;
    try { ym = YearMonth.parse(month); } catch (DateTimeParseException e) {
      throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "INVALID_MONTH", "Give the month like 2026-11.");
    }
    return months.month(member.id(), ym);
  }
}
