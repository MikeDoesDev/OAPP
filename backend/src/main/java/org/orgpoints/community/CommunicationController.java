package org.orgpoints.community;

import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.orgpoints.members.MemberAccess;

/** Every read and write requires current active roster membership; creation/moderation also requires officer. */
@RestController
@RequestMapping("/api/community")
public class CommunicationController {
  private final MemberAccess access;
  private final CommunicationService service;
  public CommunicationController(MemberAccess access, CommunicationService service) {
    this.access = access;
    this.service = service;
  }
  public record TextInput(String body) {}
  public record Reason(String reason) {}
  public record Reaction(String reaction) {}
  public record Vote(UUID optionId) {}
  private static final Map<String,String> SAVED = Map.of("status", "SAVED");

  @GetMapping("/summary")
  public Object summary(@AuthenticationPrincipal OidcUser user) { return service.summary(access.require(user)); }
  @GetMapping("/posts")
  public Object posts(@AuthenticationPrincipal OidcUser user, @RequestParam(defaultValue="0") int offset) { return service.posts(access.require(user), offset); }
  @GetMapping("/posts/{id}/replies")
  public Object replies(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestParam(defaultValue="0") int offset) {
    access.require(user); return service.replies(id, offset);
  }
  @PostMapping("/posts")
  public Object createPost(@AuthenticationPrincipal OidcUser user, @RequestBody CommunicationService.PostInput input) {
    return Map.of("id", service.savePost(access.can(user, "posts", "bulletin posts, polls and documents"), null, input));
  }
  @PostMapping("/posts/{id}")
  public Object updatePost(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody CommunicationService.PostInput input) {
    return Map.of("id", service.savePost(access.can(user, "posts", "bulletin posts, polls and documents"), id, input));
  }
  @PostMapping("/posts/{id}/remove")
  public Object removePost(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Reason input) {
    service.removePost(access.can(user, "posts", "bulletin posts, polls and documents"), id, input.reason()); return SAVED;
  }
  @PostMapping("/posts/{id}/read")
  public Object read(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    service.readPost(access.require(user), id); return SAVED;
  }
  @PostMapping("/posts/{id}/reaction")
  public Object react(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Reaction input) {
    service.react(access.require(user), id, input.reaction()); return SAVED;
  }
  @PostMapping("/posts/{id}/replies")
  public Object reply(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody TextInput input) {
    return Map.of("id", service.reply(access.require(user), id, input.body()));
  }
  @PostMapping("/replies/{id}/remove")
  public Object removeReply(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Reason input) {
    service.removeReply(access.require(user), id, input.reason()); return SAVED;
  }
  @GetMapping("/polls")
  public Object polls(@AuthenticationPrincipal OidcUser user, @RequestParam(defaultValue="0") int offset) { return service.polls(access.require(user), offset); }
  @PostMapping("/polls")
  public Object createPoll(@AuthenticationPrincipal OidcUser user, @RequestBody CommunicationService.PollInput input) {
    return Map.of("id", service.createPoll(access.can(user, "posts", "bulletin posts, polls and documents"), input));
  }
  @PostMapping("/polls/{id}/vote")
  public Object vote(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Vote input) {
    service.vote(access.require(user), id, input.optionId()); return SAVED;
  }
  @GetMapping("/documents")
  public Object documents(@AuthenticationPrincipal OidcUser user, @RequestParam(defaultValue="") String search) {
    return service.documents(search, "officer".equals(access.require(user).role()));
  }
  @PostMapping("/documents/{id}/report")
  public Object reportDocument(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody CommunicationService.ReportInput input) {
    service.reportDocument(access.require(user), id, input); return SAVED;
  }
  @PostMapping("/documents/{id}/reports/resolve")
  public Object resolveReports(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id) {
    return Map.of("resolved", service.resolveReports(access.can(user, "posts", "bulletin posts, polls and documents"), id));
  }
  @PostMapping("/documents")
  public Object createDocument(@AuthenticationPrincipal OidcUser user, @RequestBody CommunicationService.DocumentInput input) {
    return Map.of("id", service.saveDocument(access.can(user, "posts", "bulletin posts, polls and documents"), null, input));
  }
  @PostMapping("/documents/{id}")
  public Object updateDocument(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody CommunicationService.DocumentInput input) {
    return Map.of("id", service.saveDocument(access.can(user, "posts", "bulletin posts, polls and documents"), id, input));
  }
  @PostMapping("/documents/{id}/remove")
  public Object removeDocument(@AuthenticationPrincipal OidcUser user, @PathVariable UUID id, @RequestBody Reason input) {
    service.removeDocument(access.can(user, "posts", "bulletin posts, polls and documents"), id, input.reason()); return SAVED;
  }
}
