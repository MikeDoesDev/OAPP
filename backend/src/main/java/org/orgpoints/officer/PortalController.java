package org.orgpoints.officer;

import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.orgpoints.platform.KeepSignedIn;
import org.orgpoints.platform.SignInDestination;

/** Serves the browser app. Every screen address returns the same app shell; data always comes from /api. */
@Controller
public class PortalController {

  /** /privacy is the public privacy notice: a static screen that loads no member data, so it needs no sign-in. */
  @GetMapping({"/", "/check-in/{token}", "/join/{token}", "/privacy"})
  String portal() {
    return "forward:/index.html";
  }

  /** Deep links and refreshes on any screen, e.g. /events/123. Mapped per section, so /api is never caught. */
  @GetMapping({
    "/progress", "/progress/**", "/events", "/events/**", "/attendance", "/attendance/**", "/group", "/group/**",
    "/members", "/members/**", "/me", "/me/**", "/officer", "/officer/**", "/more", "/more/**",
    "/bulletin", "/bulletin/**", "/polls", "/polls/**", "/docs", "/docs/**", "/notifications", "/notifications/**"
  })
  String screen() {
    return "forward:/index.html";
  }

  @GetMapping("/sign-in")
  String signIn(@RequestParam(required = false) String next, @RequestParam(required = false) String keep, HttpSession session) {
    session.setAttribute("checkInDestination", SignInDestination.safe(next));
    // "Keep me signed in on this device": on unless the sign-in screen says otherwise (keep=0).
    session.setAttribute(KeepSignedIn.CHOICE, !"0".equals(keep));
    return "redirect:/oauth2/authorization/google";
  }
}
