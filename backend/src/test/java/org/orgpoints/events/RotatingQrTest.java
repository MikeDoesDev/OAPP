package org.orgpoints.events;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.io.ByteArrayInputStream;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import org.junit.jupiter.api.*;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.orgpoints.TestDatabase;
import org.orgpoints.members.MemberAccess;
import org.orgpoints.officer.OfficerController;
import org.orgpoints.officer.OfficerExports;
import org.orgpoints.officer.OfficerService;
import org.orgpoints.officer.Settings;
import org.orgpoints.platform.ApiErrors;
import org.orgpoints.platform.AuditLog;
import org.orgpoints.points.AttendanceService;
import org.orgpoints.points.MemberProgress;

/** T10: QR codes that change every 30 seconds on a screen, through the real endpoints and a real database. */
class RotatingQrTest {
  static TestDatabase database;
  static final JsonMapper JSON = JsonMapper.builder().build();
  static final byte[] SECRET = "a test secret that is 32 bytes!!".getBytes();
  MockMvc mvc;
  UUID semester, event;
  MemberAccess.Member president, social, member;

  @BeforeAll static void start() throws Exception { database = TestDatabase.start(); }
  @AfterAll static void stop() throws Exception { database.close(); }

  @BeforeEach void seed() {
    database.reset();
    semester = database.semester("Fall 2026", "2026-08-24", "2026-12-13");
    officerIn("Ada Admin", "admin"); // position switches only apply once an Admin exists
    president = officerIn("Pres Officer", "president");
    social = officerIn("Sol Social", "social");
    member = database.member("Alex Member", "member");
    event = database.bean(EventService.class).create(president, new EventService.CreateEvent("Service workday", semester, "Service", 2,
        Instant.parse("2026-11-10T17:00:00Z"), Instant.parse("2026-11-10T19:00:00Z"))).id();
    var access = database.bean(MemberAccess.class);
    var api = new ApiController(access, database.bean(EventService.class), database.bean(AttendanceService.class), database.db(),
        "https://example.test", database.bean(MemberEvents.class), database.bean(MemberProgress.class), database.bean(Semesters.class),
        database.bean(EventRequirements.class), database.bean(RotatingQr.class));
    var officer = new OfficerController(access, database.bean(OfficerService.class), database.bean(EventService.class),
        database.bean(RotatingQr.class), database.bean(AuditLog.class), database.bean(OfficerExports.class));
    mvc = MockMvcBuilders.standaloneSetup(api, officer)
        .setCustomArgumentResolvers(new AuthenticationPrincipalArgumentResolver())
        .setControllerAdvice(new ApiErrors()).build();
  }

  private MemberAccess.Member officerIn(String name, String position) {
    var m = database.member(name, "officer");
    database.db().update("INSERT INTO member_positions(member_id, position_key) VALUES (?, ?)", m.id(), position);
    return m;
  }

  private void as(MemberAccess.Member who) {
    var now = Instant.now();
    String email = who.displayName().toLowerCase().replace(' ', '.') + "@example.com";
    var user = new DefaultOidcUser(List.of(), new OidcIdToken("test", now, now.plusSeconds(300), Map.of("sub", who.id().toString(), "email", email, "email_verified", true)));
    SecurityContextHolder.getContext().setAuthentication(UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
  }

  private ResultActions setMode(String mode) throws Exception {
    return mvc.perform(post("/api/officer/events/" + event + "/qr-mode").contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"" + mode + "\"}"));
  }

