/*
 * Who last signed in on this phone (T48): the member id and name, nothing else.
 *
 * It answers one question, when a check-in link opens with no signal at all: whose check-in is being saved? It grants
 * nothing. The server still decides who is signed in, and a saved check-in is sent only while that same member is.
 * Forgotten on sign-out, when the server says the session is over, and when somebody else signs in. A member who
 * unticked "Keep me signed in" (a shared computer) is never remembered, nor is an alumnus, who can't check in.
 */

export const MEMBER_KEY = 'oa-remembered-member';
/** Set while the last sign-in here was with "Keep me signed in" unticked. */
export const SHARED_KEY = 'oa-shared-device';

export type RememberedMember = {id: string; name: string};
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Runs `use` with this browser's storage; undefined when storage is blocked or full (then nobody is remembered). */
function withStore<T>(store: Store | undefined, use: (store: Store) => T): T | undefined {
  try {
    return use(store ?? localStorage);
  } catch {
    return undefined;
  }
}

export const forget = (store?: Store) => void withStore(store, (s) => s.removeItem(MEMBER_KEY));

/** Called with the server's answer to "who is signed in": replaces whoever was remembered before. */
export function remember(member: {id: string; displayName: string; alumnus?: boolean}, store?: Store) {
  forget(store);
  if (member.alumnus) return;
  withStore(store, (s) => {
    if (s.getItem(SHARED_KEY) === null) s.setItem(MEMBER_KEY, JSON.stringify({id: member.id, name: member.displayName}));
  });
}

export function recall(store?: Store): RememberedMember | null {
  return (
    withStore(store, (s) => {
      const value: unknown = JSON.parse(s.getItem(MEMBER_KEY) ?? 'null');
      if (typeof value !== 'object' || value === null) return null;
      const {id, name} = value as Partial<RememberedMember>;
      return typeof id === 'string' && typeof name === 'string' ? {id, name} : null;
    }) ?? null
  );
}

/** The "Keep me signed in on this device" choice, made on the sign-in screen just before signing in. */
export function chooseKeep(keep: boolean, store?: Store) {
  if (!keep) forget(store);
  withStore(store, (s) => (keep ? s.removeItem(SHARED_KEY) : s.setItem(SHARED_KEY, '1')));
}
