package org.orgpoints.community;

import java.net.URI;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.Positions;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiException;
import org.orgpoints.platform.AuditLog;

/** Roster-only communication. Mutations and their audit entries share one transaction. */
@Service
@Transactional
public class CommunicationService {
  private final JdbcTemplate db;
  private final Clock clock;
  private final AuditLog audit;

  public CommunicationService(JdbcTemplate db, Clock clock, AuditLog audit) {
    this.db = db;
    this.clock = clock;
    this.audit = audit;
  }

  public record PostInput(String title, String body, boolean pinned) {}
  public record PollInput(String question, List<String> options, Instant opensAt, Instant closesAt,
      Boolean anonymous, boolean hideUntilClose, boolean amendment, Integer threshold) {}
  /** description, pinned, audience ("members" or "officers"), stewardPosition and reviewedOn are optional. */
  public record DocumentInput(String title, String category, String url, String description, Boolean pinned, String audience,
      String stewardPosition, java.time.LocalDate reviewedOn) {
    public DocumentInput(String title, String category, String url) { this(title, category, url, null, null, null, null, null); }
  }
  public record ReportInput(String note) {}

  private static ApiException invalid(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "INVALID_COMMUNICATION", message);
  }

  private static String text(String value, int max, String label) {
    if (value == null || value.isBlank() || value.trim().length() > max) {
      throw invalid(label + " is required and must be at most " + max + " characters.");
    }
    return value.trim();
  }

  private static void officer(MemberAccess.Member actor) {
    if (!"officer".equals(actor.role())) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "Officer access is required.");
    }
  }

  private void audit(MemberAccess.Member actor, String action, UUID id, String detail) {
    audit.record(actor.id(), "COMMUNICATION_" + action, null, null, id + ": " + detail);
  }

  private List<Map<String, Object>> rows(String sql, Object... args) {
    var rows = db.queryForList(sql, args);
    rows.forEach(row -> row.replaceAll((key, value) -> value instanceof Timestamp t ? t.toInstant() : value));
    return rows;
  }

  private Map<String, Object> post(UUID id) {
    var rows = rows("SELECT * FROM communication_posts WHERE id=? AND NOT removed FOR UPDATE", id);
    if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Post not found.");
    return rows.getFirst();
  }

  public Map<String, Object> summary(MemberAccess.Member actor) {
    // "officer" here means "may post": officers whose position includes bulletin posts.
    return Map.of("officer", Positions.permissions(db, actor).contains("posts"), "memberId", actor.id(),
        "unread", db.queryForObject("""
            SELECT count(*) FROM communication_posts p LEFT JOIN communication_reads r
            ON r.post_id=p.id AND r.member_id=? WHERE NOT p.removed AND (r.read_at IS NULL OR r.read_at<p.updated_at)
            """, Integer.class, actor.id()),
        "defaultAnonymous", Boolean.parseBoolean(Settings.read(db, Settings.POLL_ANONYMOUS)),
        "defaultThreshold", Integer.parseInt(Settings.read(db, Settings.AMENDMENT_THRESHOLD)));
  }

  public List<Map<String, Object>> posts(MemberAccess.Member actor) {
    return posts(actor, 0);
  }

  private static int offset(int value) {
    if (value < 0) throw invalid("Offset cannot be negative.");
    return value;
  }

  public List<Map<String, Object>> posts(MemberAccess.Member actor, int offset) {
    var result = rows("""
        SELECT p.id,p.title,p.body,p.pinned,p.created_at,p.updated_at,m.display_name AS author,
          (r.read_at IS NULL OR r.read_at<p.updated_at) AS unread
        FROM communication_posts p JOIN member_public_identity m ON m.id=p.author_id
        LEFT JOIN communication_reads r ON r.post_id=p.id AND r.member_id=?
        WHERE NOT p.removed ORDER BY p.pinned DESC,p.created_at DESC,p.id LIMIT 20 OFFSET ?
        """, actor.id(), offset(offset));
    for (var p : result) {
      p.put("reactions", rows("""
          SELECT reaction,count(*) AS count,bool_or(member_id=?) AS mine
          FROM communication_reactions WHERE post_id=? GROUP BY reaction ORDER BY reaction
          """, actor.id(), p.get("id")));
      p.put("replies", replies((UUID) p.get("id"), 0));
      p.put("replyCount", db.queryForObject("SELECT count(*) FROM communication_replies WHERE post_id=? AND NOT removed", Integer.class, p.get("id")));
    }
    return result;
  }

  public List<Map<String, Object>> replies(UUID id, int offset) {
    if (db.queryForObject("SELECT count(*) FROM communication_posts WHERE id=? AND NOT removed", Integer.class, id) == 0)
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Post not found.");
    return rows("""
        SELECT r.id,r.body,r.author_id,m.display_name AS author,r.created_at FROM communication_replies r
        JOIN member_public_identity m ON m.id=r.author_id WHERE r.post_id=? AND NOT r.removed
        ORDER BY r.created_at,r.id LIMIT 20 OFFSET ?
        """, id, offset(offset));
  }

  public UUID savePost(MemberAccess.Member actor, UUID id, PostInput input) {
    officer(actor);
    String title = text(input.title(), 160, "Title"), body = text(input.body(), 10000, "Post");
    Instant now = clock.instant();
    if (id == null) {
      id = UUID.randomUUID();
      db.update("INSERT INTO communication_posts(id,author_id,title,body,pinned,created_at,updated_at) VALUES (?,?,?,?,?,?,?)",
          id, actor.id(), title, body, input.pinned(), Timestamp.from(now), Timestamp.from(now));
      audit(actor, "POST_CREATED", id, title);
    } else {
      var before = post(id);
      // A strictly increasing revision timestamp keeps edits unread even with a fixed/low resolution clock.
      Instant revision = now.isAfter((Instant) before.get("updated_at")) ? now : ((Instant) before.get("updated_at")).plusMillis(1);
      db.update("UPDATE communication_posts SET title=?,body=?,pinned=?,updated_at=? WHERE id=?",
          title, body, input.pinned(), Timestamp.from(revision), id);
      audit(actor, "POST_UPDATED", id, title + "; pinned=" + input.pinned());
    }
    return id;
  }

  public void removePost(MemberAccess.Member actor, UUID id, String reason) {
    officer(actor);
    reason = text(reason, 500, "Removal reason");
    post(id);
    db.update("UPDATE communication_posts SET removed=TRUE WHERE id=?", id);
    audit(actor, "POST_REMOVED", id, reason);
  }

  public void readPost(MemberAccess.Member actor, UUID id) {
    var post = post(id);
    db.update("""
        INSERT INTO communication_reads(post_id,member_id,read_at) VALUES (?,?,?)
        ON CONFLICT(post_id,member_id) DO UPDATE SET read_at=excluded.read_at
        """, id, actor.id(), Timestamp.from((Instant) post.get("updated_at")));
  }

  public void react(MemberAccess.Member actor, UUID id, String reaction) {
    post(id);
    if (reaction == null || !Set.of("like", "celebrate", "thanks", "none").contains(reaction)) throw invalid("Choose a supported reaction.");
    if (reaction.equals("none")) db.update("DELETE FROM communication_reactions WHERE post_id=? AND member_id=?", id, actor.id());
    else db.update("""
        INSERT INTO communication_reactions(post_id,member_id,reaction) VALUES (?,?,?)
        ON CONFLICT(post_id,member_id) DO UPDATE SET reaction=excluded.reaction
        """, id, actor.id(), reaction);
  }

  public UUID reply(MemberAccess.Member actor, UUID id, String body) {
    post(id);
    UUID reply = UUID.randomUUID();
    db.update("INSERT INTO communication_replies(id,post_id,author_id,body,created_at) VALUES (?,?,?,?,?)",
        reply, id, actor.id(), text(body, 2000, "Reply"), Timestamp.from(clock.instant()));
    return reply;
  }

  public void removeReply(MemberAccess.Member actor, UUID id, String reason) {
    reason = text(reason, 500, "Removal reason");
    var replies = rows("SELECT * FROM communication_replies WHERE id=? AND NOT removed FOR UPDATE", id);
    if (replies.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Reply not found.");
    if (!actor.id().equals(replies.getFirst().get("author_id"))) officer(actor);
    db.update("UPDATE communication_replies SET removed=TRUE WHERE id=?", id);
    audit(actor, "REPLY_REMOVED", id, reason);
  }

  public UUID createPoll(MemberAccess.Member actor, PollInput input) {
    officer(actor);
    String question = text(input.question(), 300, "Question");
    if (input.opensAt() == null || input.closesAt() == null || !input.closesAt().isAfter(input.opensAt())
        || !input.closesAt().isAfter(clock.instant())) throw invalid("Close time must follow open time and be in the future.");
    List<String> options;
    Integer threshold = null;
    if (input.amendment()) {
      options = List.of("Yes", "No");
      threshold = input.threshold() == null ? Integer.parseInt(Settings.read(db, Settings.AMENDMENT_THRESHOLD)) : input.threshold();
      if (threshold < 50 || threshold > 100) throw invalid("Threshold must be between 50 and 100 percent.");
    } else {
      if (input.options() == null || input.options().size() < 2 || input.options().size() > 10) throw invalid("Provide 2 to 10 options.");
      options = input.options().stream().map(o -> text(o, 160, "Option")).toList();
      if (options.stream().map(s -> s.toLowerCase(Locale.ROOT)).distinct().count() != options.size()) throw invalid("Options must be distinct.");
    }
    UUID id = UUID.randomUUID();
    boolean anonymous = input.anonymous() == null ? Boolean.parseBoolean(Settings.read(db, Settings.POLL_ANONYMOUS)) : input.anonymous();
    db.update("""
        INSERT INTO communication_polls(id,author_id,question,opens_at,closes_at,anonymous,hide_until_close,threshold,created_at)
        VALUES (?,?,?,?,?,?,?,?,?)
        """, id, actor.id(), question, Timestamp.from(input.opensAt()), Timestamp.from(input.closesAt()), anonymous,
        input.hideUntilClose(), threshold, Timestamp.from(clock.instant()));
    for (int i = 0; i < options.size(); i++) db.update("INSERT INTO communication_options(id,poll_id,label,position) VALUES (?,?,?,?)",
        UUID.randomUUID(), id, options.get(i), i);
    audit(actor, "POLL_CREATED", id, question + "; anonymous=" + anonymous + "; threshold=" + threshold);
    return id;
  }

  public List<Map<String, Object>> polls(MemberAccess.Member actor) {
    return polls(actor, 0);
  }

  public List<Map<String, Object>> polls(MemberAccess.Member actor, int offset) {
    var polls = rows("SELECT id,question,opens_at,closes_at,anonymous,hide_until_close,threshold FROM communication_polls ORDER BY created_at DESC,id LIMIT 20 OFFSET ?", offset(offset));
    Instant now = clock.instant();
    for (var p : polls) {
      UUID id = (UUID) p.get("id");
      boolean closed = !now.isBefore((Instant) p.get("closes_at"));
      boolean open = !now.isBefore((Instant) p.get("opens_at")) && !closed;
      boolean visible = closed || !((Boolean) p.get("hide_until_close"));
      p.put("status", closed ? "closed" : open ? "open" : "scheduled");
      p.put("resultsVisible", visible);
      p.put("voted", db.queryForObject("SELECT count(*) FROM communication_votes WHERE poll_id=? AND member_id=?", Integer.class, id, actor.id()) > 0);
      // Never return the caller's choice for anonymous polls: aggregate results contain no voter identities at all.
      var options = rows("SELECT id,label FROM communication_options WHERE poll_id=? ORDER BY position", id);
      p.put("options", options);
      if (!visible) continue;
      int total = 0, yes = 0;
      for (var option : options) {
        int count = db.queryForObject("SELECT count(*) FROM communication_votes WHERE poll_id=? AND option_id=?", Integer.class, id, option.get("id"));
        option.put("count", count);
        total += count;
        if (option.get("label").equals("Yes")) yes = count;
        if (!((Boolean) p.get("anonymous"))) option.put("voters", rows("""
            SELECT m.id,m.display_name AS name FROM communication_votes v JOIN member_public_identity m ON m.id=v.member_id
            WHERE v.poll_id=? AND v.option_id=? ORDER BY m.display_name,m.id
            """, id, option.get("id")));
      }
      p.put("total", total);
      if (p.get("threshold") != null) p.put("outcome", !closed ? "pending" : total == 0 ? "no_votes"
          : yes * 100L >= ((Number) p.get("threshold")).intValue() * (long) total ? "passed" : "not_passed");
    }
    return polls;
  }

  public void vote(MemberAccess.Member actor, UUID id, UUID optionId) {
    var polls = rows("SELECT * FROM communication_polls WHERE id=? FOR UPDATE", id);
    if (polls.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Poll not found.");
    var p = polls.getFirst();
    Instant now = clock.instant();
    if (now.isBefore((Instant) p.get("opens_at")) || !now.isBefore((Instant) p.get("closes_at"))) {
      throw new ApiException(HttpStatus.CONFLICT, "POLL_CLOSED", "This poll is not open for voting.");
    }
    if (optionId == null || db.queryForObject("SELECT count(*) FROM communication_options WHERE poll_id=? AND id=?", Integer.class, id, optionId) != 1) throw invalid("Choose an option from this poll.");
    int inserted = db.update("""
        INSERT INTO communication_votes(poll_id,member_id,option_id,created_at) VALUES (?,?,?,?)
        ON CONFLICT(poll_id,member_id) DO NOTHING
        """, id, actor.id(), optionId, Timestamp.from(now));
    if (inserted == 0) throw new ApiException(HttpStatus.CONFLICT, "ALREADY_VOTED", "Your vote has already been recorded.");
    // No vote audit with actor/choice: it would expose anonymous voters through the officer audit screen.
  }

  /** Officers-only documents never reach other members. Pinned essentials come first. */
  public List<Map<String, Object>> documents(String search) { return documents(search, false); }

  public List<Map<String, Object>> documents(String search, boolean officer) {
    String term = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
    if (term.length() > 160) throw invalid("Search must be at most 160 characters.");
    var docs = rows("""
        SELECT d.id,d.title,d.category,d.url,d.description,d.pinned,d.audience,d.steward_position,p.title AS steward_title,d.reviewed_on,
          (SELECT count(*) FROM document_reports r WHERE r.document_id=d.id AND r.resolved_at IS NULL) AS open_reports
        FROM communication_documents d LEFT JOIN positions p ON p.key=d.steward_position
        WHERE strpos(lower(d.title || ' ' || d.category || ' ' || COALESCE(d.description,'')),?)>0 AND (? OR d.audience='members')
        ORDER BY d.pinned DESC,d.category,d.title,d.id
        """, term, officer);
    for (var d : docs) {
      if (!officer) d.remove("open_reports");
      else d.put("reports", rows("""
          SELECT r.id,r.note,r.created_at,m.display_name AS reported_by FROM document_reports r JOIN member_public_identity m ON m.id=r.member_id
          WHERE r.document_id=? AND r.resolved_at IS NULL ORDER BY r.created_at""", d.get("id")));
    }
    return docs;
  }

  /** Any member can say a document is broken, outdated or not shared with them. Officers see the note on the document. */
  public void reportDocument(MemberAccess.Member actor, UUID id, ReportInput input) {
    String note = text(input == null ? null : input.note(), 500, "What's wrong");
    var rows = db.queryForList("SELECT audience FROM communication_documents WHERE id=?", id);
    if (rows.isEmpty() || ("officers".equals(rows.getFirst().get("audience")) && !"officer".equals(actor.role())))
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Document not found.");
    Integer open = db.queryForObject("SELECT count(*) FROM document_reports WHERE document_id=? AND member_id=? AND resolved_at IS NULL", Integer.class, id, actor.id());
    if (open != null && open > 0) throw new ApiException(HttpStatus.CONFLICT, "ALREADY_REPORTED", "You already reported this document. Officers will take a look.");
    db.update("INSERT INTO document_reports(id,document_id,member_id,note,created_at) VALUES (?,?,?,?,?)", UUID.randomUUID(), id, actor.id(), note, Timestamp.from(clock.instant()));
  }

  /** Marks every open report on a document as handled. */
  public int resolveReports(MemberAccess.Member actor, UUID id) {
    officer(actor);
    int n = db.update("UPDATE document_reports SET resolved_at=?,resolved_by=? WHERE document_id=? AND resolved_at IS NULL", Timestamp.from(clock.instant()), actor.id(), id);
    if (n > 0) audit(actor, "DOCUMENT_REPORTS_RESOLVED", id, n + (n == 1 ? " report" : " reports") + " marked fixed");
    return n;
  }

  static String safeUrl(String raw) {
    String value = text(raw, 2000, "Link");
    try {
      URI uri = URI.create(value);
      if (!Set.of("https", "http").contains(uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT))
          || uri.getHost() == null || uri.getUserInfo() != null || value.contains("\\")) throw invalid("Use a complete http or https link without embedded credentials.");
    } catch (IllegalArgumentException e) { throw invalid("Use a valid http or https link."); }
    return value;
  }

  public UUID saveDocument(MemberAccess.Member actor, UUID id, DocumentInput input) {
    officer(actor);
    String title = text(input.title(), 160, "Title"), category = text(input.category(), 80, "Category"), url = safeUrl(input.url());
    String description = input.description() == null || input.description().isBlank() ? null : text(input.description(), 300, "Description");
    boolean pinned = Boolean.TRUE.equals(input.pinned());
    String audience = input.audience() == null || input.audience().isBlank() ? "members" : input.audience();
    if (!Set.of("members", "officers").contains(audience)) throw invalid("Choose who can see it: members or officers.");
    String steward = input.stewardPosition() == null || input.stewardPosition().isBlank() ? null : input.stewardPosition();
    if (steward != null && !Boolean.TRUE.equals(db.queryForObject("SELECT EXISTS(SELECT 1 FROM positions WHERE key=?)", Boolean.class, steward)))
      throw invalid("Choose a position to look after it.");
    java.sql.Date reviewed = input.reviewedOn() == null ? null : java.sql.Date.valueOf(input.reviewedOn());
    if (id == null) {
      id = UUID.randomUUID();
      db.update("INSERT INTO communication_documents(id,title,category,url,updated_by,updated_at,description,pinned,audience,steward_position,reviewed_on) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
          id, title, category, url, actor.id(), Timestamp.from(clock.instant()), description, pinned, audience, steward, reviewed);
    } else if (db.update("UPDATE communication_documents SET title=?,category=?,url=?,updated_by=?,updated_at=?,description=?,pinned=?,audience=?,steward_position=?,reviewed_on=? WHERE id=?",
        title, category, url, actor.id(), Timestamp.from(clock.instant()), description, pinned, audience, steward, reviewed, id) == 0) {
      throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Document not found.");
    }
    audit(actor, "DOCUMENT_SAVED", id, title);
    return id;
  }

  public void removeDocument(MemberAccess.Member actor, UUID id, String reason) {
    officer(actor);
    reason = text(reason, 500, "Removal reason");
    if (db.update("DELETE FROM communication_documents WHERE id=?", id) == 0) throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", "Document not found.");
    audit(actor, "DOCUMENT_REMOVED", id, reason);
  }
}
