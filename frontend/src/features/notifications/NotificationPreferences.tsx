import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {SkeletonRows} from '@/components/kit';
import {useToast} from '@/components/feedback';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {notificationLabels, notificationPaths, notificationTypes, saveNotificationPreference, type NotificationType, type Preferences} from './api';
import './notifications.css';

export function NotificationPreferences() {
  const live = useLiveQuery<Preferences>(notificationPaths.preferences, ONCE);
  const [pending, setPending] = useState<NotificationType | null>(null);
  const [error, setError] = useState('');
  const toast = useToast();
  async function save(type: NotificationType, enabled: boolean) {
    setPending(type);
    setError('');
    try {
      await saveNotificationPreference(type, enabled);
      toast.success('Saved');
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(null);
    }
  }
  return (
    <section className="notification-panel" aria-label="Notification preferences">
      <h2>Notification preferences</h2>
      <p className="muted">Choose what appears in your notification center and, if you turned them on, as phone notifications. These settings only affect you.</p>
      {(live.error || error) && (
        <div role="alert">
          <p>{error || live.error}</p>
          <Button variant="secondary" onClick={live.refresh}>
            Retry
          </Button>
        </div>
      )}
      {!live.data && !live.error && <SkeletonRows label="Loading notification preferences" />}
      {live.data && (
        <div>
          {notificationTypes.map((type) => (
            <label key={type} className="notification-preference">
              <input type="checkbox" checked={live.data![type]} disabled={pending !== null} onChange={(e) => void save(type, e.target.checked)} />
              <span>{notificationLabels[type]}</span>
            </label>
          ))}
        </div>
      )}
    </section>
  );
}
