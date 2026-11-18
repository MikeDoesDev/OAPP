import {useCallback, useEffect, useRef, useState} from 'react';
import {api, ApiError} from '@/lib/api';

/** Refresh schedules. Polling only runs while the page is visible; returning to the app always refreshes. */
export const LIVE = 5_000; // officer live views (check-ins arriving during an event)
export const STANDARD = 15_000; // member pages
export const ONCE = 0; // rarely-changing data: load once, refresh on return to the app or refresh()

export function useLiveQuery<T>(path: string | null, intervalMs: number = STANDARD) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(r => r + 1), []);
  // Keep showing the last data during a manual refresh; only clear it when the query itself changes.
  const lastPath = useRef(path);

  useEffect(() => {
    let live = true, busy = false, denied = false;
    if (lastPath.current !== path) {
      lastPath.current = path;
      setData(null);
      setError('');
      setUpdatedAt(null);
    }
    async function load() {
      if (!path || busy || denied || document.hidden) return;
      busy = true;
      try {
        const result = await api.get<T>(path);
        if (live) { setData(result); setError(''); setUpdatedAt(new Date()); }
      } catch (e) {
        if (live) {
          setError((e as Error).message);
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) { setData(null); denied = true; }
        }
      } finally {
        busy = false;
      }
    }
    void load();
    const timer = intervalMs > 0 ? window.setInterval(() => void load(), intervalMs) : undefined;
    const visible = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', visible);
    return () => {
      live = false;
      if (timer !== undefined) clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [path, revision, intervalMs]);

  return {data, error, updatedAt, refresh};
}