  private JsonNode rotating() throws Exception {
    return JSON.readTree(mvc.perform(get("/api/officer/events/" + event + "/rotating")).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
  }

  /** Checks in with the path a QR code carries ("/check-in/<token>?c=<code>", or no code). */
  private ResultActions checkIn(MemberAccess.Member who, String path) throws Exception {
    as(who);
    String token = path.replaceFirst("^/check-in/", "").replaceFirst("\\?.*", "");
    String code = path.contains("?c=") ? path.substring(path.indexOf("?c=") + 3) : null;
    return mvc.perform(post("/api/check-ins/" + token).contentType(MediaType.APPLICATION_JSON)
        .content(code == null ? "{}" : "{\"code\":\"" + code + "\"}"));
  }

  private static String path(JsonNode current) { return current.get("url").asString().replace("https://example.test", ""); }

  @Test void codesAreEightBase32CharactersAndChangeWithTheWindowAndTheEvent() {
    UUID id = UUID.fromString("3f0c1a2b-aaaa-bbbb-cccc-1234567890ab");
    String code = RotatingQr.code(SECRET, id, 59_000_000);
    assertTrue(code.matches("[A-Z2-7]{8}"), code);
    assertEquals(code, RotatingQr.code(SECRET, id, 59_000_000), "the same window always gives the same code");
    assertNotEquals(code, RotatingQr.code(SECRET, id, 59_000_001));
    assertNotEquals(code, RotatingQr.code(SECRET, UUID.randomUUID(), 59_000_000));
    assertNotEquals(code, RotatingQr.code("another secret, also 32 bytes!!!".getBytes(), id, 59_000_000));
    assertEquals(RotatingQr.window(Instant.parse("2026-11-10T18:00:00Z")), RotatingQr.window(Instant.parse("2026-11-10T18:00:29Z")));
    assertEquals(RotatingQr.window(Instant.parse("2026-11-10T18:00:00Z")) + 1, RotatingQr.window(Instant.parse("2026-11-10T18:00:30Z")));
  }

  @Test void aCodeWorksUntilItIsAsOldAsTheGracePeriod() {
    UUID id = UUID.randomUUID();
    Instant shown = Instant.parse("2026-11-10T18:00:00Z"); // a window starts here
    String code = RotatingQr.code(SECRET, id, RotatingQr.window(shown));
    assertTrue(RotatingQr.accepts(SECRET, id, code, shown, 90));
    assertTrue(RotatingQr.accepts(SECRET, id, code, shown.plusSeconds(29), 90), "while it is on screen");
    assertTrue(RotatingQr.accepts(SECRET, id, code, shown.plusSeconds(90), 90), "90 seconds after it first appeared");
    assertFalse(RotatingQr.accepts(SECRET, id, code, shown.plusSeconds(91), 90), "one second later it has expired");
    assertTrue(RotatingQr.accepts(SECRET, id, code, shown.plusSeconds(600), 600));
    assertFalse(RotatingQr.accepts(SECRET, id, code, shown.minusSeconds(1), 90), "a code from the future is refused");
    assertFalse(RotatingQr.accepts(SECRET, id, code.toLowerCase(), shown, 90));
    assertFalse(RotatingQr.accepts(SECRET, id, "AAAAAAAA", shown, 90));
    assertFalse(RotatingQr.accepts(SECRET, id, null, shown, 90));
    assertFalse(RotatingQr.accepts(null, id, code, shown, 90));
  }

  @Test void anOfficerRunsARotatingEventEndToEnd() throws Exception {
    var clock = database.clock();
    var db = database.db();
    String lasting = "/check-in/" + database.bean(EventService.class).share(event).get("token");
    as(president);
    setMode("ROTATING").andExpect(status().isOk()).andExpect(jsonPath("$.qrMode").value("ROTATING"));
    assertEquals(32, db.queryForObject("SELECT length(rotation_secret) FROM events WHERE id = ?", Integer.class, event));
    assertEquals(1, db.queryForObject("SELECT count(*) FROM audit_log WHERE action = 'QR_MODE_CHANGED'", Integer.class));
    assertEquals("ROTATING", ((Map<?, ?>) database.bean(OfficerService.class).event(event).get("event")).get("qr_mode"), "officer pages know the mode");

    clock.set("2026-11-10T18:00:10Z");
    var current = rotating();
    assertTrue(current.get("url").asString().matches("https://example\\.test/check-in/[A-Za-z0-9_-]{43}\\?c=[A-Z2-7]{8}"), current.toString());
    assertEquals("2026-11-10T18:00:30Z", current.get("expiresAt").asString(), "the code changes at the next 30-second mark");
    assertEquals("2026-11-10T18:00:10Z", current.get("serverTime").asString());
    String code = path(current);

    var late = database.member("Late Member", "member");
    var away = database.member("Away Member", "member");
    clock.set("2026-11-10T18:01:20Z"); // the code first appeared 80 seconds ago: still within 90
    checkIn(member, code).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACCEPTED"));
    clock.set("2026-11-10T18:01:31Z"); // 91 seconds: the screenshot no longer works
    checkIn(late, code).andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("CODE_EXPIRED"))
        .andExpect(jsonPath("$.message").value("This code has expired. Scan the code on the screen again."));
    checkIn(away, lasting).andExpect(jsonPath("$.code").value("CODE_EXPIRED")); // printed QR codes and shared links stop working
    checkIn(member, lasting).andExpect(jsonPath("$.status").value("ALREADY_RECORDED")); // never a second credit, never a false alarm
    assertEquals(1, db.queryForObject("SELECT count(*) FROM attendance WHERE event_id = ?", Integer.class, event));

    as(president);
    checkIn(late, path(rotating())).andExpect(jsonPath("$.status").value("ACCEPTED")); // scanning the screen again works

    database.bean(Settings.class).set(president, Settings.ROTATING_QR_GRACE_SECONDS, "600");
    checkIn(away, code).andExpect(jsonPath("$.status").value("ACCEPTED")); // officers can allow a longer grace period
  }

