import {describe, expect, it} from 'vitest';
import {ApiError} from '@/lib/api';
import {EXPIRES_AFTER_MS, QUEUE_KEY, needsSignIn, outcomeOf, read, remove, save, sendWaiting, waiting, type PendingCheckIn} from './checkInQueue';

/** localStorage stand-in: the tests run outside a browser. */
function fakeStore() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const entry = (extra: Partial<PendingCheckIn> = {}): PendingCheckIn => ({
  memberId: 'alex', token: 'tok-1', password: 'gigem', code: null, savedAt: Date.now(), title: 'Firesides', eventId: 'e1', ...extra,
});

const accepted = {status: 'ACCEPTED' as const, awardedPoints: 2};

describe('saving check-ins on the phone', () => {
  it('keeps one entry per member and event, replacing an earlier one', () => {
    const store = fakeStore();
    save(entry({password: 'old'}), store);
    save(entry({password: 'new'}), store);
    save(entry({token: 'tok-2'}), store);
    save(entry({memberId: 'ben'}), store);
    expect(read(Date.now(), store).map((e) => [e.memberId, e.token, e.password])).toEqual([
      ['alex', 'tok-1', 'new'], ['alex', 'tok-2', 'gigem'], ['ben', 'tok-1', 'gigem'],
    ]);
  });

  it('forgets an entry, password and all, 12 hours after it was saved', () => {
    const store = fakeStore();
    const savedAt = Date.parse('2026-12-10T18:00:00Z');
    save(entry({savedAt}), store);
    expect(read(savedAt + EXPIRES_AFTER_MS - 1, store)).toHaveLength(1);
    expect(read(savedAt + EXPIRES_AFTER_MS, store)).toEqual([]);
    expect(store.data.has(QUEUE_KEY)).toBe(false);
  });

  it('ignores anything in storage that is not a saved check-in', () => {
    const store = fakeStore();
    store.setItem(QUEUE_KEY, '{"not":"a list"}');
    expect(read(Date.now(), store)).toEqual([]);
    store.setItem(QUEUE_KEY, JSON.stringify([{token: 'x'}, entry()]));
    expect(read(Date.now(), store)).toHaveLength(1);
    store.setItem(QUEUE_KEY, 'not json');
    expect(read(Date.now(), store)).toEqual([]);
  });

  it('removes a check-in once seen', () => {
    const store = fakeStore();
    save(entry(), store);
    remove({memberId: 'alex', token: 'tok-1'}, store);
    expect(read(Date.now(), store)).toEqual([]);
  });
});

describe('what a failed send means', () => {
  it.each([
    [new ApiError(0, 'offline'), 'retry'],
    [new ApiError(503, 'waking'), 'retry'],
    [new ApiError(429, 'busy', 'RATE_LIMITED'), 'retry'],
    [new Error('anything else'), 'retry'],
    [new ApiError(401, 'Sign in to continue.', 'UNAUTHENTICATED'), 'signed-out'],
  ])('%s → %s', (error, kind) => expect(outcomeOf(error).kind).toBe(kind));

  it.each([
    ['CHECK_IN_CLOSED', 410, 'closed'],
    ['INCORRECT_PASSWORD', 422, 'password'],
    ['CODE_EXPIRED', 422, 'code-expired'],
    ['PASSWORD_RATE_LIMITED', 429, 'failed'],
    ['ATTENDANCE_REVOKED', 409, 'failed'],
  ])('%s is a problem for the member: %s', (code, status, problem) =>
    expect(outcomeOf(new ApiError(status, 'The server said no.', code))).toEqual({kind: 'problem', problem, message: 'The server said no.'}));
});

describe('sending saved check-ins', () => {
  it('sends only the signed-in member’s own check-ins and forgets each one the server accepts', async () => {
    const store = fakeStore();
    save(entry(), store);
    save(entry({memberId: 'ben', token: 'tok-ben'}), store);
    const sent: string[] = [];
    const heard: string[] = [];
    await sendWaiting('alex', async (e) => (sent.push(e.token), accepted), (e, r) => heard.push(`${e.title}: ${r.status}`), store);
    expect(sent).toEqual(['tok-1']);
    expect(heard).toEqual(['Firesides: ACCEPTED']);
    // Alex's entry, with its password, is gone; Ben's waits for Ben.
    expect(read(Date.now(), store).map((e) => e.memberId)).toEqual(['ben']);
    expect(store.data.get(QUEUE_KEY)).not.toContain('"memberId":"alex"');
  });

  it('keeps everything, password included, while there is no signal, and stops at the first failure', async () => {
    const store = fakeStore();
    save(entry(), store);
    save(entry({token: 'tok-2'}), store);
    let calls = 0;
    await sendWaiting('alex', async () => { calls++; throw new ApiError(0, 'offline'); }, () => {}, store);
    expect(calls).toBe(1);
    expect(waiting(read(Date.now(), store), 'alex').map((e) => e.password)).toEqual(['gigem', 'gigem']);
  });

  it('keeps the check-in when the member is signed out, and says they must sign in', async () => {
    const store = fakeStore();
    save(entry(), store);
    await sendWaiting('alex', async () => { throw new ApiError(401, 'Sign in to continue.'); }, () => {}, store);
    expect(needsSignIn()).toBe(true);
    expect(waiting(read(Date.now(), store), 'alex')).toHaveLength(1);
    await sendWaiting('alex', async () => accepted, () => {}, store);
    expect(needsSignIn()).toBe(false);
  });

  it('stops sending a refused check-in and clears its password', async () => {
    const store = fakeStore();
    save(entry(), store);
    save(entry({token: 'tok-2'}), store);
    await sendWaiting('alex', async (e) => {
      if (e.token === 'tok-1') throw new ApiError(422, 'The event password is incorrect.', 'INCORRECT_PASSWORD');
      throw new ApiError(410, 'The check-in window is closed.', 'CHECK_IN_CLOSED');
    }, () => {}, store);
    const list = read(Date.now(), store);
    expect(list.map((e) => [e.token, e.problem])).toEqual([['tok-1', 'password'], ['tok-2', 'closed']]);
    expect(list.every((e) => e.password === undefined)).toBe(true);
    expect(store.data.get(QUEUE_KEY)).not.toContain('gigem');
    expect(waiting(list, 'alex')).toEqual([]);
  });
});
