package org.orgpoints.finance;

import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;

/** Reimbursements: members ask (and keep a saved payout method); finance reviewers decide and mark paid. */
@RestController
@RequestMapping("/api")
public class ReimbursementController {
  private final Reimbursements reimbursements;
  private final Payouts payouts;
  private final MemberAccess access;

  public ReimbursementController(Reimbursements reimbursements, Payouts payouts, MemberAccess access) {
    this.reimbursements = reimbursements;
    this.payouts = payouts;
    this.access = access;
  }

  public record PayoutInput(@NotBlank @Pattern(regexp = "VENMO|ZELLE") String method, @NotBlank @Size(max = 254) String handle) {}

  @GetMapping("/me/payout")
  Object payout(@AuthenticationPrincipal OidcUser user) {
    var saved = payouts.saved(access.require(user).id());
    return saved == null ? Map.of() : saved;
  }

  @PutMapping("/me/payout")
  Object savePayout(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody PayoutInput in) {
    return Map.of("method", in.method(), "handle", payouts.save(access.require(user).id(), in.method(), in.handle()));
  }

  @DeleteMapping("/me/payout")
  Object forgetPayout(@AuthenticationPrincipal OidcUser user) {
    payouts.forget(access.require(user).id());
    return Map.of();
  }

  @PostMapping("/me/reimbursements")
  Object submit(@AuthenticationPrincipal OidcUser user, @Valid @RequestBody Reimbursements.NewRequest r) {
    return Map.of("id", reimbursements.submit(access.require(user).id(), r));
  }

  @GetMapping("/me/reimbursements")
  Object mine(@AuthenticationPrincipal OidcUser user) {
    return reimbursements.mine(access.require(user).id());
  }

  @PostMapping("/me/reimbursements/{id}/withdraw")
  Object withdraw(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    reimbursements.withdraw(access.require(user).id(), id);
    return Map.of("status", "WITHDRAWN");
  }

  @PostMapping("/me/reimbursements/{id}/receipt")
  Object receipt(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestParam("receipt") MultipartFile receipt) throws java.io.IOException {
    UUID member = access.require(user).id();
    if (receipt.getSize() > PhotoProcessor.MAX_INPUT_BYTES) throw new ApiException(HttpStatus.BAD_REQUEST, "PHOTO", "Use a photo up to 20 MB.");
    reimbursements.attachReceipt(member, id, receipt.getBytes());
    return Map.of("status", "SAVED");
  }

  /** The member who asked, or a finance reviewer (checked in Reimbursements.receipt). */
  @GetMapping("/reimbursements/{id}/receipt")
  ResponseEntity<byte[]> viewReceipt(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    byte[] stored = reimbursements.receipt(access.require(user), id);
    return ResponseEntity.ok()
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff")
        .contentType(PhotoProcessor.contentType(stored))
        .body(stored);
  }

  /** Reading the queue shows payment details, so it needs the finance switch, the same as deciding. */
  @GetMapping("/finance/reimbursements")
  Object queue(@AuthenticationPrincipal OidcUser user) {
    access.finance(user);
    return reimbursements.queue();
  }

  /** The Treasurer's spreadsheet: same finance switch as the queue; never payout handles or receipts. */
  @GetMapping("/officer/reimbursements.csv")
  ResponseEntity<byte[]> export(@AuthenticationPrincipal OidcUser user, @RequestParam(required = false) LocalDate from,
      @RequestParam(required = false) LocalDate to) {
    return reimbursements.export(access.finance(user), from, to).download();
  }

  @PostMapping("/finance/reimbursements/{id}/decide")
  Object decide(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody Reimbursements.Decision d) {
    reimbursements.decide(access.finance(user), id, d);
    return Map.of("status", d.approve() ? "APPROVED" : "DENIED");
  }

  @PostMapping("/finance/reimbursements/{id}/paid")
  Object paid(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @Valid @RequestBody Reimbursements.Payment p) {
    reimbursements.markPaid(access.finance(user), id, p);
    return Map.of("status", "PAID");
  }
}
