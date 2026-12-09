import {liveQueriesSettled} from '@/lib/useLiveQuery';

type Connection = {saveData?: boolean};

/**
 * Runs `work` once the first screen's data has arrived and the browser has nothing else to do (T24a): used to fetch
 * the other tabs' code and first data, so a tab tap shows content instead of a skeleton. Skipped on a data-saving
 * connection, while the app is hidden, and offline. Returns the function that cancels it.
 */
export function whenIdle(work: () => void): () => void {
  let cancelled = false;
  let idle: number | undefined;
  if ((navigator as Navigator & {connection?: Connection}).connection?.saveData) return () => {};
  void liveQueriesSettled().then(() => {
    if (cancelled) return;
    const run = () => {
      if (!cancelled && !document.hidden && navigator.onLine) work();
    };
    // Safari has no requestIdleCallback: a second's pause stands in for it.
    idle = typeof requestIdleCallback === 'function' ? requestIdleCallback(run, {timeout: 3_000}) : window.setTimeout(run, 1_000);
  });
  return () => {
    cancelled = true;
    if (idle === undefined) return;
    if (typeof cancelIdleCallback === 'function') cancelIdleCallback(idle);
    else window.clearTimeout(idle);
  };
}
