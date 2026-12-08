import {Component, type ErrorInfo, type ReactNode} from 'react';
import {launchReady} from '@/app/launch';

/**
 * Last line of defense: if any screen throws while rendering, show a recovery message instead of a blank page.
 * Nothing about the error is shown to the member; details go to the browser console for debugging.
 */
export class ErrorBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
  state = {failed: false};

  static getDerivedStateFromError() {
    return {failed: true};
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen failed to render', error, info.componentStack);
    launchReady(); // the recovery message must not wait behind the launch screen
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="entry">
        <section className="entry-card" role="alert">
          <h1>Something went wrong</h1>
          <p className="muted">This screen hit an unexpected problem. Your points and records are safe.</p>
          <button type="button" className="button button-primary" onClick={() => window.location.reload()}>Reload</button>
        </section>
      </main>
    );
  }
}
