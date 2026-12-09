import {useState, type FormEvent} from 'react';
import {CalendarSync, RefreshCw} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, Field, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {formatTime, relativeTime} from '@/lib/format';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';

export type SyncStatus = {
  configured: boolean;
  address?: string;
  public?: boolean;
  configuredBy?: string;
  configuredAt?: string;
  lastRunAt?: string | null;
  lastOkAt?: string | null;
  lastResult?: string | null;
  lastError?: string | null;
};

const PATH = '/api/officer/calendar-sync';

/** "added=3, updated=1, …" from the server, as a sentence. */
export function describeResult(result: string | null | undefined): string {
  if (!result) return '';
  const n = (key: string) => Number(new RegExp(key + '=(\\d+)').exec(result)?.[1] ?? 0);
  const parts = [
    n('added') && `${n('added')} added`,
    n('updated') && `${n('updated')} updated`,
    n('cancelled') && `${n('cancelled')} removed at Google (marked cancelled)`,
    n('restored') && `${n('restored')} back on the calendar`,
    n('keptByOfficers') && `${n('keptByOfficers')} left alone because officers changed them`,
    n('skippedClosedSemester') && `${n('skippedClosedSemester')} in closed semesters skipped`,
    n('repeating series skipped \\(unsupported rule\\)') && `${n('repeating series skipped \\(unsupported rule\\)')} repeating series skipped (unusual repeat rule)`,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') + '.' : `No changes (${n('unchanged')} events already up to date).`;
}

/**
 * Admin: keep the app's calendar in step with the One Army Google Calendar. Paste the calendar's iCal address once;
 * the app reads it every six hours. The address is never shown back in full.
 */
export function CalendarSyncSettings() {
  const live = useLiveQuery<SyncStatus>(PATH, ONCE);
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const s = live.data;

  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError('');
    try {
      await action();
      toast.success(done);
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      live.refresh();
    }
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const address = String(new FormData(e.currentTarget).get('address') ?? '').trim();
    void act(() => api.post(PATH, {address}), 'Calendar connected and synced');
  }

  async function turnOff() {
    if (
      await confirm({
        title: 'Stop syncing with Google Calendar?',
        body: 'Events already on the app stay. New Google events stop coming in until an Admin connects the calendar again.',
        confirmLabel: 'Stop syncing',
        tone: 'danger',
      })
    )
      void act(() => api.post(PATH + '/remove', {}), 'Sync turned off');
  }

  return (
    <Section title="Google Calendar sync">
      <p className="muted small">
        New and changed events on the One Army Google Calendar come in by themselves every six hours, as calendar-only events (no points until an
        officer assigns them). Upcoming events deleted in Google are marked cancelled. Events an officer edited or gave points are never changed.
      </p>
      {(error || live.error) && <ErrorMessage message={error || live.error!} />}
      {!s && !live.error && <SkeletonRows count={1} label="Loading calendar sync" />}
      {s?.configured && !editing && (
        <div className="sync-status">
          <p>
            <CalendarSync size={17} aria-hidden="true" /> <strong>Connected</strong> <span className="muted small">{s.address}</span>{' '}
            {s.public && <Badge tone="warning">Public address</Badge>}
          </p>
          {s.public && (
            <p className="small">
              The public address leaves out events marked private in Google, and the sync would mark those cancelled here. Use the calendar’s secret
              address instead.
            </p>
          )}
          <p className="small muted">
            Set up by {s.configuredBy}
            {s.lastOkAt ? ` · last synced ${relativeTime(s.lastOkAt)} (${formatTime(s.lastOkAt)})` : ''}
          </p>
          {s.lastResult && !s.lastError && <p className="small">Last sync: {describeResult(s.lastResult)}</p>}
          {s.lastError && (
            <p className="small danger-text" role="alert">
              Last try {s.lastRunAt ? relativeTime(s.lastRunAt) : ''} failed: {s.lastError}
            </p>
          )}
          <div className="button-row">
            <Button disabled={busy} onClick={() => void act(() => api.post(PATH + '/run', {}), 'Synced')}>
              <RefreshCw size={16} aria-hidden="true" />
              {busy ? 'Syncing…' : 'Sync now'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setEditing(true)}>
              Change address
            </Button>
            <Button variant="quiet" disabled={busy} onClick={() => void turnOff()}>
              Stop syncing
            </Button>
          </div>
        </div>
      )}
      {s && (!s.configured || editing) && (
        <form className="form-stack" onSubmit={save}>
          <ol className="small muted steps">
            <li>Open Google Calendar on a computer and go to Settings.</li>
            <li>Under “Settings for my calendars”, choose the One Army calendar, then “Integrate calendar”.</li>
            <li>Copy “Secret address in iCal format” (it includes private events) and paste it here.</li>
          </ol>
          <Field label="Calendar iCal address" hint="Starts with https://calendar.google.com/calendar/ical/ and ends with /basic.ics. Treat it like a password.">
            <input name="address" type="url" required maxLength={400} autoComplete="off" spellCheck={false} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" />
          </Field>
          <div className="button-row">
            <Button disabled={busy}>{busy ? 'Connecting…' : 'Connect and sync'}</Button>
            {editing && (
              <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
    </Section>
  );
}