  @Test void theQrImageCarriesTheCurrentAddress() throws Exception {
    as(president);
    setMode("ROTATING").andExpect(status().isOk());
    byte[] png = mvc.perform(get("/api/officer/events/" + event + "/qr?rotating=1")).andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store")).andReturn().getResponse().getContentAsByteArray();
    var image = ImageIO.read(new ByteArrayInputStream(png));
    // The server draws a clean, upright code, so read it as one. Without PURE_BARCODE, ZXing hunts for the corner squares
    // as if in a camera photo, and about 1 address in 160 (the token and code are random) hides them from it: NotFoundException.
    var bitmap = new BinaryBitmap(new HybridBinarizer(new BufferedImageLuminanceSource(image)));
    String scanned = new MultiFormatReader().decode(bitmap, Map.of(DecodeHintType.PURE_BARCODE, true)).getText();
    assertEquals(rotating().get("url").asString(), scanned);
  }

  @Test void staticEventsBehaveExactlyAsBeforeAndIgnoreCodes() throws Exception {
    as(president);
    String lasting = "/check-in/" + database.bean(EventService.class).share(event).get("token");
    mvc.perform(get("/api/officer/events/" + event + "/rotating")).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOT_ROTATING"));
    checkIn(member, lasting + "?c=AAAAAAAA").andExpect(jsonPath("$.status").value("ACCEPTED"));

    as(president);
    setMode("ROTATING");
    byte[] secret = database.db().queryForObject("SELECT rotation_secret FROM events WHERE id = ?", byte[].class, event);
    setMode("STATIC").andExpect(jsonPath("$.qrMode").value("STATIC"));
    checkIn(database.member("Second Member", "member"), lasting).andExpect(jsonPath("$.status").value("ACCEPTED")); // the lasting link works again
    as(president);
    setMode("ROTATING");
    assertArrayEquals(secret, database.db().queryForObject("SELECT rotation_secret FROM events WHERE id = ?", byte[].class, event), "made once");
    assertEquals(3, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'QR_MODE_CHANGED'", Integer.class));
    setMode("ROTATING");
    assertEquals(3, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'QR_MODE_CHANGED'", Integer.class), "no change, no entry");
    setMode("SOMETIMES").andExpect(status().isUnprocessableEntity());
  }

  @Test void onlyOfficersWhoRunTheEventCanSwitchOrShowTheCode() throws Exception {
    for (var who : List.of(member, social)) {
      as(who);
      setMode("ROTATING").andExpect(status().isForbidden());
      mvc.perform(get("/api/officer/events/" + event + "/rotating")).andExpect(status().isForbidden());
      mvc.perform(get("/api/officer/events/" + event + "/qr?rotating=1")).andExpect(status().isForbidden());
    }
    assertEquals("STATIC", database.db().queryForObject("SELECT qr_mode FROM events WHERE id = ?", String.class, event));
    assertEquals(0, database.db().queryForObject("SELECT count(*) FROM audit_log WHERE action = 'QR_MODE_CHANGED'", Integer.class));

    as(president);
    UUID calendar = database.bean(EventService.class).create(president, new EventService.CreateEvent("Game night", semester, null, 0,
        Instant.parse("2026-11-12T00:00:00Z"), Instant.parse("2026-11-12T02:00:00Z"))).id();
    database.db().update("UPDATE events SET kind = 'CALENDAR' WHERE id = ?", calendar);
    mvc.perform(post("/api/officer/events/" + calendar + "/qr-mode").contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"ROTATING\"}"))
        .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("CALENDAR_ONLY"));
  }
}
