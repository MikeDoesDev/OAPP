import {useEffect, useState, type ReactNode} from 'react';
import {Check} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {SkeletonRows} from '@/components/kit';
import {useToast} from '@/components/feedback';
import {ApiError} from '@/lib/api';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {IosInstallSteps, isIos, isStandalone} from '@/app/InstallHint';
import {base64UrlToBytes, deviceSupport, pushPaths, removePushSubscription, sameKey, savePushSubscription, sendPushTest, type PushConfig, type PushState} from './push';

const SENTENCE: Record<PushState, ReactNode> = {
  unsupported: "This browser can't show notifications from the app.",
  'ios-install': <>On iPhone, add the app to your home screen first. <IosInstallSteps /></>,
  blocked: "Notifications are blocked for this site. Allow them in your browser's settings, then come back here.",
  off: 'Turn on to get the notifications you chose above on this device, even when the app is closed.',
  on: 'You get the notifications you chose above on this device, even when the app is closed.',
};
const VALUE: Record<PushState, string> = {unsupported: 'Not available', 'ios-install': 'Not yet', blocked: 'Blocked', off: 'Off', on: 'On'};

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Works out this device's state; a subscription the server should know about is saved again, so "On" is true. */
async function readState(publicKey: string): Promise<PushState> {
  const support = deviceSupport({
    ios: isIos(), standalone: isStandalone(),
    serviceWorker: 'serviceWorker' in navigator, pushManager: 'PushManager' in window, notification: 'Notification' in window,
  });
  if (support !== 'supported') return support;
  if (Notification.permission === 'denied') return 'blocked';
  const subscription = await currentSubscription();
  if (!subscription || Notification.permission !== 'granted') return 'off';
  if (!sameKey(subscription.options.applicationServerKey, publicKey)) {
    await subscription.unsubscribe();
    return 'off';
  }
  await savePushSubscription(subscription);
  return 'on';
}

/** Me → Settings → Notifications: turn phone notifications on or off for this device, and send a test. */
export function PhoneNotifications() {
  const config = useLiveQuery<PushConfig>(pushPaths.config, ONCE);
  const publicKey = config.data?.enabled ? config.data.publicKey : null;
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();

  useEffect(() => {
    if (!publicKey) return;
    let current = true;
    readState(publicKey)
      .then((next) => current && setState(next))
      .catch(() => current && setState('off'));
    return () => {
      current = false;
    };
  }, [publicKey]);

  // Push isn't set up on this server: show nothing at all.
  if (!publicKey) return null;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429 ? 'You can send 3 tests an hour. Try again later.' : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const turnOn = () =>
    run(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: base64UrlToBytes(publicKey)});
      try {
        await savePushSubscription(subscription);
      } catch (e) {
        await subscription.unsubscribe();
        throw e;
      }
      setState('on');
      toast.success('Notifications on');
    });

  const test = () =>
    run(async () => {
      const subscription = await currentSubscription();
      if (!subscription) {
        setState('off');
        return;
      }
      try {
        await sendPushTest(subscription.endpoint);
        toast.success('Test sent');
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) setState('off');
        throw e;
      }
    });

  const turnOff = () =>
    run(async () => {
      const subscription = await currentSubscription();
      if (subscription) {
        await removePushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setState('off');
      toast.success('Notifications off');
    });

  return (
    <section className="phone-notifications" aria-labelledby="me-phone-notifications">
      <h3 id="me-phone-notifications">Phone notifications</h3>
      {!state ? (
        <SkeletonRows count={1} label="Checking this device" />
      ) : (
        <>
          <ul className="me-list">
            <li>
              <span>This device</span>
              <span className="me-value">
                {state === 'on' ? (
                  <span className="status success">
                    <Check size={13} />
                    On
                  </span>
                ) : (
                  <span className="muted small">{VALUE[state]}</span>
                )}
              </span>
            </li>
          </ul>
          <p className="muted small">{SENTENCE[state]}</p>
          {error && <p role="alert">{error}</p>}
          {state === 'off' && (
            <div className="notification-actions">
              <Button disabled={busy} onClick={() => void turnOn()}>
                Turn on
              </Button>
            </div>
          )}
          {state === 'on' && (
            <div className="notification-actions">
              <Button disabled={busy} onClick={() => void test()}>
                Send a test
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => void turnOff()}>
                Turn off on this device
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
