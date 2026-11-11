package org.orgpoints;
import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
@SpringBootApplication
public class OrgPointsApplication {
 public static void main(String[] args) { SpringApplication.run(OrgPointsApplication.class,args); }
 @Bean Clock clock() { return Clock.systemUTC(); }
}
