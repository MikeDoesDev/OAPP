package org.orgpoints.members;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.orgpoints.officer.OfficerRoleGuard;
import org.orgpoints.officer.Positions;
import org.orgpoints.officer.Responsibilities;
import org.orgpoints.platform.ApiException;
@Service
public class MemberAccess {
 private final JdbcTemplate db;
 public MemberAccess(JdbcTemplate db) { this.db=db; }
 public record Member(UUID id,String displayName,String role) {}
 @Transactional
 public Member require(OidcUser user) {
  if(user==null || !Boolean.TRUE.equals(user.getEmailVerified()) || user.getEmail()==null)
   throw new ApiException(HttpStatus.FORBIDDEN,"MEMBERSHIP_REQUIRED","An approved verified account is required.");
  String email=user.getEmail().trim().toLowerCase(Locale.ROOT);
  // Lock roster row before first account linking; clients cannot assign their role.
  var rows=db.queryForList("SELECT * FROM members WHERE google_subject=? OR (google_subject IS NULL AND email=?) FOR UPDATE",user.getSubject(),email);
  // Alumni keep signing in (D6d); AlumniGate limits what they can reach.
  if(rows.size()!=1 || !(Boolean.TRUE.equals(rows.getFirst().get("active")) || rows.getFirst().get("alumni_since")!=null))
   throw new ApiException(HttpStatus.FORBIDDEN,"MEMBERSHIP_REQUIRED","Your account is not on the active roster. Contact an officer.");
  var row=rows.getFirst();
  if(row.get("google_subject")==null) db.update("UPDATE members SET google_subject=? WHERE id=?",user.getSubject(),row.get("id"));
  return new Member((UUID)row.get("id"),(String)row.get("display_name"),(String)row.get("role"));
 }
 @Transactional
 public Member officer(OidcUser user) {
  // Lock before require() takes a member row lock, including when an outer transaction wraps both
  // authentication and a role write. Never invert this ordering in appointment/roster writers.
  OfficerRoleGuard.lock(db);
  var member=require(user);
  if(!member.role().equals("officer")) throw new ApiException(HttpStatus.FORBIDDEN,"FORBIDDEN","Officer access is required.");
  return member;
 }
 /** An officer who may do Admin-only things: an Admin, or any officer while nobody is Admin yet (see Positions). */
 @Transactional
 public Member admin(OidcUser user) {
  var member=officer(user);
  Positions.requireAdmin(db,member);
  return member;
 }
 /** An officer whose positions include this switch (see Positions.PERMISSIONS). {@code what} finishes "Your position doesn't include …". */
 @Transactional
 public Member can(OidcUser user,String permission,String what) {
  var member=officer(user);
  Positions.requirePermission(db,member,permission,what);
  return member;
 }
 /** An officer allowed to change this event (by its category). */
 @Transactional
 public Member event(OidcUser user,UUID event) {
  var member=officer(user);
  Positions.requireEvent(db,member,event);
  return member;
 }
 /** An officer allowed to run events in this category. */
 @Transactional
 public Member eventCategory(OidcUser user,String category) {
  var member=officer(user);
  Positions.requireEventCategory(db,member,category);
  return member;
 }
 public void checkEventCategory(Member member,String category){Positions.requireEventCategory(db,member,category);}
 public void checkPointRequest(Member member,UUID request){Positions.requirePointRequest(db,member,request);}
 public void checkAbsence(Member member,UUID request){Positions.requireAbsence(db,member,request);}
 public void checkAttendanceEvent(Member member,UUID attendance){Positions.requireAttendanceEvent(db,member,attendance);}
 /** Who is signed in, with their positions and whether they can use Admin-only tools. */
 public Map<String,Object> me(OidcUser user) {
  var member=require(user);
  var identity=db.queryForMap("SELECT display_name,photo_revision FROM member_public_identity WHERE id=?",member.id());
  var titles=db.queryForList("SELECT p.key FROM member_positions mp JOIN positions p ON p.key=mp.position_key WHERE mp.member_id=? ORDER BY p.sort",String.class,member.id());
  var out=new LinkedHashMap<String,Object>();
  out.put("id",member.id());out.put("displayName",identity.get("display_name"));out.put("role",member.role());
  out.put("photoRevision",identity.get("photo_revision"));
  out.put("positions",titles);out.put("canAdmin",Positions.canAdmin(db,member));out.put("adminExists",Positions.adminExists(db));
  out.put("permissions",Positions.PERMISSIONS.stream().filter(Positions.permissions(db,member)::contains).toList());
  // Scoped roles (D1): head_cca, cca, gd_marketing, gd_logistics. They never make someone an officer.
  out.put("alumnus",Alumni.isAlumnus(db,member.id()));
  // Accountability buddies (T27): whether the setting lets this member take part; otherwise Me shows "Coming soon".
  out.put("buddies",org.orgpoints.buddies.Buddies.available(db,member.id()));
  out.put("responsibilities",db.queryForList("SELECT role FROM responsibilities WHERE member_id=? AND revoked_at IS NULL AND ends_on>=(now() AT TIME ZONE 'America/Chicago')::date ORDER BY role",String.class,member.id()));
  return out;
 }
 /** Recording Gladiator Dash: an officer whose positions include it, or a member with the GD role (D1b). */
 @Transactional
 public Member gd(OidcUser user) {
  var member=require(user);
  if("officer".equals(member.role())&&Positions.permissions(db,member).contains("gd"))return member;
  if(Responsibilities.holdsAny(db,member.id(),Responsibilities.GD))return member;
  if("officer".equals(member.role()))throw Positions.notInPosition("Gladiator Dash");
  throw new ApiException(HttpStatus.FORBIDDEN,"FORBIDDEN","Recording Gladiator Dash needs the GD role.");
 }
 /** Reviewing reimbursements: an officer whose positions include finance (Treasurer by default, every Admin). */
 @Transactional
 public Member finance(OidcUser user) {
  return can(user,"finance","reimbursements");
 }
 /** Reading Gladiator Dash lists: any officer, or a member with the GD role. */
 public Member gdReader(OidcUser user) {
  var member=require(user);
  if("officer".equals(member.role())||Responsibilities.holdsAny(db,member.id(),Responsibilities.GD))return member;
  throw new ApiException(HttpStatus.FORBIDDEN,"FORBIDDEN","Officer access is required.");
 }
}
