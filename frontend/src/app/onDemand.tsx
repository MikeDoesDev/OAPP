import {lazy, type ComponentType} from 'react';
import {Button} from '@/components/ui/button';

const RELOADED = 'reloaded-for-new-version';

/**
 * A screen whose code downloads the first time it opens; the service worker keeps it after that. If the download
 * fails, the screen says so instead of crashing the app. Online, the likely cause is a new version that went live
 * since the saved page opened (public/sw.js answers with it at once): the app reloads once to pick up the new one.
 */
export function onDemand<M, P extends object>(load: () => Promise<M>, pick: (module: M) => ComponentType<P>) {
  return lazy<ComponentType<P>>(() =>
    load().then(
      (module) => ({default: pick(module)}),
      () => {
        if (navigator.onLine && reloadOnce()) return new Promise<never>(() => {}); // the page is reloading
        return {default: NotLoaded};
      },
    ),
  );
}

/** True when the app reloads now; false when it already tried once this visit (or can't remember that it did). */
function reloadOnce(): boolean {
  try {
    if (sessionStorage.getItem(RELOADED)) return false;
    sessionStorage.setItem(RELOADED, '1');
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

function NotLoaded() {
  return (
    <section className="panel" role="alert">
      <h1>This screen didn't open</h1>
      <p className="muted">It needs a connection the first time. Check your signal, then try again.</p>
      <Button onClick={() => window.location.reload()}>Try again</Button>
    </section>
  );
}
