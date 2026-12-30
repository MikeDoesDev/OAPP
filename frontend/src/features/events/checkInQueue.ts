import {ApiError} from '@/lib/api';
import type {CheckInResult} from '@/features/events/api';

/*
 * Check-ins saved on this phone while the network was down (T14).
 *
 * When submitting a check-in can't reach the server, the check-in screen saves it here and tells the member they are
 * NOT checked in yet. The app sends it again when signal returns, and only for the member who saved it. The server
 * still decides everything by its own clock (window, password, code); nothing here sends a time. An entry is dropped
 * when the server accepts it, and after 12 hours. The password is kept only while the entry can still be sent.
 */

export const QUEUE_KEY = 'oa-pending-checkins';
export const EXPIRES_AFTER_MS = 12 * 60 * 60 * 1000;

/** Why the server turned a saved check-in down. The entry stops being sent and waits for the member to see it. */
export type Problem = 'closed' | 'password' | 'code-expired' | 'failed';

export type PendingCheckIn = {
  memberId: string;
  token: string;
  /** The event password, when the event has one. Cleared once the entry is sent, refused or expired. */
  password?: string;
  /** The rotating QR code (?c=), when the event shows one on a screen. */
  code?: string | null;
  /** When it was saved, by this phone's clock. Only used to forget it after 12 hours; never sent. */
  savedAt: number;
  /** For messages while the event itself can't be loaded. Both are '' when the link was opened with no signal (T48). */
  title: string;
  eventId: string;
  problem?: Problem;
  /** The server's message for a 'failed' entry. */
  message?: string;
};

/** What to do with a saved check-in after a failed send. */
export type Outcome = {kind: 'retry'} | {kind: 'signed-out'} | {kind: 'problem'; problem: Problem; message: string};

/* ---------- Pure rules ---------- */

export const isExpired = (entry: PendingCheckIn, now: number) => now - entry.savedAt >= EXPIRES_AFTER_MS || entry.savedAt > now + EXPIRES_AFTER_MS;

const sameEntry = (a: Pick<PendingCheckIn, 'memberId' | 'token'>, b: Pick<PendingCheckIn, 'memberId' | 'token'>) =>
  a.memberId === b.memberId && a.token === b.token;

/** Adds a check-in, replacing any earlier one by the same member for the same event. */
export const upsert = (list: PendingCheckIn[], entry: PendingCheckIn) => [...list.filter((e) => !sameEntry(e, entry)), entry];

/** A member's own saved check-ins. Nobody else's are ever shown or sent. */
export const mine = (list: PendingCheckIn[], memberId: string) => list.filter((e) => e.memberId === memberId);

/** The member's check-ins still waiting to be sent: not yet refused by the server. */
export const waiting = (list: PendingCheckIn[], memberId: string) => mine(list, memberId).filter((e) => !e.problem);

/** Marks an entry refused and forgets its password: it will not be sent again. */
export const refuse = (list: PendingCheckIn[], key: Pick<PendingCheckIn, 'memberId' | 'token'>, problem: Problem, message = '') =>
  list.map((e) => {
    if (!sameEntry(e, key)) return e;
    const {password: _password, ...rest} = e;
    return {...rest, problem, ...(message ? {message} : {})};
  });

/** Sorts a failed send: keep trying (no signal, or the server is waking), wait for sign-in, or tell the member. */
export function outcomeOf(error: unknown): Outcome {
  if (!(error instanceof ApiError)) return {kind: 'retry'};
  if (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504 || error.code === 'RATE_LIMITED') return {kind: 'retry'};
  if (error.status === 401) return {kind: 'signed-out'};
  if (error.code === 'CHECK_IN_CLOSED') return {kind: 'problem', problem: 'closed', message: error.message};
  if (error.code === 'INCORRECT_PASSWORD') return {kind: 'problem', problem: 'password', message: error.message};
  if (error.code === 'CODE_EXPIRED') return {kind: 'problem', problem: 'code-expired', message: error.message};
  return {kind: 'problem', problem: 'failed', message: error.message};
}

/** Only well-formed entries from storage; anything else (an older format, a hand edit) is dropped. */
function parse(raw: string | null): PendingCheckIn[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter(
          (e): e is PendingCheckIn =>
            typeof e === 'object' && e !== null && typeof e.memberId === 'string' && typeof e.token === 'string' && typeof e.savedAt === 'number'
            && typeof e.title === 'string' && typeof e.eventId === 'string',
        )
      : [];
  } catch {
    return [];
  }
}

/* ---------- Storage ---------- */

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // storage blocked: nothing can be saved, and the screen says so
  }
}

const listeners = new Set<() => void>();

/** Called whenever the saved list changes (on this page). */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The saved check-ins, minus expired ones (which are deleted, password and all). */
export function read(now = Date.now(), store = storage()): PendingCheckIn[] {
  if (!store) return [];
  const all = parse(store.getItem(QUEUE_KEY));
  const kept = all.filter((e) => !isExpired(e, now));
  if (kept.length !== all.length) write(kept, store);
  return kept;
}

function write(list: PendingCheckIn[], store = storage()): boolean {
  if (!store) return false;
  try {
    if (list.length === 0) store.removeItem(QUEUE_KEY);
    else store.setItem(QUEUE_KEY, JSON.stringify(list));
  } catch {
    return false;
  }
  listeners.forEach((listener) => listener());
  return true;
}

/** Saves a check-in to send later. False when this browser can't store it (private mode, storage full). */
export const save = (entry: PendingCheckIn, store = storage()) => write(upsert(read(Date.now(), store), entry), store);

/** Forgets a saved check-in (sent, or seen by the member after the server refused it). */
export const remove = (key: Pick<PendingCheckIn, 'memberId' | 'token'>, store = storage()) =>
  write(read(Date.now(), store).filter((e) => !sameEntry(e, key)), store);

/* ---------- Sending ---------- */

type Send = (entry: PendingCheckIn) => Promise<CheckInResult>;

let sending = false;
let signedOut = false;

/** True after a send found the session had ended; cleared by the next send that reaches a signed-in server. */
export const needsSignIn = () => signedOut;

/**
 * Sends the member's waiting check-ins, one at a time, each with a fresh CSRF token (the api layer fetches one per
 * write). Stops at the first that can't reach the server, so a dead connection costs one request per round.
 * `accepted` hears about each check-in the server recorded.
 */
export async function sendWaiting(memberId: string, send: Send, accepted: (entry: PendingCheckIn, result: CheckInResult) => void, store = storage()) {
  if (sending) return;
  sending = true;
  try {
    for (const entry of waiting(read(Date.now(), store), memberId)) {
      try {
        const result = await send(entry);
        setSignedOut(false);
        remove(entry, store);
        accepted(entry, result);
      } catch (error) {
        const outcome = outcomeOf(error);
        if (outcome.kind === 'retry') break;
        if (outcome.kind === 'signed-out') {
          setSignedOut(true);
          break;
        }
        setSignedOut(false);
        write(refuse(read(Date.now(), store), entry, outcome.problem, outcome.message), store);
      }
    }
  } finally {
    sending = false;
  }
}

function setSignedOut(value: boolean) {
  if (signedOut === value) return;
  signedOut = value;
  listeners.forEach((listener) => listener());
}
