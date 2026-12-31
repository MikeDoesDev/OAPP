package org.orgpoints.platform;

import java.time.Clock;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Fixed windows per (rule, caller): one minute, or an hour for the phone-notification test. In-memory: right for a single server instance, which is the
 * launch setup. If the app is ever scaled to several instances, move this to a shared store.
 */
public class RateLimiter {
  public enum Rule {
    // Sign-in is counted per address, and a whole meeting on one Wi-Fi network can share an address: leave room for it.
    SIGN_IN(300), CHECK_IN(30), UPLOAD(10), WRITE(120), READ(600), PUSH_TEST(3, 60);
    final int limit;
    final int minutes;
    Rule(int perMinute) { this(perMinute, 1); }
    Rule(int limit, int minutes) { this.limit = limit; this.minutes = minutes; }
  }

  private record Key(Rule rule, String caller, long window) {}

  private final Clock clock;
  private final Map<Key, AtomicInteger> counts = new ConcurrentHashMap<>();
  private volatile long lastSweep;

  public RateLimiter(Clock clock) {
    this.clock = clock;
  }

  /** Records one request; returns seconds until the window resets when the caller is over the limit, else 0. */
  public long hit(Rule rule, String caller) {
    long now = clock.millis();
    long minute = now / 60_000;
    sweep(minute);
    long windowSeconds = rule.minutes * 60L;
    int n = counts.computeIfAbsent(new Key(rule, caller, now / 1000 / windowSeconds), k -> new AtomicInteger()).incrementAndGet();
    if (n <= rule.limit) return 0;
    return Math.max(1, windowSeconds - (now / 1000) % windowSeconds);
  }

  private void sweep(long minute) {
    if (minute == lastSweep) return;
    lastSweep = minute;
    counts.keySet().removeIf(k -> k.window() < minute / k.rule().minutes);
  }

  int trackedKeys() {
    return counts.size();
  }
}
