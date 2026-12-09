import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {SkeletonRows} from '@/components/kit';
import {useConfirm, useToast} from '@/components/feedback';
import {ONCE, useLiveQuery} from '@/lib/useLiveQuery';
import {notificationPaths, revokeCalendarFeed, rotateCalendarFeed, type CalendarStatus} from './api';
import './notifications.css';

/** Key by signed-in member at the shell boundary; the raw URL lives only in this component's memory. */
export function CalendarFeedSettings({semester, semesterName}: {semester: string; semesterName?: string}) {
  const live = useLiveQuery<CalendarStatus>(notificationPaths.calendar, ONCE);
  const [issued, setIssued] = useState<{url: string; semester: string} | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = useConfirm();
  const toast = useToast();
  const url = issued?.semester === semester ? issued.url : '';
  async function change(action: 'rotate' | 'revoke') {
    if (
      live.data?.enabled &&
      !(await confirm({
        title: action === 'revoke' ? 'Revoke calendar link?' : 'Replace calendar link?',
        body: 'The previous link will stop working. Calendar apps may keep events they already downloaded.',
        confirmLabel: action === 'revoke' ? 'Revoke' : 'Replace',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      if (action === 'revoke') {
        await revokeCalendarFeed();
        setIssued(null);
        toast.success('Revoked');
      } else {
        const result = await rotateCalendarFeed(semester);
        setIssued({url: new URL(result.path, window.location.origin).href, semester});
        toast.success(live.data?.enabled ? 'Replaced' : 'Created');
      }
      live.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Copied');
    } catch {
      setError('Could not copy automatically. Select the link and copy it.');
    }
  }
  return (
    <section className="notification-panel" aria-label="Private calendar">
      <h2>Private calendar</h2>
      <p>Subscribe to {semesterName ?? 'this semester'} events in your calendar app.</p>
      <p className="muted small">
        Anyone with this secret link can read the semester's event schedule. Keep it private. The link is shown only when created or replaced.
      </p>
      {(live.error || error) && (
        <div role="alert">
          <p>{error || live.error}</p>
          <Button variant="secondary" onClick={live.refresh}>
            Retry
          </Button>
        </div>
      )}
      {!live.data && !live.error && <SkeletonRows count={1} label="Loading calendar settings" />}
      {live.data && (
        <>
          <p role="status">
            {live.data.enabled
              ? live.data.semesterId === semester
                ? 'Calendar link active for this semester.'
                : 'Calendar link active for another semester. Replace it to switch semesters.'
              : 'No active calendar link.'}
          </p>
          <div className="notification-actions">
            <Button disabled={busy} onClick={() => void change('rotate')}>
              {live.data.enabled ? 'Replace calendar link' : 'Create calendar link'}
            </Button>
            {live.data.enabled && (
              <Button variant="secondary" disabled={busy} onClick={() => void change('revoke')}>
                Revoke calendar link
              </Button>
            )}
          </div>
        </>
      )}
      {url && (
        <div>
          <label htmlFor="private-calendar-url">Your secret calendar URL</label>
          <input className="notification-url" id="private-calendar-url" readOnly value={url} onFocus={(e) => e.target.select()} />
          {googleAddUrl(url) ? (
            <Button asChild>
              <a href={googleAddUrl(url)!} target="_blank" rel="noreferrer">
                Add to Google Calendar
              </a>
            </Button>
          ) : (
            <p className="muted small">Add to Google Calendar works once the app is at its public web address. Until then, copy the link into your calendar app.</p>
          )}
          <Button variant="secondary" onClick={() => void copy()}>
            Copy calendar link
          </Button>
          <Button variant="quiet" onClick={() => setIssued(null)}>
            Hide link
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * One tap to subscribe in Google Calendar. Google fetches the link itself, so it only works from a public HTTPS
 * address (not localhost); Google refreshes subscribed calendars a few times a day.
 */
export function googleAddUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.hostname === 'localhost' || u.hostname.endsWith('.localhost') || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return null;
    return 'https://calendar.google.com/calendar/render?cid=' + encodeURIComponent('webcal://' + u.host + u.pathname + u.search);
  } catch {
    return null;
  }
}
