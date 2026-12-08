package org.orgpoints.platform;

import java.util.Locale;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * A brand-new hosted database has no roster, so nobody could sign in. When {@code INITIAL_OFFICER_EMAIL} is set and
 * the database has no active officer yet, this adds that Google account as an officer on startup. They then use
 * "Make me Admin" and assign positions as usual. Once any officer exists it does nothing, so leaving the setting in
 * place is harmless and it can never promote anyone on a database that is already set up.
 */
@Component
class InitialOfficer implements ApplicationRunner {
  private static final Logger log = LoggerFactory.getLogger(InitialOfficer.class);

  private final JdbcTemplate db;
  private final AuditLog audit;
  private final String email;

  InitialOfficer(JdbcTemplate db, AuditLog audit, @Value("${app.initial-officer-email:}") String email) {
    this.db = db;
    this.audit = audit;
    this.email = email;
  }

  @Override
  @Transactional
  public void run(ApplicationArguments args) {
    String address = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    if (address.isEmpty()) return;
    if (!address.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")) {
      log.warn("INITIAL_OFFICER_EMAIL is not an email address; no officer was added.");
      return;
    }
    // One startup at a time decides, even if two app instances start together during a deploy.
    db.execute("SELECT pg_advisory_xact_lock(hashtext('initial-officer'))");
    boolean hasOfficer = Boolean.TRUE.equals(db.queryForObject(
        "SELECT EXISTS (SELECT 1 FROM members WHERE role = 'officer' AND active)", Boolean.class));
    if (hasOfficer) return;

    String name = address.substring(0, address.indexOf('@'));
    UUID id = db.queryForObject("""
        INSERT INTO members (id, email, display_name, role) VALUES (?, ?, ?, 'officer')
        ON CONFLICT (email) DO UPDATE SET role = 'officer', active = true
        RETURNING id""", UUID.class, UUID.randomUUID(), address, name);
    audit.record(id, "INITIAL_OFFICER", id, null, "Added from INITIAL_OFFICER_EMAIL on a database with no officer.");
    log.info("Added the first officer from INITIAL_OFFICER_EMAIL.");
  }
}
