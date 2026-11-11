package org.orgpoints;
import jakarta.servlet.http.HttpSession;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
@Controller
public class PortalController {
 @GetMapping({"/","/check-in/{token}","/join/{token}"}) String portal() { return "forward:/index.html"; }
 @GetMapping("/sign-in") String signIn(@RequestParam(required=false) String next,HttpSession session) {
  session.setAttribute("checkInDestination",SignInDestination.safe(next));
  return "redirect:/oauth2/authorization/google";
 }
}
