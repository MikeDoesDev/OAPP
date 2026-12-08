import {lazy, type ComponentType} from 'react';
import {Button} from '@/components/ui/button';

/**
 * A screen whose code downloads the first time it opens; the service worker keeps it after that. If the download
 * fails (no signal, or a new version went live since the app opened), the screen says so instead of crashing the app.
 */
export function onDemand<M, P extends object>(load: () => Promise<M>, pick: (module: M) => ComponentType<P>) {
  return lazy<ComponentType<P>>(() => load().then((module) => ({default: pick(module)}), () => ({default: NotLoaded})));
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
