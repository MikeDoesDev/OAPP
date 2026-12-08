import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {ApiError} from './api';
import {ACTIVE, BACKOFF_LIMIT, CALM, createLiveStore, LIVE, ONCE} from './useLiveQuery';

/** A store whose server answers instantly (or fails, while `failing` is set), recording every request. */
function fakeServer() {
  const server = {
    requests: [] as string[],
    failing: null as ApiError | null,
    paused: false,
    answer: 1,
  };
  const store = createLiveStore(
    async (path) => {
      server.requests.push(path);
      if (server.failing) throw server.failing;
      return {path, answer: server.answer};
    },
    () => server.paused,
  );
  return {server, store};
}

/** Lets fake time pass, including the promises that settle along the way. */
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('tiers', () => {
  it('are 5 seconds, 30 seconds, 2 minutes, and once', () => {
    expect([LIVE, ACTIVE, CALM, ONCE]).toEqual([5_000, 30_000, 120_000, 0]);
  });

  it('refresh a query at its tier while it is in use', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/a', ACTIVE, () => {});
    await wait(0);
    expect(server.requests).toHaveLength(1);
    await wait(ACTIVE - 1);
    expect(server.requests).toHaveLength(1);
    await wait(1);
    expect(server.requests).toHaveLength(2);
    await wait(2 * ACTIVE);
    expect(server.requests).toHaveLength(4);
  });

  it('load ONCE queries one time and never poll them', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/settings', ONCE, () => {});
    await wait(10 * CALM);
    expect(server.requests).toEqual(['/settings']);
  });

  it('use the fastest tier any user of the path asked for, and slow down when that user leaves', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/queue', CALM, () => {});
    const stopFast = store.subscribe('/queue', ACTIVE, () => {});
    await wait(0);
    await wait(ACTIVE);
    expect(server.requests).toHaveLength(2);
    stopFast();
    await wait(ACTIVE);
    expect(server.requests).toHaveLength(2);
    await wait(CALM - ACTIVE);
    expect(server.requests).toHaveLength(3);
  });

  it('stop polling once nobody uses the path', async () => {
    const {server, store} = fakeServer();
    const stop = store.subscribe('/a', LIVE, () => {});
    await wait(0);
    stop();
    await wait(CALM);
    expect(server.requests).toHaveLength(1);
    expect(store.read('/a').data).toBeNull(); // forgotten, so the next screen starts fresh
  });
});

describe('sharing', () => {
  it('serves every component that asks for the same path with one request', async () => {
    const {server, store} = fakeServer();
    const seen: string[] = [];
    store.subscribe('/events', CALM, () => seen.push('progress'));
    store.subscribe('/events', CALM, () => seen.push('this week'));
    await wait(0);
    expect(server.requests).toEqual(['/events']);
    expect(seen).toEqual(['progress', 'this week']);
    expect(store.read('/events').data).toEqual({path: '/events', answer: 1});
  });

  it('keeps different paths apart', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/a', CALM, () => {});
    store.subscribe('/b', CALM, () => {});
    await wait(0);
    expect(server.requests).toEqual(['/a', '/b']);
  });

  it('keeps the data when a component only changes its tier', async () => {
    const {server, store} = fakeServer();
    const stop = store.subscribe('/attendance', LIVE, () => {});
    await wait(0);
    stop();
    store.subscribe('/attendance', CALM, () => {});
    expect(store.read('/attendance').data).toEqual({path: '/attendance', answer: 1});
    await wait(LIVE);
    await wait(LIVE);
    expect(server.requests).toHaveLength(2); // the re-subscribe refreshed once; no LIVE polling any more
  });

  it('loads again for a newly opened screen, even if the screen just closed used the same path', async () => {
    const {server, store} = fakeServer();
    const stop = store.subscribe('/onboarding', ONCE, () => {});
    await wait(0);
    server.answer = 2; // e.g. the member un-hid the checklist, then opened Progress
    stop();
    store.subscribe('/onboarding', ONCE, () => {});
    await wait(0);
    expect(server.requests).toHaveLength(2);
    expect(store.read('/onboarding').data).toEqual({path: '/onboarding', answer: 2});
  });

  it('gives a component that arrives later the answer already there, without another request', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/onboarding', ONCE, () => {});
    await wait(0);
    store.subscribe('/onboarding', ONCE, () => {});
    await wait(CALM);
    expect(server.requests).toEqual(['/onboarding']);
    expect(store.read('/onboarding').data).toEqual({path: '/onboarding', answer: 1});
  });

  it('polls faster at once when a component that needs it joins', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/requests', CALM, () => {});
    await wait(0);
    store.subscribe('/requests', ACTIVE, () => {});
    await wait(ACTIVE);
    expect(server.requests).toHaveLength(2);
  });
});

