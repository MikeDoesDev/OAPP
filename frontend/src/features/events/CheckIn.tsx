import {useEffect, useState} from 'react';
import {CalendarDays} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';
import {formatTime} from '@/lib/format';
import {Link} from '@/lib/router';

type EventRecord = {
  id: string;
  title: string;
  category: string;
  points: number;
  opens_at: string;
  closes_at: string;
  closed: boolean;
  password_required?: boolean;
};

export function CheckIn({token}: {token: string}) {
  const [celebrate, setCelebrate] = useState(false);
  const [event, setEvent] = useState<EventRecord | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(''),
    [password, setPassword] = useState('');
  useEffect(() => {
    let live = true;
    api
      .get<EventRecord>('/api/check-ins/' + encodeURIComponent(token))
      .then((e) => {
        if (live) setEvent(e);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [token]);
  async function submit() {
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{status: string}>('/api/check-ins/' + encodeURIComponent(token), {password});
      setStatus(r.status);
      if (r.status === 'ACCEPTED' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setCelebrate(true);
        window.setTimeout(() => setCelebrate(false), 2500);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel check-in">
      {celebrate && (
        <div className="confetti" aria-hidden="true">
          {Array.from({length: 40}, (_, i) => (
            <i
              key={i}
              style={{
                left: `${(i * 37) % 100}%`,
                animationDelay: `${(i % 7) * 0.08}s`,
                background: ['#edb544', '#4da6df', '#52bf8b'][i % 3],
              }}
            />
          ))}
        </div>
      )}
      <CalendarDays size={36} />
      <p className="eyebrow">Event check-in</p>
      <h1>{event?.title ?? 'Check in to your event'}</h1>
      {event && (
        <>
          <span className="status">
            {event.category} · {event.points} {event.points === 1 ? 'point' : 'points'}
          </span>
          <p className="muted">Check-in closes {formatTime(event.closes_at)}.</p>
        </>
      )}
      {error && <ErrorMessage message={error} />}
      <div role="status">
        {status && (
          <p className="notice success">
            {status === 'ACCEPTED'
              ? 'You’re checked in. Your points have been recorded.'
              : 'You’re already checked in. No duplicate points were added.'}
          </p>
        )}
      </div>
      {event?.password_required && !status && (
        <label className="check-in-password">
          Event password
          <input
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            maxLength={72}
          />
        </label>
      )}
      {event && !status && (
        <Button disabled={busy || event.closed} onClick={submit}>
          {busy ? 'Recording attendance…' : event.closed ? 'Check-in closed' : 'Confirm my attendance'}
        </Button>
      )}
      <p className="muted small">Only confirm if you are attending this event.</p>
      <Link to="/progress">Back to my progress</Link>
    </section>
  );
}
