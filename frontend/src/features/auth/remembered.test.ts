import {describe, expect, it} from 'vitest';
import {chooseKeep, forget, MEMBER_KEY, recall, remember, SHARED_KEY} from './remembered';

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

const alex = {id: 'alex', displayName: 'Alex Member'};
const ben = {id: 'ben', displayName: 'Ben Hardy'};

describe('remembering who signed in on this phone', () => {
  it('keeps the id and name and nothing else from /api/me', () => {
    const store = fakeStore();
    remember({...alex, email: 'alex@example.com', role: 'officer', positions: ['admin'], alumnus: false} as typeof alex, store);
    expect(JSON.parse(store.data.get(MEMBER_KEY)!)).toEqual({id: 'alex', name: 'Alex Member'});
    expect(recall(store)).toEqual({id: 'alex', name: 'Alex Member'});
  });

  it('is replaced when another member signs in, and gone once forgotten', () => {
    const store = fakeStore();
    remember(alex, store);
    remember(ben, store);
    expect(recall(store)?.id).toBe('ben');
    forget(store);
    expect(recall(store)).toBeNull();
    expect(store.data.size).toBe(0);
  });

  it('never remembers an alumnus, and forgets whoever was there before', () => {
    const store = fakeStore();
    remember(alex, store);
    remember({...ben, alumnus: true}, store);
    expect(recall(store)).toBeNull();
  });

  it('remembers nobody while "Keep me signed in" was unticked', () => {
    const store = fakeStore();
    remember(alex, store);
    chooseKeep(false, store);
    expect(recall(store)).toBeNull();
    remember(ben, store);
    expect([...store.data.keys()]).toEqual([SHARED_KEY]);
    chooseKeep(true, store);
    remember(ben, store);
    expect(recall(store)?.id).toBe('ben');
  });

  it.each(['not json', '[]', '"alex"', '{"id":7,"name":"Alex"}', '{"id":"alex"}'])('ignores %s in storage', (raw) => {
    const store = fakeStore();
    store.setItem(MEMBER_KEY, raw);
    expect(recall(store)).toBeNull();
  });

  it('remembers nobody, without failing, when storage is blocked', () => {
    const blocked = () => { throw new Error('blocked'); };
    const store = {getItem: blocked, setItem: blocked, removeItem: blocked};
    remember(alex, store);
    chooseKeep(false, store);
    expect(recall(store)).toBeNull();
  });
});
