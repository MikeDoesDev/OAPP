package org.orgpoints.events;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.stereotype.Component;

/**
 * Command-line calendar import, for officers' one-time loads before the in-app sync exists (docs/next-plan.md item 5).
 * Runs only when app.import.file is given; it imports, prints the result and exits. The app's security setup needs a web
 * server, so give it a spare port (server.port=0); scripts/import-calendar.ps1 does this and backs up first:
 *
 * <pre>
 * java -jar backend/target/org-points-0.1.0-SNAPSHOT.jar --server.port=0
 *      --app.import.file=calendar.tsv --app.import.as=officer@example.com --app.import.source="One Army Google Calendar"
 * </pre>
 *
 * The file format is described in {@link CalendarImport#parseTsv}. Database settings come from the same .env as the app.
 */
@Component
@ConditionalOnProperty(name = "app.import.file")
public class CalendarImportCommand implements ApplicationRunner {
  private final CalendarImport calendarImport;
  private final ConfigurableApplicationContext context;

  public CalendarImportCommand(CalendarImport calendarImport, ConfigurableApplicationContext context) {
    this.calendarImport = calendarImport;
    this.context = context;
  }

  @Override
  public void run(ApplicationArguments args) throws Exception {
    String file = context.getEnvironment().getRequiredProperty("app.import.file");
    String officer = context.getEnvironment().getRequiredProperty("app.import.as");
    String source = context.getEnvironment().getProperty("app.import.source", "a calendar");
    var items = CalendarImport.parseTsv(Files.readAllLines(Path.of(file), StandardCharsets.UTF_8));
    var result = calendarImport.run(calendarImport.officerByEmail(officer), source, items);
    System.out.println("CALENDAR IMPORT " + CalendarImport.describe(result));
    // An import is a one-off job: stop instead of serving the app.
    System.exit(org.springframework.boot.SpringApplication.exit(context, () -> 0));
  }
}
