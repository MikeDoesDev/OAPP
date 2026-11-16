package org.orgpoints;
import java.util.*;
import java.time.*;
import java.security.SecureRandom;
import java.sql.Timestamp;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
@Service
public class RosterService {
 private final JdbcTemplate db; private final Clock clock;
 public RosterService(JdbcTemplate db,Clock clock){this.db=db;this.clock=clock;}
 private ApiException fail(String message){return new ApiException(HttpStatus.CONFLICT,"ROSTER_ERROR",message);}
 private void audit(UUID actor,String action,String email){db.update("INSERT INTO roster_audit(id,actor_id,action,email) VALUES (?,?,?,?)",UUID.randomUUID(),actor,action,email);}
 public Object list(){return db.queryForList("SELECT id,email,display_name,role,active FROM members ORDER BY display_name");}
 public Object requests(){return db.queryForList("SELECT id,email,display_name,status,created_at FROM join_requests WHERE status='pending' ORDER BY created_at");}
 public Object invites(){return db.queryForList("SELECT id,email,expires_at,max_uses,uses,revoked FROM invitations ORDER BY created_at DESC LIMIT 100");}
 @Transactional public Object deactivate(UUID actor,UUID id){OfficerRoleGuard.require(db,actor);var rows=db.queryForList("SELECT email,role FROM members WHERE id=? FOR UPDATE",id);if(rows.isEmpty())throw fail("Member not found.");var row=rows.getFirst();if(row.get("role").equals("officer"))throw fail("Revoke officer access in Officer Portal > Roles before deactivating this member.");db.update("UPDATE members SET active=FALSE WHERE id=?",id);audit(actor,"DEACTIVATE",row.get("email").toString());return Map.of("status","INACTIVE");}
 @Transactional public Object add(UUID actor,String email,String name){email=email.trim().toLowerCase(Locale.ROOT);if(db.update("INSERT INTO members(id,email,display_name) VALUES (?,?,?) ON CONFLICT(email) DO NOTHING",UUID.randomUUID(),email,name.trim())==0)throw fail("This email already exists on the roster. Its access was not changed.");audit(actor,"ADD",email);return Map.of("status","ADDED");}
 @Transactional public Object invite(UUID actor,String email,int days,int limit){byte[] b=new byte[32];new SecureRandom().nextBytes(b);String token=Base64.getUrlEncoder().withoutPadding().encodeToString(b);String target=email==null||email.isBlank()?null:email.trim().toLowerCase(Locale.ROOT);db.update("INSERT INTO invitations(id,token_hash,email,expires_at,max_uses,created_by) VALUES (?,?,?,?,?,?)",UUID.randomUUID(),EventService.hash(token),target,Timestamp.from(clock.instant().plus(Duration.ofDays(days))),target==null?limit:1,actor);audit(actor,"INVITE",target==null?"group":target);return Map.of("token",token);}
 @Transactional public Object revoke(UUID actor,UUID id){if(db.update("UPDATE invitations SET revoked=TRUE WHERE id=?",id)==0)throw fail("Invitation not found.");audit(actor,"REVOKE_INVITE",id.toString());return Map.of("status","REVOKED");}
 @Transactional public Object join(String token,OidcUser user){
 if(user==null||!Boolean.TRUE.equals(user.getEmailVerified())||user.getEmail()==null)throw fail("Sign in with a verified Google email.");
 var rows=db.queryForList("SELECT * FROM invitations WHERE token_hash=? FOR UPDATE",EventService.hash(token));if(rows.isEmpty())throw fail("Invitation unavailable.");var i=rows.getFirst();
 String email=user.getEmail().trim().toLowerCase(Locale.ROOT);String subject=user.getSubject();
 var prior=db.queryForList("SELECT status FROM join_requests WHERE invitation_id=? AND subject=?",i.get("id"),subject);if(!prior.isEmpty())return prior.getFirst();
 if(Boolean.TRUE.equals(i.get("revoked"))||!((Timestamp)i.get("expires_at")).toInstant().isAfter(clock.instant())||((Number)i.get("uses")).intValue()>=((Number)i.get("max_uses")).intValue())throw fail("Invitation expired, revoked, or fully used.");
 if(i.get("email")!=null&&!email.equals(i.get("email")))throw fail("Sign in with the email this invitation was issued to.");
 String name=user.getFullName();if(name==null||name.isBlank())name=email;name=name.substring(0,Math.min(name.length(),160));
 String status=i.get("email")==null?"pending":"approved";
 if(status.equals("approved"))enroll(email,subject,name);
 db.update("INSERT INTO join_requests(id,invitation_id,email,subject,display_name,status) VALUES (?,?,?,?,?,?)",UUID.randomUUID(),i.get("id"),email,subject,name,status);
 db.update("UPDATE invitations SET uses=uses+1 WHERE id=?",i.get("id"));return Map.of("status",status);
 }
 private void enroll(String email,String subject,String name){
 db.queryForList("SELECT pg_advisory_xact_lock(hashtextextended(?,0))",email);
 var members=db.queryForList("SELECT * FROM members WHERE email=? OR google_subject=? FOR UPDATE",email,subject);
 if(!members.isEmpty()){var m=members.getFirst();if(members.size()!=1||!Boolean.TRUE.equals(m.get("active"))||!email.equals(m.get("email"))||(m.get("google_subject")!=null&&!subject.equals(m.get("google_subject"))))throw fail("Existing membership requires officer review. Invitation cannot restore or replace access.");return;}
 db.update("INSERT INTO members(id,email,display_name,google_subject) VALUES (?,?,?,?)",UUID.randomUUID(),email,name,subject);
 }
 @Transactional public Object review(UUID actor,UUID id,boolean approve){var rows=db.queryForList("SELECT * FROM join_requests WHERE id=? FOR UPDATE",id);if(rows.isEmpty())throw fail("Request not found.");var row=rows.getFirst();if(!row.get("status").equals("pending"))throw fail("Request has already been reviewed.");if(approve)enroll((String)row.get("email"),(String)row.get("subject"),(String)row.get("display_name"));String status=approve?"approved":"rejected";db.update("UPDATE join_requests SET status=?,reviewed_by=?,reviewed_at=now() WHERE id=?",status,actor,id);audit(actor,"JOIN_"+status,row.get("email").toString());return Map.of("status",status);}
}
