package org.orgpoints.group;
import java.util.*;import java.time.*;import jakarta.validation.Valid;import jakarta.validation.constraints.*;import org.springframework.web.bind.annotation.*;import org.springframework.security.core.annotation.AuthenticationPrincipal;import org.springframework.security.oauth2.core.oidc.user.OidcUser;import org.springframework.jdbc.core.JdbcTemplate;import org.springframework.http.HttpStatus;import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Positions;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.PhotoProcessor;
@RestController @RequestMapping("/api/leadership")
public class LeadershipController{
 private final JdbcTemplate db;private final MemberAccess access;private final PhotoProcessor photos;
 private final PlacementService placements;
 public LeadershipController(JdbcTemplate db,MemberAccess access,PhotoProcessor photos,PlacementService placements){this.db=db;this.access=access;this.photos=photos;this.placements=placements;}
 private ApiException denied(){return new ApiException(HttpStatus.FORBIDDEN,"GROUP_ACCESS","This content is restricted to your group.");}
 private UUID member(OidcUser u){return access.require(u).id();}
 private boolean manager(UUID m,UUID s){return Positions.leadsChallenges(db,m,s);}
 private UUID officer(OidcUser u,UUID s){UUID m=member(u);if(!manager(m,s))throw denied();return m;}
 private UUID group(UUID m,UUID s){var rows=db.queryForList("SELECT group_id FROM group_members WHERE member_id=? AND semester_id=?",m,s);if(rows.isEmpty())throw denied();return (UUID)rows.getFirst().get("group_id");}
 private Map<String,Object> goal(UUID m,UUID id){var rows=db.queryForList("SELECT g.* FROM personal_goals g JOIN leadership_groups t ON t.id=g.group_id JOIN group_members x ON x.group_id=t.id AND x.semester_id=t.semester_id WHERE g.id=? AND x.member_id=?",id,m);if(rows.isEmpty())throw denied();var g=rows.getFirst();if(GoalService.onlyMe(g)&&!m.equals(g.get("member_id")))throw new ApiException(HttpStatus.NOT_FOUND,"GOAL_NOT_FOUND","This goal isn't available.");return g;}
 public record Group(@NotBlank @Size(max=80) String name){}
 public record Assignment(@NotNull UUID groupId,@NotNull UUID memberId){}
 public record Goal(@NotBlank @Size(max=160) String title,@Min(1) @Max(1000000) int target,@NotNull LocalDate dueOn){}
 public record Update(@Min(0) @Max(1000000) int progress,@NotBlank @Size(max=1000) String note){}
 public record Comment(@NotBlank @Size(max=1000) String body){}
 @GetMapping("/{semester}/access") Object permissions(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester){return Map.of("manager",manager(member(u),semester));}
 @GetMapping("/{semester}/groups") Object groups(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester){officer(u,semester);return db.queryForList("SELECT g.id,g.name,m.member_id,p.display_name FROM leadership_groups g LEFT JOIN group_members m ON m.group_id=g.id LEFT JOIN members p ON p.id=m.member_id WHERE g.semester_id=? ORDER BY g.name,p.display_name",semester);}
 @GetMapping("/{semester}/roster") Object roster(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester){officer(u,semester);return db.queryForList("SELECT id,display_name FROM members WHERE active ORDER BY display_name");}
 @PostMapping("/{semester}/groups") Object create(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester,@Valid @RequestBody Group r){officer(u,semester);UUID id=UUID.randomUUID();db.update("INSERT INTO leadership_groups VALUES (?,?,?)",id,semester,r.name().trim());return Map.of("id",id);}
 @PostMapping("/{semester}/assign") Object assign(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester,@Valid @RequestBody Assignment r){
  placements.assign(member(u),semester,r.memberId(),r.groupId());
  return Map.of("status","ASSIGNED");
 }
 @GetMapping("/{semester}/my-group") Object mine(@AuthenticationPrincipal OidcUser user,@PathVariable UUID semester) {
  UUID member = member(user);
  var groups = db.queryForList("""
      SELECT g.id,g.name FROM leadership_groups g JOIN group_members x ON x.group_id=g.id
      WHERE x.member_id=? AND x.semester_id=?""", member, semester);
  if (groups.isEmpty()) return Map.of("assigned",false);
  UUID group = (UUID) groups.getFirst().get("id");
  return Map.of("assigned",true,"group",groups.getFirst(),"memberId",member,
      "members",db.queryForList("""
          SELECT p.display_name FROM member_public_identity p JOIN group_members x ON x.member_id=p.id
          WHERE x.group_id=?""", group),
      "goals",db.queryForList("""
          SELECT g.*,m.display_name FROM personal_goals g JOIN member_public_identity m ON m.id=g.member_id
          WHERE g.group_id=? AND (g.visibility='GROUP' OR g.member_id=?) ORDER BY due_on DESC""", group, member),
      "updates",db.queryForList("""
          SELECT x.*,m.display_name,g.title FROM goal_updates x JOIN personal_goals g ON g.id=x.goal_id
          JOIN member_public_identity m ON m.id=x.member_id WHERE g.group_id=? AND g.visibility='GROUP' ORDER BY x.created_at DESC LIMIT 100""", group));
 }
 @PostMapping("/{semester}/goals") Object createGoal(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester,@Valid @RequestBody Goal r){UUID m=member(u),g=group(m,semester),id=UUID.randomUUID();db.update("INSERT INTO personal_goals(id,group_id,member_id,title,target,due_on) VALUES (?,?,?,?,?,?)",id,g,m,r.title().trim(),r.target(),r.dueOn());return Map.of("id",id);}
 @PostMapping("/goals/{id}/progress") @Transactional public Object progress(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id,@Valid @RequestBody Update r){UUID m=member(u);var g=goal(m,id);if(!m.equals(g.get("member_id")))throw denied();db.update("UPDATE personal_goals SET progress=? WHERE id=?",r.progress(),id);db.update("INSERT INTO goal_updates(id,goal_id,member_id,body) VALUES (?,?,?,?)",UUID.randomUUID(),id,m,"Progress "+r.progress()+": "+r.note());return Map.of("status","SAVED");}
 @PostMapping("/goals/{id}/comments") public Object comment(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id,@Valid @RequestBody Comment r){UUID m=member(u);goal(m,id);db.update("INSERT INTO goal_updates(id,goal_id,member_id,body) VALUES (?,?,?,?)",UUID.randomUUID(),id,m,r.body().trim());return Map.of("status","SAVED");}

