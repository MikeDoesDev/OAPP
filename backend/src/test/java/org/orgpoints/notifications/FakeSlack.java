package org.orgpoints.notifications;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * A stand-in for slack.com/api on localhost (T17), so tests never call Slack. It knows a few workspace users by email,
 * records every call, and answers chat.postMessage from a script (default: ok).
 */
final class FakeSlack implements AutoCloseable {
  static final String TOKEN = "xoxb-test-only";

  /** One call: the API method, the email looked up or the message JSON, and the Authorization header. */
  record Call(String method, String email, JsonNode message, String authorization) {}

  /** A scripted answer: HTTP status, Retry-After (or null) and the JSON body. */
  record Answer(int status, String retryAfter, String body) {
    static Answer error(String code) { return new Answer(200, null, "{\"ok\":false,\"error\":\"" + code + "\"}"); }
    static Answer rateLimited(String seconds) { return new Answer(429, seconds, "{\"ok\":false,\"error\":\"ratelimited\"}"); }
  }

  final Map<String, String> users = new ConcurrentHashMap<>();
  final List<Call> calls = new CopyOnWriteArrayList<>();
  final Deque<Answer> posts = new ArrayDeque<>();
  private final HttpServer server;
  private final ObjectMapper json = new ObjectMapper();

  FakeSlack() throws Exception {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext("/api/", exchange -> {
      String method = exchange.getRequestURI().getPath().substring("/api/".length());
      String auth = exchange.getRequestHeaders().getFirst("Authorization");
      Answer answer;
      if (method.equals("users.lookupByEmail")) {
        String email = URLDecoder.decode(exchange.getRequestURI().getRawQuery().replaceFirst("^email=", ""), StandardCharsets.UTF_8);
        calls.add(new Call(method, email, null, auth));
        String id = users.get(email);
        answer = id == null ? Answer.error("users_not_found")
            : new Answer(200, null, "{\"ok\":true,\"user\":{\"id\":\"" + id + "\",\"deleted\":" + id.equals("UDELETED") + "}}");
      } else {
        calls.add(new Call(method, null, json.readTree(exchange.getRequestBody().readAllBytes()), auth));
        synchronized (posts) {
          answer = posts.isEmpty() ? new Answer(200, null, "{\"ok\":true}") : posts.poll();
        }
      }
      byte[] body = answer.body().getBytes(StandardCharsets.UTF_8);
      if (answer.retryAfter() != null) exchange.getResponseHeaders().add("Retry-After", answer.retryAfter());
      exchange.getResponseHeaders().add("Content-Type", "application/json");
      exchange.sendResponseHeaders(answer.status(), body.length);
      exchange.getResponseBody().write(body);
      exchange.close();
    });
    server.start();
  }

  SlackApi api() {
    return api(TOKEN);
  }

  SlackApi api(String token) {
    return new SlackApi("http://127.0.0.1:" + server.getAddress().getPort() + "/api", token, HttpClient.newHttpClient());
  }

  void answer(Answer... answers) {
    synchronized (posts) {
      posts.addAll(List.of(answers));
    }
  }

  /** Messages sent: "<Slack user>:<text>". */
  List<String> messages() {
    return calls.stream().filter(c -> c.method().equals("chat.postMessage"))
        .map(c -> c.message().get("channel").asString() + ":" + c.message().get("text").asString()).toList();
  }

  @Override
  public void close() {
    server.stop(0);
  }
}
