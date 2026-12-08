import {useCallback, useSyncExternalStore} from 'react';
import {api, ApiError} from '@/lib/api';

/**
 * How often a query refreshes while its screen is open. Every call site picks a tier on purpose. Whatever the tier, a
 * query also refreshes on refresh() after an action, when you return to the app, and when the device is back online.
 */
export const LIVE = 5_000; // officer views of an event whose check-in window is open right now
export const ACTIVE = 30_000; // officer request queues and the notification bell
export const CALM = 120_000; // member pages: progress, events, group, history
export const ONCE = 0; // rarely-changing data: load once
export type Tier = typeof LIVE | typeof ACTIVE | typeof CALM | typeof ONCE;

/** After a failed load the wait doubles (2×, 4× …) up to this, so a sleeping or broken server isn't hammered. */
export const BACKOFF_LIMIT = 120_000;

export type LiveResult<T> = {data: T | null; error: string; updatedAt: Date | null};
const EMPTY: LiveResult<never> = {data: null, error: '', updatedAt: null};

type Entry = {
  result: LiveResult<unknown>;
  tiers: Map<() => void, Tier>; // each subscriber's change listener, and the tier it asked for
  loading: Promise<void> | null;
  version: number; // goes up with every load; only the newest load's answer counts
  failures: number; // in a row, for the backoff
  denied: boolean; // 401 or 403: no more polling until a fresh load
  timer?: ReturnType<typeof setTimeout>;
};

/**
 * Shared queries: however many components on screen ask for the same path, one request serves them all, refreshed at
 * the fastest tier any of them asked for. `paused` says when polling should wait (app hidden or offline); call
 * resume() when that ends.
 */
export function createLiveStore(get: (path: string) => Promise<unknown>, paused: () => boolean) {
  const entries = new Map<string, Entry>();

  function schedule(path: string, entry: Entry) {
    clearTimeout(entry.timer);
    const tiers = [...entry.tiers.values()].filter((tier) => tier !== ONCE);
    if (!tiers.length || entry.denied || paused()) return;
    const every = Math.min(...tiers);
    const wait = entry.failures ? Math.min(every * 2 ** entry.failures, BACKOFF_LIMIT) : every;
    entry.timer = setTimeout(() => void load(path), wait);
  }

  /** Loads a path now, or joins the load already on its way. `fresh` always starts a new one (after an action). */
  function load(path: string, fresh = false): Promise<void> {
    const entry = entries.get(path);
    if (!entry || (!fresh && (entry.loading || entry.denied))) return entry?.loading ?? Promise.resolve();
    clearTimeout(entry.timer);
    if (paused()) return Promise.resolve();
    const version = ++entry.version;
    const done = (update: Pick<Entry, 'result' | 'failures' | 'denied'>) => {
      if (version !== entry.version) return; // a newer load answers instead, or nobody is listening any more
      Object.assign(entry, update, {loading: null});
      entry.tiers.forEach((_, notify) => notify());
      schedule(path, entry);
    };
    entry.loading = get(path).then(
      (data) => done({result: {data, error: '', updatedAt: new Date()}, failures: 0, denied: false}),
      (e: Error) => {
        const denied = e instanceof ApiError && (e.status === 401 || e.status === 403);
        // Keep showing the last good data, unless access was taken away.
        done({result: {...entry.result, data: denied ? null : entry.result.data, error: e.message}, failures: entry.failures + 1, denied});
      },
    );
    return entry.loading;
  }

  /** Starts using a path at a tier; returns the function that stops. */
  function subscribe(path: string, tier: Tier, notify: () => void): () => void {
    const entry = entries.get(path) ?? {result: EMPTY, tiers: new Map(), loading: null, version: 0, failures: 0, denied: false};
    // Components already on screen share what is there or on its way. A path nobody was using (new, or left behind
    // by the screen just closed) loads again, so a newly opened screen never starts from old data.
    const unused = entry.tiers.size === 0;
    entries.set(path, entry);
    entry.tiers.set(notify, tier);
    if (unused) void load(path);
    else if (!entry.loading) schedule(path, entry); // may poll faster now
    return () => {
      entry.tiers.delete(notify);
      schedule(path, entry);
      // Forget the path a moment later if nobody uses it: a component that only changed tier is back by then.
      setTimeout(() => {
        if (entry.tiers.size || entries.get(path) !== entry) return;
        entry.version++;
        entries.delete(path);
      });
    };
  }

  return {
    subscribe,
    load,
    read: (path: string) => entries.get(path)?.result ?? EMPTY,
    /** Refreshes every path in use. */
    resume: () => entries.forEach((_, path) => void load(path)),
    /** Resolves once every load on its way now has answered or failed. */
    settled: () => Promise.all([...entries.values()].map((entry) => entry.loading)).then(() => undefined),
  };
}

const store = createLiveStore((path) => api.get(path), () => document.hidden || !navigator.onLine);
// Catch up the moment the app is shown again or the device is back online. (Unit tests run without a window.)
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) store.resume();
  });
  window.addEventListener('online', store.resume);
}

/** Resolves once every query loading now has answered or failed: the launch screen waits for the first screen's data. */
export const liveQueriesSettled = store.settled;

/**
 * Loads `path` (null: nothing yet) and keeps it fresh at `tier`, which may depend on the data (e.g. LIVE only while an
 * event's check-in window is open). The last data stays on screen during a refresh and after a failed one.
 */
export function useLiveQuery<T>(path: string | null, tier: Tier | ((data: T | null) => Tier)) {
  const read = () => (path ? store.read(path) : EMPTY) as LiveResult<T>;
  const every = typeof tier === 'function' ? tier(read().data) : tier;
  const subscribe = useCallback((notify: () => void) => (path ? store.subscribe(path, every, notify) : () => {}), [path, every]);
  const result = useSyncExternalStore(subscribe, read);
  const refresh = useCallback(() => {
    if (path) void store.load(path, true);
  }, [path]);
  return {...result, every, refresh};
}
