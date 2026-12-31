package org.orgpoints.roster;
import java.util.*;
import java.time.*;
import java.security.SecureRandom;
import java.sql.Timestamp;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.orgpoints.events.EventService;
import org.orgpoints.officer.OfficerRoleGuard;
import org.orgpoints.platform.ApiException;
@Service
public class RosterService {
 /** Personal invitations last 14 days (docs/decisions.md D3a); group links run to the end date an officer picks, at most this long. */
 static final Duration PERSONAL_LIFETIME=Duration.ofDays(14), GROUP_MAX_LIFETIME=Duration.ofDays(180);
 private static final ZoneId CENTRAL=ZoneId.of("America/Chicago");
 private final JdbcTemplate db; private final Clock clock; private final InviteLinks links;
 @Autowired public RosterService(JdbcTemplate db,Clock clock,InviteLinks links){this.db=db;this.clock=clock;this.links=links;}
 public RosterService(JdbcTemplate db,Clock clock){this(db,clock,new InviteLinks(db,"",""));}
 private ApiException fail(String message){return new ApiException(HttpStatus.CONFLICT,"ROSTER_ERROR",message);}
 private void audit(UUID actor,String action,String email){db.update("INSERT INTO roster_audit(id,actor_id,action,email) VALUES (?,?,?,?)",UUID.randomUUID(),actor,action,email);}
 public Object list(){return db.queryForList("SELECT id,email,display_name,role,active FROM members ORDER BY display_name");}
 public Object requests(){return db.queryForList("SELECT id,email,display_name,status,created_at FROM join_requests WHERE status='pending' ORDER BY created_at");}

 /** Every invitation's state, for any officer. Never includes a link: copying one is a separate, roster-only call. */
 public Object invites(){
  return db.queryForList("""
    SELECT i.id,i.email,i.expires_at,i.max_uses,i.uses,i.revoked,i.link_kind,i.created_at,m.display_name AS created_by_name,
      CASE WHEN i.email IS NULL THEN 'group' ELSE 'personal' END AS kind,
      (SELECT count(*) FROM join_requests j WHERE j.invitation_id=i.id AND j.status='pending') AS pending,
      CASE WHEN i.revoked THEN 'revoked' WHEN i.expires_at<=? THEN 'expired' WHEN i.uses>=i.max_uses THEN 'exhausted' ELSE 'active' END AS state
    FROM invitations i LEFT JOIN members m ON m.id=i.created_by
    ORDER BY i.created_at DESC LIMIT 100""",Timestamp.from(clock.instant()));
 }

 @Transactional public Object deactivate(UUID actor,UUID id){OfficerRoleGuard.require(db,actor);var rows=db.queryForList("SELECT email,role FROM members WHERE id=? FOR UPDATE",id);if(rows.isEmpty())throw fail("Member not found.");var row=rows.getFirst();if(row.get("role").equals("officer"))throw fail("Revoke officer access in Officer Portal > Roles before deactivating this member.");db.update("UPDATE members SET active=FALSE WHERE id=?",id);audit(actor,"DEACTIVATE",row.get("email").toString());return Map.of("status","INACTIVE");}
 @Transactional public Object add(UUID actor,String email,String name){email=email.trim().toLowerCase(Locale.ROOT);if(db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?) ON CONFLICT(email) DO NOTHING",UUID.randomUUID(),email,name.trim())==0)throw fail("This email already exists on the roster. Its access was not changed.");audit(actor,"ADD",email);return Map.of("status","ADDED");}

 /** Older callers give a number of days; it only sets a group link's end. Personal invitations always last 14 days. */
 @Transactional public Object invite(UUID actor,String email,int days,int limit){return invite(actor,email,null,days,limit);}

 /**
  * A new invitation with a signed link. A personal one (email given) is single use, approved automatically and lasts
  * 14 days. A group link runs to the end of {@code endsOn} (Central Time) and its limit counts approved members.
  */
 @Transactional public Object invite(UUID actor,String email,LocalDate endsOn,Integer days,int limit){return invite(actor,email,endsOn,days,limit,false);}

 /** {@code asAlumnus}: a personal invitation that brings someone in as an alumnus (the existing alumni list, D6e). */
 @Transactional public Object invite(UUID actor,String email,LocalDate endsOn,Integer days,int limit,boolean asAlumnus){
  String target=email==null||email.isBlank()?null:email.trim().toLowerCase(Locale.ROOT);
  Instant now=clock.instant(), expires;
  if(target!=null) expires=now.plus(PERSONAL_LIFETIME);
  else if(endsOn!=null) expires=endsOn.plusDays(1).atStartOfDay(CENTRAL).toInstant();
  else expires=now.plus(Duration.ofDays(days==null?14:days));
  if(!expires.isAfter(now))throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_END","Pick an end date after today.");
  if(expires.isAfter(now.plus(GROUP_MAX_LIFETIME).plus(Duration.ofDays(1))))throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_END","A group link can run for at most 180 days.");
  if(asAlumnus&&target==null)throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY,"INVALID_INVITE","Alumni are invited one at a time, by email.");
  UUID id=UUID.randomUUID();
  db.update("INSERT INTO invitations(id,token_hash,email,expires_at,max_uses,pending_cap,created_by,link_kind,version,as_alumnus) VALUES (?,?,?,?,?,?,?,'signed',1,?)",
    id,unusableHash(),target,Timestamp.from(expires),target==null?limit:1,Math.max(50,limit),actor,asAlumnus); // as many can wait as the link lets in, so a full meeting can use it at once
  audit(actor,"INVITE",target==null?"group":target);
  String token=links.token(id,1);
  return Map.of("id",id,"token",token,"path","/join/"+token);
 }

