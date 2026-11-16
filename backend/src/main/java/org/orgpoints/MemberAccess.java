package org.orgpoints;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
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
  if(rows.size()!=1 || !Boolean.TRUE.equals(rows.getFirst().get("active")))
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
}
