package org.orgpoints;

import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

/** Serves the browser app. Every screen address returns the same app shell; data always comes from /api. */
@Controller
public class PortalController {

  @GetMapping({"/", "/check-in/{token}", "/join/{token}"})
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
  String signIn(@RequestParam(required = false) String next, HttpSession session) {
    session.setAttribute("checkInDestination", SignInDestination.safe(next));
    return "redirect:/oauth2/authorization/google";
  }
}