 @GetMapping("/goals/{id}/photos") public Object photos(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id){goal(member(u),id);return db.queryForList("SELECT id,member_id,created_at FROM goal_photos WHERE goal_id=? ORDER BY created_at DESC",id);}
 @PostMapping("/goals/{id}/photos") Object upload(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id,@RequestParam("photo") org.springframework.web.multipart.MultipartFile photo) throws java.io.IOException {
  UUID m=member(u);var g=goal(m,id);if(!m.equals(g.get("member_id")))throw denied();
  if(photo.getSize()>PhotoProcessor.MAX_INPUT_BYTES)throw new ApiException(HttpStatus.BAD_REQUEST,"PHOTO","Use a photo up to 20 MB.");
  byte[] png=photos.normalize(photo.getBytes());
  if(db.queryForObject("SELECT count(*) FROM goal_photos WHERE goal_id=?",Integer.class,id)>=10)throw new ApiException(HttpStatus.CONFLICT,"PHOTO","Limit of ten photos per goal.");
  UUID photoId=UUID.randomUUID();db.update("INSERT INTO goal_photos(id,goal_id,member_id,image) VALUES (?,?,?,?)",photoId,id,m,png);return Map.of("id",photoId);
 }
 @GetMapping("/photos/{id}") org.springframework.http.ResponseEntity<byte[]> photo(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id){UUID m=member(u);var rows=db.queryForList("SELECT goal_id FROM goal_photos WHERE id=?",id);if(rows.isEmpty())throw denied();goal(m,(UUID)rows.getFirst().get("goal_id"));byte[] bytes=db.queryForObject("SELECT image FROM goal_photos WHERE id=?",byte[].class,id);return org.springframework.http.ResponseEntity.ok().header("Cache-Control","no-store").header("X-Content-Type-Options","nosniff").contentType(PhotoProcessor.contentType(bytes)).body(bytes);}
 @PostMapping("/photos/{id}/delete") Object deletePhoto(@AuthenticationPrincipal OidcUser u,@PathVariable UUID id){UUID m=member(u);if(db.update("DELETE FROM goal_photos WHERE id=? AND member_id=?",id,m)!=1)throw denied();return Map.of("status","DELETED");}
}
