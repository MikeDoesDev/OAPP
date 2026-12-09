import {lazy, useState, type ComponentType} from 'react';
import {Button} from '@/components/ui/button';

const RELOADED = 'reloaded-for-new-version';

/** A screen whose code downloads when first needed. `preload()` fetches it ahead (when the app is idle). */
export type OnDemand<P> = ComponentType<P> & {preload: () => void};

/**
 * A screen whose code downloads the first time it opens, or earlier with preload(); the service worker keeps it after
 * that. Once the code is here the screen draws at once, without a loading step. If the download fails, the screen
 * says so instead of crashing the app. Online, the likely cause is a new version that went live since the saved page
 * opened (public/sw.js answers with it at once): the app reloads once to pick up the new one.
 */
export function onDemand<M, P extends object>(load: () => Promise<M>, pick: (module: M) => ComponentType<P>): OnDemand<P> {
  let ready: ComponentType<P> | null = null;
  let loading: Promise<ComponentType<P>> | null = null;
  const fetchCode = () =>
    (loading ??= load().then(
      (module) => (ready = pick(module)),
      (error: unknown) => {
        loading = null; // a later try may work
        throw error;
      },
    ));
  const Lazy = lazy<ComponentType<P>>(() =>
    fetchCode().then(
      (Screen) => ({default: Screen}),
      () => {
        if (navigator.onLine && reloadOnce()) return new Promise<never>(() => {}); // the page is reloading
        return {default: NotLoaded};
      },
    ),
  );
  function Screen(props: P) {
    // Decided once per visit to the screen, so it never swaps what it draws under itself.
    const [Here] = useState(() => ready);
    return Here ? <Here {...props} /> : <Lazy {...props} />;
  }
  Screen.preload = () => void fetchCode().catch(() => undefined);
  return Screen;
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
