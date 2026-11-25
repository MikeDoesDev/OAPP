package org.orgpoints;
import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
@SpringBootApplication
@org.springframework.scheduling.annotation.EnableScheduling // nightly photo retention (PhotoRetention); off unless officers set it
public class OrgPointsApplication {
 public static void main(String[] args) {
  HostedDatabase.applyFromEnvironment(); // postgres:// from a host such as Heroku becomes JDBC settings
  SpringApplication.run(OrgPointsApplication.class,args);
 }
 @Bean Clock clock() { return Clock.systemUTC(); }
}
