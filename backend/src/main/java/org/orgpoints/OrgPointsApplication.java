package org.orgpoints;
import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.orgpoints.platform.HostedDatabase;
@SpringBootApplication
@org.springframework.scheduling.annotation.EnableScheduling // nightly photo retention (PhotoRetention); off unless officers set it
public class OrgPointsApplication {
 public static void main(String[] args) {
  // One Army runs on Central Time. Hosts such as Render and Heroku start the JVM in UTC, which shifts database dates
  // (semester dates, deadlines) when they are converted; this makes a hosted server behave like a local one.
  java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("America/Chicago"));
  HostedDatabase.applyFromEnvironment(); // postgres:// from a host such as Heroku becomes JDBC settings
  SpringApplication.run(OrgPointsApplication.class,args);
 }
 @Bean Clock clock() { return Clock.systemUTC(); }
}
