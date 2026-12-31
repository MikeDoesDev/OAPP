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
/** A closed screen's data is kept this long, so going back to it shows the last answer at once while it refreshes. */
export const KEEP = 10 * 60_000;
/** At most this many closed screens' answers are kept; the oldest go first. */
export const KEEP_MAX = 40;
/** Data loaded ahead (prefetch) that is younger than this is shown without loading it again when its screen opens. */
export const PREFETCH_FRESH = 60_000;

export type LiveResult<T> = {data: T | null; error: string; updatedAt: Date | null};
const EMPTY: LiveResult<never> = {data: null, error: '', updatedAt: null};

type Entry = {
  result: LiveResult<unknown>;
  tiers: Map<() => void, Tier>; // each subscriber's change listener, and the tier it asked for
  loading: Promise<void> | null;
  version: number; // goes up with every load; only the newest load's answer counts
  failures: number; // in a row, for the backoff
  denied: boolean; // 401 or 403: no more polling until a fresh load
  prefetched: boolean; // loaded ahead, and no screen has used the answer yet
  lastUsed: number; // when the last screen using it closed (or it was prefetched)
  timer?: ReturnType<typeof setTimeout>;
};

/**
 * Shared queries: however many components on screen ask for the same path, one request serves them all, refreshed at
 * the fastest tier any of them asked for. `paused` says when polling should wait (app hidden or offline); call
 * resume() when that ends. A path nobody uses never polls, but its last answer is kept a while (KEEP), so a screen
 * opened again shows it at once and refreshes behind it.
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

  const newEntry = (): Entry => ({result: EMPTY, tiers: new Map(), loading: null, version: 0, failures: 0, denied: false, prefetched: false, lastUsed: 0});
  const freshPrefetch = (entry: Entry) =>
    entry.prefetched && entry.result.data !== null && !!entry.result.updatedAt && Date.now() - entry.result.updatedAt.getTime() < PREFETCH_FRESH;

  /** Forgets closed screens' answers that are too old, and the oldest beyond KEEP_MAX. */
  function prune() {
    const unused = [...entries].filter(([, entry]) => entry.tiers.size === 0).sort(([, a], [, b]) => b.lastUsed - a.lastUsed);
    unused.forEach(([path, entry], i) => {
      if (i < KEEP_MAX && Date.now() - entry.lastUsed < KEEP) return;
      clearTimeout(entry.timer);
      entry.version++; // an answer still on its way is ignored
      entries.delete(path);
    });
  }

  /** Starts using a path at a tier; returns the function that stops. */
  function subscribe(path: string, tier: Tier, notify: () => void): () => void {
    const entry = entries.get(path) ?? newEntry();
    // Components already on screen share what is there or on its way. A screen that opens shows what is kept from
    // last time and loads it again, so it never stays on old data; only a fresh prefetch, not yet seen, is used as is.
    const unused = entry.tiers.size === 0;
    entries.set(path, entry);
    entry.tiers.set(notify, tier);
    if (unused && !entry.loading && !freshPrefetch(entry)) void load(path, true);
    else if (!entry.loading) schedule(path, entry); // may poll faster now
    return () => {
      entry.tiers.delete(notify);
      schedule(path, entry);
      // A moment later, if nobody uses the path any more (a component that only changed tier is back by then), it
      // counts as closed: kept for a while, then forgotten.
      setTimeout(() => {
        if (entry.tiers.size || entries.get(path) !== entry) return;
        entry.prefetched = false; // seen now: next time it opens, it loads again
        entry.lastUsed = Date.now();
        prune();
      });
    };
  }

  /** Loads a path ahead of its screen (once, no polling), unless it is already in use or kept. */
  function prefetch(path: string): Promise<void> {
    if (entries.has(path)) return entries.get(path)!.loading ?? Promise.resolve();
    const entry = {...newEntry(), prefetched: true, lastUsed: Date.now()};
    entries.set(path, entry);
    prune();
    return load(path);
  }

  /**
   * Shows a change on screen before the server confirms it (an optimistic update): every user of the path sees it at
   * once, and the next load replaces it with the server's answer.
   */
  function change(path: string, update: (data: unknown) => unknown) {
    const entry = entries.get(path);
    if (!entry || entry.result.data === null) return;
    entry.result = {...entry.result, data: update(entry.result.data)};
    entry.tiers.forEach((_, notify) => notify());
  }

  const inUse = () => [...entries].filter(([, entry]) => entry.tiers.size > 0).map(([path]) => path);

  return {
    subscribe,
    load,
    prefetch,
    change,
    read: (path: string) => entries.get(path)?.result ?? EMPTY,
    /** Refreshes every path in use. */
    resume: () => inUse().forEach((path) => void load(path)),
    /** Loads every path in use again now (pull to refresh); resolves when they have all answered or failed. */
    refreshAll: () => Promise.all(inUse().map((path) => load(path, true))).then(() => undefined),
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
/** Loads a screen's first data ahead of time, while the app is idle (app/prefetch.ts). */
export const prefetchQuery = store.prefetch;
/** Loads everything on screen again (pull to refresh). */
export const refreshLiveQueries = store.refreshAll;

/**
 * Loads `path` (null: nothing yet) and keeps it fresh at `tier`, which may depend on the data (e.g. LIVE only while an
 * event's check-in window is open). The last data stays on screen during a refresh and after a failed one.
 */
export function useLiveQuery<T>(path: string | null, tier: Tier | ((data: T | null) => Tier)) {
  const read = () => (path ? store.read(path) : EMPTY) as LiveResult<T>;
  const every = typeof tier === 'function' ? tier(read().data) : tier;
  const subscribe = useCallback((notify: () => void) => (path ? store.subscribe(path, every, notify) : () => {}), [path, every]);
  const result = useSyncExternalStore(subscribe, read);
  /** Loads it again; resolves once it has answered or failed. */
  const refresh = useCallback(() => (path ? store.load(path, true) : Promise.resolve()), [path]);
  /**
   * A small action shown at once (cheers, reactions, marking read): `update` changes the data on screen, `save` tells
   * the server. Success loads the server's answer; failure puts back what was there and passes the error on.
   */
  const optimistic = useCallback(
    async (update: (data: T) => T, save: () => Promise<unknown>) => {
      if (!path) return;
      const before = store.read(path).data;
      store.change(path, (data) => update(data as T));
      try {
        await save();
      } catch (e) {
        store.change(path, () => before);
        throw e;
      } finally {
        void store.load(path, true);
      }
    },
    [path],
  );
  return {...result, every, refresh, optimistic};
}
