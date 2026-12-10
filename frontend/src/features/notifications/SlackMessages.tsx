import {useState} from 'react';
import {Check} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Row} from '@/components/kit';
import {useToast} from '@/components/feedback';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {connectSlack, disconnectSlack, notificationLabels, notificationTypes, saveSlackPreference, slackPath, type NotificationType, type SlackStatus} from './api';

/**
 * Me → Settings → Notifications: Slack direct messages (T17). Shown while officers have Slack on, or while the member
 * is still connected (so they can always disconnect). Nothing is looked up in Slack until the member taps Connect.
 */
export function SlackMessages() {
  const live = useLiveQuery<SlackStatus>(slackPath, ONCE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const status = live.data;
  if (!status || (!status.available && !status.connected)) return null;

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(done);
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const save = (type: NotificationType, enabled: boolean) => run(() => saveSlackPreference(type, enabled), 'Saved');

  return (
    <section className="phone-notifications" aria-labelledby="me-slack-messages">
      <h3 id="me-slack-messages">Slack messages</h3>
      <ul className="card-rows pairs">
        <Row
          title="Slack"
          trailing={
            status.connected ? (
              <span className="status success">
                <Check size={13} />
                Connected
              </span>
            ) : (
              <span className="muted small">Off</span>
            )
          }
        />
      </ul>
      <p className="muted small">
        {status.connected
          ? `Connected as ${status.email}. ${status.available ? 'You get the notifications you chose above as direct messages from the One Army Points app in Slack.' : 'Officers have paused Slack messages for now.'}`
          : `Get the notifications you chose above as direct messages from the One Army Points app in Slack. Connecting finds your Slack account by your email, ${status.email}.`}
      </p>
      {error && <p role="alert">{error}</p>}
      {status.connected && (
        <fieldset className="slack-types">
          <legend className="muted small">Also send to Slack</legend>
          {notificationTypes.map((type) => (
            <label key={type} className="notification-preference">
              <input type="checkbox" checked={status.types[type] ?? true} disabled={busy} onChange={(e) => void save(type, e.target.checked)} />
              <span>{notificationLabels[type]}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="notification-actions">
        {status.connected ? (
          <Button variant="secondary" disabled={busy} onClick={() => void run(disconnectSlack, 'Slack disconnected')}>
            Disconnect Slack
          </Button>
        ) : (
          <Button disabled={busy} onClick={() => void run(connectSlack, 'Slack connected')}>
            Connect Slack
          </Button>
        )}
      </div>
    </section>
  );
}