describe('refresh after an action', () => {
  it('loads at once and shares the answer with every user of the path', async () => {
    const {server, store} = fakeServer();
    const seen: number[] = [];
    store.subscribe('/requests', ACTIVE, () => seen.push(1));
    store.subscribe('/requests', ACTIVE, () => seen.push(2));
    await wait(0);
    server.answer = 2;
    await store.load('/requests', true);
    expect(server.requests).toHaveLength(2);
    expect(store.read('/requests').data).toEqual({path: '/requests', answer: 2});
    expect(seen).toEqual([1, 2, 1, 2]);
  });

  it('wins over a slower load that started before the action', async () => {
    let release: (value: unknown) => void = () => {};
    const answers = [new Promise((resolve) => (release = resolve)), Promise.resolve('after the action')];
    const store = createLiveStore(() => answers.shift()!, () => false);
    store.subscribe('/a', CALM, () => {});
    await store.load('/a', true);
    release('before the action');
    await wait(0);
    expect(store.read('/a').data).toBe('after the action');
  });

  it('restarts the wait, so the next poll comes a full tier later', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/a', ACTIVE, () => {});
    await wait(ACTIVE - 1_000);
    await store.load('/a', true);
    await wait(ACTIVE - 1);
    expect(server.requests).toHaveLength(2);
    await wait(1);
    expect(server.requests).toHaveLength(3);
  });
});

describe('backing off', () => {
  it('waits 2×, 4× … after failures, up to 2 minutes, and keeps the last data with the error', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/live', LIVE, () => {});
    await wait(0);
    server.failing = new ApiError(503, 'The server is waking up.');
    const times: number[] = [];
    const start = Date.now();
    while (times.length < 7) {
      const before = server.requests.length;
      await wait(1_000);
      if (server.requests.length > before) times.push((Date.now() - start) / 1_000);
    }
    // First failure at 5 s, then 10, 20, 40, 80 seconds, then never more than 120 seconds apart.
    expect(times).toEqual([5, 15, 35, 75, 155, 275, 395]);
    expect(BACKOFF_LIMIT).toBe(120_000);
    expect(store.read('/live')).toMatchObject({data: {path: '/live'}, error: 'The server is waking up.'});
  });

  it('goes back to the normal tier after one success', async () => {
    const {server, store} = fakeServer();
    server.failing = new ApiError(0, 'Could not reach the server.');
    store.subscribe('/live', LIVE, () => {});
    await wait(0); // fails: next try in 10 seconds
    await wait(2 * LIVE); // fails again: next try in 20 seconds
    server.failing = null;
    await wait(4 * LIVE); // succeeds
    expect(store.read('/live').error).toBe('');
    const before = server.requests.length;
    await wait(LIVE);
    expect(server.requests.length).toBe(before + 1);
  });

  it('stops polling when access is refused, until a fresh load', async () => {
    const {server, store} = fakeServer();
    store.subscribe('/officer', LIVE, () => {});
    await wait(0);
    server.failing = new ApiError(403, 'Officers only.');
    await wait(LIVE);
    expect(store.read('/officer')).toMatchObject({data: null, error: 'Officers only.'});
    await wait(CALM);
    expect(server.requests).toHaveLength(2);
    server.failing = null;
    await store.load('/officer', true);
    await wait(LIVE);
    expect(server.requests).toHaveLength(4);
  });
});

describe('hidden or offline', () => {
  it("doesn't poll while paused, and catches up at once on resume", async () => {
    const {server, store} = fakeServer();
    store.subscribe('/a', LIVE, () => {});
    store.subscribe('/b', CALM, () => {});
    await wait(0);
    server.paused = true;
    await wait(10 * CALM);
    expect(server.requests).toEqual(['/a', '/b']);
    server.paused = false;
    store.resume();
    await wait(0);
    expect(server.requests).toEqual(['/a', '/b', '/a', '/b']);
    await wait(LIVE);
    expect(server.requests).toHaveLength(5);
  });
});

describe('settled', () => {
  it('waits for every load on its way, answered or failed, and not for later polls', async () => {
    const answers = new Map<string, {ok: (v: unknown) => void; fail: (e: Error) => void}>();
    const store = createLiveStore((path) => new Promise((ok, fail) => answers.set(path, {ok, fail})), () => false);
    store.subscribe('/progress', CALM, () => {});
    store.subscribe('/events', CALM, () => {});
    let settled = false;
    void store.settled().then(() => (settled = true));
    answers.get('/progress')!.ok({points: 1});
    await wait(0);
    expect(settled).toBe(false);
    answers.get('/events')!.fail(new ApiError(500, 'The server had a problem.'));
    await wait(0);
    expect(settled).toBe(true);
    await expect(store.settled()).resolves.toBeUndefined(); // nothing loading: at once
  });
});