 /** The invitation's current link, for roster officers to copy again. Legacy links were shown once and can only be replaced. */
 @Transactional public Object link(UUID actor,UUID id){
  var i=invitation(id,false);
  if("legacy".equals(i.get("link_kind")))throw new ApiException(HttpStatus.CONFLICT,"LEGACY_LINK","This link was shown once, when it was made, and can't be shown again. Replace it to get a link you can copy any time.");
  requireActive(i);
  audit(actor,"COPY_INVITE_LINK",i.get("email")==null?"group":(String)i.get("email"));
  String token=links.token(id,((Number)i.get("version")).intValue());
  return Map.of("token",token,"path","/join/"+token);
 }

 /** A new link for the same invitation; every older link (signed or legacy) stops working at once. */
 @Transactional public Object replace(UUID actor,UUID id){
  var i=invitation(id,true);
  requireActive(i);
  int version="legacy".equals(i.get("link_kind"))?1:((Number)i.get("version")).intValue()+1;
  db.update("UPDATE invitations SET link_kind='signed',version=?,token_hash=? WHERE id=?",version,unusableHash(),id);
  audit(actor,"REPLACE_INVITE_LINK",i.get("email")==null?"group":(String)i.get("email"));
  String token=links.token(id,version);
  return Map.of("token",token,"path","/join/"+token);
 }

 @Transactional public Object revoke(UUID actor,UUID id){if(db.update("UPDATE invitations SET revoked=TRUE WHERE id=?",id)==0)throw fail("Invitation not found.");audit(actor,"REVOKE_INVITE",id.toString());return Map.of("status","REVOKED");}

 @Transactional public Object join(String token,OidcUser user){
  if(user==null||!Boolean.TRUE.equals(user.getEmailVerified())||user.getEmail()==null)throw fail("Sign in with a verified Google email.");
  var i=resolve(token);
  String email=user.getEmail().trim().toLowerCase(Locale.ROOT);String subject=user.getSubject();
  var prior=db.queryForList("SELECT status FROM join_requests WHERE invitation_id=? AND subject=?",i.get("id"),subject);if(!prior.isEmpty())return prior.getFirst();
  boolean group=i.get("email")==null;
  if(Boolean.TRUE.equals(i.get("revoked"))||!((Timestamp)i.get("expires_at")).toInstant().isAfter(clock.instant()))throw fail("This invitation has expired or was turned off. Ask an officer for a new one.");
  if(((Number)i.get("uses")).intValue()>=((Number)i.get("max_uses")).intValue())throw fail(group?"This link has reached its member limit. Ask an officer for another one.":"This invitation has already been used.");
  if(!group&&!email.equals(i.get("email")))throw fail("Sign in with the email this invitation was issued to.");
  if(group){
   Integer waiting=db.queryForObject("SELECT count(*) FROM join_requests WHERE invitation_id=? AND status='pending'",Integer.class,i.get("id"));
   if(waiting!=null&&waiting>=((Number)i.get("pending_cap")).intValue())throw fail("Too many requests are waiting for an officer to review. Try again in a few days.");
  }
  String name=user.getFullName();if(name==null||name.isBlank())name=email;name=name.substring(0,Math.min(name.length(),160));
  String status=group?"pending":"approved";
  if(!group&&Boolean.TRUE.equals(i.get("as_alumnus")))enrollAlumnus(email,subject,name);
  else if(!group)enroll(email,subject,name);
  db.update("INSERT INTO join_requests(id,invitation_id,email,subject,display_name,status) VALUES (?,?,?,?,?,?)",UUID.randomUUID(),i.get("id"),email,subject,name,status);
  // The limit counts members who got in: a personal invitation now, a group link when an officer approves.
  if(!group)db.update("UPDATE invitations SET uses=uses+1 WHERE id=?",i.get("id"));
  return Map.of("status",status);
 }

