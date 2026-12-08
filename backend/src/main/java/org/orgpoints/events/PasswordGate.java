package org.orgpoints.events;
import java.time.*;
import java.sql.Timestamp;
import java.util.UUID;
import java.nio.charset.StandardCharsets;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.transaction.annotation.*;
@Service
public class PasswordGate {
 private final JdbcTemplate db;private final Clock clock;
 public PasswordGate(JdbcTemplate db,Clock clock){this.db=db;this.clock=clock;}
 // Runs inside the check-in transaction (one connection). Failed attempts still commit because
 // AttendanceService.checkIn does not roll back on its own ApiException rejections.
 @Transactional(propagation=Propagation.MANDATORY)
 public String validate(UUID member,UUID event,int version,String hash,String submitted){
  if(hash==null)return "OK";
  var now=clock.instant();
  db.update("INSERT INTO password_attempts(member_id,event_id,password_version,window_start) VALUES (?,?,?,?) ON CONFLICT DO NOTHING",member,event,version,Timestamp.from(now));
  var row=db.queryForMap("SELECT * FROM password_attempts WHERE member_id=? AND event_id=? FOR UPDATE",member,event);
  int failures=((Number)row.get("failures")).intValue();
  if(((Number)row.get("password_version")).intValue()!=version || !now.isBefore(((Timestamp)row.get("window_start")).toInstant().plusSeconds(300))){
   failures=0;db.update("UPDATE password_attempts SET failures=0,password_version=?,window_start=? WHERE member_id=? AND event_id=?",version,Timestamp.from(now),member,event);
  }
  if(failures>=5)return "PASSWORD_RATE_LIMITED";
  boolean valid=submitted!=null&&submitted.getBytes(StandardCharsets.UTF_8).length<=72&&new BCryptPasswordEncoder().matches(submitted,hash);
  db.update("UPDATE password_attempts SET failures=? WHERE member_id=? AND event_id=?",valid?0:failures+1,member,event);
  return valid?"OK":"INCORRECT_PASSWORD";
 }
}
