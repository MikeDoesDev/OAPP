package org.orgpoints.platform;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * History of officer actions that are not point corrections: setting changes, role changes, Gladiator Dash
 * records, semester open/close, bulletin moderation. Point corrections keep their own table (point_audit)
 * because they carry idempotency keys. The officer Audit screen reads both (see AuditService).
 *
 * <p>Call {@link #record} inside the same transaction as the change, so a change can never be saved without
 * its history, or history without the change.
 */
@Service
public class AuditLog {
  private final JdbcTemplate db;

  public AuditLog(JdbcTemplate db) {
    this.db = db;
  }

  /**
   * @param actor the officer (or Leadership Officer) who did it
   * @param action short stable code, e.g. "SETTING_CHANGED"
   * @param member the member the action is about, or null
   * @param semester the semester it belongs to, or null for organization-wide actions
   * @param detail one plain sentence a future officer can read without context
   */
  public void record(UUID actor, String action, UUID member, UUID semester, String detail) {
    String text = detail == null ? "" : detail.trim();
    if (text.length() > 1000) text = text.substring(0, 1000);
    db.update("INSERT INTO audit_log (id, actor_id, action, member_id, semester_id, detail) VALUES (?, ?, ?, ?, ?, ?)",
        UUID.randomUUID(), actor, action, member, semester, text);
  }
}
