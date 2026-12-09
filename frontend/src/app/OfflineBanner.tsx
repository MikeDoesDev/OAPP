import {useEffect, useState} from 'react';
import {WifiOff} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {api, onConnectivity} from '@/lib/api';

/**
 * "You're offline" banner. It appears when the browser reports no connection or a request can't reach the
 * server, and clears as soon as a request succeeds. Nothing is queued while offline: check-ins must reach
 * the server inside the event's time window, so the member retries once they are back online.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    const stop = onConnectivity((reachable) => setOffline(!reachable));
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
      stop();
    };
  }, []);

  async function retry() {
    setChecking(true);
    try {
      await api.get('/api/csrf'); // any successful request clears the banner through onConnectivity
    } catch {
      /* still offline: the banner stays */
    } finally {
      setChecking(false);
    }
  }

  if (!offline) return null;
  return (
    <div className="offline-banner" role="alert">
      <WifiOff size={18} aria-hidden="true" />
      <span>
        <strong>You're offline.</strong> What you see may be out of date, and nothing can be saved until you reconnect.
      </span>
      <Button variant="secondary" disabled={checking} onClick={() => void retry()}>
        {checking ? 'Checking…' : 'Retry'}
      </Button>
    </div>
  );
}
