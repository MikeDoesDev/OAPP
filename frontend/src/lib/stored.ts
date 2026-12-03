import {useCallback, useState} from 'react';

/**
 * useState that's remembered on this device (localStorage), e.g. the People filters (mobile-ux-plan item 13).
 * Falls back to plain state in private mode or when storage is full; a value of the wrong type is ignored.
 */
export function useStored<T extends string | number | boolean>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return initial;
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === typeof initial || (typeof initial === 'string' && typeof parsed === 'number') ? (parsed as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (next: T) => {
      setValue(next);
      try {
        if (next === initial) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* private mode: remembered for this visit only */
      }
    },
    [key, initial],
  );
  return [value, set];
}