 private void enroll(String email,String subject,String name){
  db.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))",email);
  var members=db.queryForList("SELECT * FROM members WHERE email=? OR google_subject=? FOR UPDATE",email,subject);
  if(!members.isEmpty()){var m=members.getFirst();if(members.size()!=1||!Boolean.TRUE.equals(m.get("active"))||!email.equals(m.get("email"))||(m.get("google_subject")!=null&&!subject.equals(m.get("google_subject"))))throw fail("Existing membership requires officer review. Invitation cannot restore or replace access.");return;}
  db.update("INSERT INTO members(id,email,display_name,google_subject) VALUES (?,?,?,?)",UUID.randomUUID(),email,name,subject);
 }

 /** A new account that starts as an alumnus: it can sign in to the directory, the map and its own profile only. */
 private void enrollAlumnus(String email,String subject,String name){
  db.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))",email);
  var members=db.queryForList("SELECT * FROM members WHERE email=? OR google_subject=? FOR UPDATE",email,subject);
  if(!members.isEmpty())throw fail("This person already has an account. An officer can make them an alumnus instead.");
  UUID id=UUID.randomUUID();
  db.update("INSERT INTO members(id,email,display_name,google_subject,active,alumni_since) VALUES (?,?,?,?,FALSE,?)",id,email,name,subject,java.sql.Date.valueOf(LocalDate.now(clock.withZone(CENTRAL))));
  db.update("INSERT INTO membership_history(id,member_id,change,created_at) VALUES (?,?,'JOINED_AS_ALUMNUS',?)",UUID.randomUUID(),id,Timestamp.from(clock.instant()));
 }

 @Transactional public Object review(UUID actor,UUID id,boolean approve){
  var rows=db.queryForList("SELECT * FROM join_requests WHERE id=? FOR UPDATE",id);if(rows.isEmpty())throw fail("Request not found.");var row=rows.getFirst();
  if(!row.get("status").equals("pending"))throw fail("Request has already been reviewed.");
  if(approve){
   // Lock the invitation so two officers approving at once can't go past its member limit.
   var inv=db.queryForList("SELECT uses,max_uses FROM invitations WHERE id=? FOR UPDATE",row.get("invitation_id")).getFirst();
   if(((Number)inv.get("uses")).intValue()>=((Number)inv.get("max_uses")).intValue())throw fail("This link has reached its member limit. Raise the limit with a new link, or decline the request.");
   enroll((String)row.get("email"),(String)row.get("subject"),(String)row.get("display_name"));
   db.update("UPDATE invitations SET uses=uses+1 WHERE id=?",row.get("invitation_id"));
  }
  String status=approve?"approved":"rejected";
  db.update("UPDATE join_requests SET status=?,reviewed_by=?,reviewed_at=now() WHERE id=?",status,actor,id);
  audit(actor,"JOIN_"+status,row.get("email").toString());return Map.of("status",status);
 }

 /** The invitation a link names, locked. Signed links must be the current version; legacy links match their hash. */
 private Map<String,Object> resolve(String token){
  var signed=links.parse(token);
  if(signed.isPresent()){
   var rows=db.queryForList("SELECT * FROM invitations WHERE id=? AND link_kind='signed' FOR UPDATE",signed.get().id());
   if(rows.isEmpty())throw fail("Invitation unavailable.");
   if(((Number)rows.getFirst().get("version")).intValue()!=signed.get().version())throw fail("This invitation link was replaced. Ask an officer for the current one.");
   return rows.getFirst();
  }
  var rows=db.queryForList("SELECT * FROM invitations WHERE token_hash=? AND link_kind='legacy' FOR UPDATE",EventService.hash(token));
  if(rows.isEmpty())throw fail("Invitation unavailable.");
  return rows.getFirst();
 }

 private Map<String,Object> invitation(UUID id,boolean lock){
  var rows=db.queryForList("SELECT * FROM invitations WHERE id=?"+(lock?" FOR UPDATE":""),id);
  if(rows.isEmpty())throw new ApiException(HttpStatus.NOT_FOUND,"NOT_FOUND","Invitation not found.");
  return rows.getFirst();
 }

 private void requireActive(Map<String,Object> i){
  if(Boolean.TRUE.equals(i.get("revoked")))throw fail("This invitation was revoked. Create a new one.");
  if(!((Timestamp)i.get("expires_at")).toInstant().isAfter(clock.instant()))throw fail("This invitation has expired. Create a new one.");
  if(((Number)i.get("uses")).intValue()>=((Number)i.get("max_uses")).intValue())throw fail("This invitation is used up. Create a new one.");
 }

 /** token_hash is required and unique; signed invitations fill it with the hash of random bytes nobody holds. */
 private static String unusableHash(){byte[] b=new byte[32];new SecureRandom().nextBytes(b);return EventService.hash(Base64.getUrlEncoder().withoutPadding().encodeToString(b));}
}
