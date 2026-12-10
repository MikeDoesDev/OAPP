import {useEffect, useState} from 'react';
import {WifiOff} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {api, onConnectivity} from '@/lib/api';

/**
 * "You're offline" banner. It appears when the browser reports no connection or a request can't reach the
 * server, and clears as soon as a request succeeds. `waiting` counts the member's check-ins saved on this phone
 * (T14), which are sent when the connection returns; nothing else is queued.
 */
export function OfflineBanner({waiting = 0}: {waiting?: number}) {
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
        <strong>You're offline.</strong>{' '}
        {waiting > 0 && <strong>{waiting === 1 ? '1 check-in' : `${waiting} check-ins`} waiting to send. </strong>}
        What you see may be out of date, and nothing {waiting > 0 ? 'else ' : ''}can be saved until you reconnect.
      </span>
      <Button variant="secondary" disabled={checking} onClick={() => void retry()}>
        {checking ? 'Checking…' : 'Retry'}
      </Button>
    </div>
  );
}
