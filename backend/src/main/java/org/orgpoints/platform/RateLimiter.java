package org.orgpoints.platform;

import java.time.Clock;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Fixed one-minute windows per (rule, caller). In-memory: right for a single server instance, which is the
 * launch setup. If the app is ever scaled to several instances, move this to a shared store.
 */
public class RateLimiter {
  public enum Rule {
    SIGN_IN(20), CHECK_IN(30), UPLOAD(10), WRITE(120), READ(600);
    final int perMinute;
    Rule(int perMinute) { this.perMinute = perMinute; }
  }

  private record Key(Rule rule, String caller, long minute) {}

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
    int n = counts.computeIfAbsent(new Key(rule, caller, minute), k -> new AtomicInteger()).incrementAndGet();
    if (n <= rule.perMinute) return 0;
    return Math.max(1, 60 - (now / 1000) % 60);
  }

  private void sweep(long minute) {
    if (minute == lastSweep) return;
    lastSweep = minute;
    counts.keySet().removeIf(k -> k.minute() < minute);
  }

  int trackedKeys() {
    return counts.size();
  }
}
