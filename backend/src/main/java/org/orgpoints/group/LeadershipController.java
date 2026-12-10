package org.orgpoints.group;
import java.util.*;import jakarta.validation.Valid;import jakarta.validation.constraints.*;import org.springframework.web.bind.annotation.*;import org.springframework.security.core.annotation.AuthenticationPrincipal;import org.springframework.security.oauth2.core.oidc.user.OidcUser;import org.springframework.jdbc.core.JdbcTemplate;import org.springframework.http.HttpStatus;import org.springframework.transaction.annotation.Transactional;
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
 private Map<String,Object> goal(UUID m,UUID id){var rows=db.queryForList("SELECT g.* FROM personal_goals g JOIN leadership_groups t ON t.id=g.group_id JOIN group_members x ON x.group_id=t.id AND x.semester_id=t.semester_id WHERE g.id=? AND x.member_id=?",id,m);if(rows.isEmpty())throw denied();var g=rows.getFirst();if(GoalService.onlyMe(g)&&!m.equals(g.get("member_id")))throw new ApiException(HttpStatus.NOT_FOUND,"GOAL_NOT_FOUND","This goal isn't available.");return g;}
 public record Group(@NotBlank @Size(max=80) String name){}
 public record Assignment(@NotNull UUID groupId,@NotNull UUID memberId){}
 @GetMapping("/{semester}/access") Object permissions(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester){return Map.of("manager",manager(member(u),semester));}
 @GetMapping("/{semester}/groups") Object groups(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester){officer(u,semester);return db.queryForList("SELECT g.id,g.name,m.member_id,p.display_name FROM leadership_groups g LEFT JOIN group_members m ON m.group_id=g.id LEFT JOIN members p ON p.id=m.member_id WHERE g.semester_id=? ORDER BY g.name,p.display_name",semester);}
 @GetMapping("/{semester}/roster") Object roster(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester){officer(u,semester);return db.queryForList("SELECT id,display_name FROM members WHERE active ORDER BY display_name");}
 @PostMapping("/{semester}/groups") Object create(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester,@Valid @RequestBody Group r){officer(u,semester);UUID id=UUID.randomUUID();db.update("INSERT INTO leadership_groups VALUES (?,?,?)",id,semester,r.name().trim());return Map.of("id",id);}
 @PostMapping("/{semester}/assign") Object assign(@AuthenticationPrincipal OidcUser u,@PathVariable UUID semester,@Valid @RequestBody Assignment r){
  placements.assign(member(u),semester,r.memberId(),r.groupId());
  return Map.of("status","ASSIGNED");
 }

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
