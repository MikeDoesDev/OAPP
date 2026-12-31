import {useCallback, useEffect, useState, type FormEvent} from 'react';
import {Check, Clock, CloudUpload, MapPin, QrCode, ScanLine} from 'lucide-react';
import {useSession} from '@/app/session';
import {Skeleton} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {checkIn, loadCheckIn, type CheckInEvent, type CheckInResult} from '@/features/events/api';
import * as queue from '@/features/events/checkInQueue';
import {useAcceptedHere, usePendingCheckIns} from '@/features/events/PendingCheckIns';
import {ApiError, isOffline} from '@/lib/api';
import {formatTime, timeOnly} from '@/lib/format';
import {Link} from '@/lib/router';

type Phase = 'UPCOMING' | 'OPEN' | 'CLOSED';

function phaseOf(event: CheckInEvent, now: number): Phase {
  if (event.closed || now > new Date(event.closes_at).getTime()) return 'CLOSED';
  return now < new Date(event.opens_at).getTime() ? 'UPCOMING' : 'OPEN';
}

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

/**
 * The screen a member lands on after scanning an event's QR code.
 * The server decides everything (window, password, code, duplicates); this screen only reports what it said.
 * A failed or offline request never shows success: the member is told they are not checked in yet.
 * With no signal, the check-in is saved on the phone and sent when signal returns (T14, checkInQueue.ts); this
 * screen then shows what the server said, or what to do next.
 * `code` comes from a QR code shown on a screen (?c=); once it has expired the member is asked to scan again.
 */
export function CheckIn({token, code}: {token: string; code: string | null}) {
  const [event, setEvent] = useState<CheckInEvent | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CheckInResult['status'] | null>(null);
  const [awarded, setAwarded] = useState<number | null>(null);
  const [password, setPassword] = useState('');
  const [celebrate, setCelebrate] = useState(false);
  const [expired, setExpired] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [attempt, setAttempt] = useState(0);
  const {member} = useSession();
  const pending = usePendingCheckIns(member.id);
  const saved = pending.list.find((e) => e.token === token);
  const [refused, setRefused] = useState<{problem: queue.Problem; message?: string; savedAt: number; blind: boolean} | null>(null);

  const show = useCallback((response: CheckInResult) => {
    setResult(response.status);
    setAwarded(response.awardedPoints ?? null);
    if (response.status !== 'ALREADY_RECORDED' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCelebrate(true);
      window.setTimeout(() => setCelebrate(false), 2500);
    }
  }, []);
  useAcceptedHere(token, show);

  // A saved check-in the server turned down is explained here once, then forgotten.
  useEffect(() => {
    if (!saved?.problem) return;
    // Saved blind: from a link opened with no signal, before anything was known about the event (T48).
    setRefused({problem: saved.problem, message: saved.message, savedAt: saved.savedAt, blind: !saved.title});
    if (saved.problem === 'code-expired') setExpired(true);
    if (saved.problem === 'password') setPassword('');
    queue.remove(saved);
  }, [saved]);

  useEffect(() => {
    let live = true;
    setLoadError('');
    loadCheckIn(token)
      .then((e) => live && setEvent(e))
      .catch((e: Error) => live && setLoadError(e.message));
    return () => {
      live = false;
    };
  }, [token, attempt]);

  // Re-check the window twice a minute so "opens at 6:00" turns into the button without a reload.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!event) return;
    setBusy(true);
    setError('');
    setRefused(null);
    try {
      show(await checkIn(token, password, code));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CODE_EXPIRED') setExpired(true);
      else if (!isOffline(err)) setError((err as Error).message);
      else if (!queue.save({memberId: member.id, token, password: event.password_required ? password : undefined, code, savedAt: Date.now(), title: event.title, eventId: event.id}))
        setError("You're not checked in yet. We couldn't reach the server, and this browser can't save the check-in. Try again when you have signal.");
    } finally {
      setBusy(false);
    }
  }

  if (loadError && !event && saved && !saved.problem)
    return (
      <section className="check-in-board" aria-labelledby="check-in-title">
        <p className="board-eyebrow">
          <QrCode size={16} aria-hidden="true" /> Event check-in
        </p>
        <h1 id="check-in-title">{saved.title || 'Check in to your event'}</h1>
        <SavedNotice needsSignIn={pending.needsSignIn} />
      </section>
    );

  if (loadError && !event)
    return (
      <section className="check-in-board" aria-labelledby="check-in-title">
        <p className="board-eyebrow">
          <QrCode size={16} aria-hidden="true" /> Event check-in
        </p>
        <h1 id="check-in-title">We couldn't open this check-in</h1>
        {refused && <p className="board-note">Your saved check-in wasn't recorded. You're not checked in.</p>}
        <p className="board-note" role="alert">
          {loadError}
        </p>
        <p className="board-note">Scan the code at the event again, or ask an officer for the current link.</p>
        <div className="board-actions">
          <Button className="board-button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
          <Link className="board-link" to="/events">
            See all events
          </Link>
        </div>
      </section>
    );

  if (!event)
    return (
      <section className="check-in-board" aria-busy="true">
        <p className="board-eyebrow">
          <QrCode size={16} aria-hidden="true" /> Event check-in
        </p>
        <h1>Check in to your event</h1>
        <div role="status" aria-label="Loading the event">
          <Skeleton width="60%" height={18} />
        </div>
      </section>
    );

  if (event.kind === 'CALENDAR')
    return (
      <section className="check-in-board" aria-labelledby="check-in-title">
        <p className="board-eyebrow">
          <QrCode size={16} aria-hidden="true" /> Event check-in
        </p>
        <h1 id="check-in-title">{event.title}</h1>
        <p className="board-note">This event is on the One Army calendar only. It has no check-in and no points.</p>
        <div className="board-actions">
          <Link className="button board-button" to={'/events/' + event.id}>
            See the event
          </Link>
        </div>
      </section>
    );

  const phase = phaseOf(event, now);
  const done = result !== null;
  const waiting = !done && !!saved && !saved.problem;
  // The server's word beats this phone's clock: once it said check-in closed, the form doesn't come back.
  // The exception is a check-in saved blind before the window opened, which the server refuses the same way.
  const early = !done && refused?.problem === 'closed' && refused.blind && refused.savedAt < new Date(event.opens_at).getTime() && phase !== 'CLOSED';
  const closedByServer = !done && refused?.problem === 'closed' && !early;

  return (
    <section className={'check-in-board' + (done ? ' done' : '')} aria-labelledby="check-in-title">
      {celebrate && (
        <div className="confetti" aria-hidden="true">
          {Array.from({length: 40}, (_, i) => (
            <i key={i} style={{left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.08}s`, background: ['#fbb45e', '#ffffff', '#c99379'][i % 3]}} />
          ))}
        </div>
      )}
      <p className="board-eyebrow">
        <QrCode size={16} aria-hidden="true" /> Event check-in
      </p>
      <h1 id="check-in-title">{event.title}</h1>
      <ul className="board-facts">
        <li>
          <Clock size={15} aria-hidden="true" />
          {formatTime(event.opens_at)}
        </li>
        {event.location && (
          <li>
            <MapPin size={15} aria-hidden="true" />
            {event.location}
          </li>
        )}
        {event.mandatory && <li className="board-chip">Mandatory</li>}
      </ul>

      <div className="board-award" aria-hidden={done ? undefined : true}>
        <span className="board-award-number">+{event.points}</span>
        <span className="board-award-label">
          {event.category}
          <br />
          {event.points === 1 ? 'point' : 'points'}
        </span>
      </div>

      <div role="status" className="board-status">
        {(result === 'ACCEPTED' || result === 'ACCEPTED_LATE') && (
          <p className="board-success">
            <span className="board-check">
              <Check size={22} aria-hidden="true" />
            </span>
            <span>
              <strong>{(awarded ?? event.points) > 0 ? 'You’re checked in. Your points have been recorded.' : 'You’re checked in.'}</strong>
              <br />
              {result === 'ACCEPTED_LATE' && 'Marked late. '}
              {(awarded ?? event.points) > 0 ? `${points(awarded ?? event.points)} added to ${event.category}.` : 'Late check-ins to this event earn no points.'}
            </span>
          </p>
        )}
        {result === 'ALREADY_RECORDED' && (
          <p className="board-success">
            <span className="board-check">
              <Check size={22} aria-hidden="true" />
            </span>
            <span>
              <strong>You’re already checked in.</strong>
              <br />
              No duplicate points were added.
            </span>
          </p>
        )}
      </div>

      {error && (
        <p className="board-error" role="alert">
          {error}
        </p>
      )}

      {waiting && <SavedNotice needsSignIn={pending.needsSignIn} />}

      {closedByServer && (
        <div className="board-notice" role="alert">
          <Clock size={26} aria-hidden="true" />
          <span>
            <strong>Your phone reconnected after check-in closed.</strong>
            <br />
            You're not checked in. If you were there, ask an officer for the points.
          </span>
        </div>
      )}
      {early && (
        <p className="board-error" role="alert">
          You confirmed before check-in opened, so you're not checked in yet. Confirm again once it's open.
        </p>
      )}
      {!done && refused?.problem === 'password' && (
        <p className="board-error" role="alert">
          {refused.blind
            ? "This event has a password, so you're not checked in yet. Enter it to check in."
            : "The event password was incorrect, so you're not checked in yet. Enter it again."}
        </p>
      )}
      {!done && refused?.problem === 'failed' && (
        <p className="board-error" role="alert">
          Your saved check-in wasn't recorded: {refused.message}
        </p>
      )}

      {expired && (
        <p className="board-notice" role="alert">
          <ScanLine size={26} aria-hidden="true" />
          <span>
            <strong>This code has expired.</strong>
            <br />
            You're not checked in yet. Scan the code on the screen again.
          </span>
        </p>
      )}

      {!done && !expired && !waiting && !closedByServer && phase === 'OPEN' && (
        <form onSubmit={submit} className="board-form">
          {event.password_required && (
            <label className="board-field">
              Event password
              <input type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={72} required />
              <span className="board-hint">Officers announce it at the event.</span>
            </label>
          )}
          <Button className="board-button" disabled={busy}>
            {busy ? 'Recording attendance…' : 'Confirm my attendance'}
          </Button>
          <p className="board-note">
            Only confirm if you are attending this event. Check-in closes {timeOnly(event.closes_at)}.
            {event.late_after && (now > new Date(event.late_after).getTime() ? ' You will be marked late.' : ` After ${timeOnly(event.late_after)} you are marked late.`)}
          </p>
        </form>
      )}
      {!done && !waiting && phase === 'UPCOMING' && (
        <>
          <Button className="board-button" disabled>
            Check-in opens {timeOnly(event.opens_at)}
          </Button>
          <p className="board-note">Keep this page open. The button unlocks when check-in opens.</p>
        </>
      )}
      {closedByServer && (
        <Link className="button board-button" to={`/events/${event.id}?request=points`}>
          Request points for this event
        </Link>
      )}
      {!done && !waiting && !closedByServer && phase === 'CLOSED' && (
        <>
          <Button className="board-button" disabled>
            Check-in closed
          </Button>
          <p className="board-note">
            Were you there? <Link to={'/events/' + event.id}>Request points on the event's page</Link> within 14 days.
          </p>
        </>
      )}

      <div className="board-actions">
        <Link className={done ? 'button board-button' : 'board-link'} to="/progress">
          {done ? 'See my progress' : 'Back to my progress'}
        </Link>
      </div>
    </section>
  );
}

/** "Saved on this phone": the check-in is waiting for signal (or for sign-in), and the member is NOT checked in yet. */
export function SavedNotice({needsSignIn}: {needsSignIn: boolean}) {
  return (
    <p className="board-notice" role="status">
      <CloudUpload size={26} aria-hidden="true" />
      <span>
        <strong>Saved on this phone. You are NOT checked in yet.</strong>
        <br />
        {needsSignIn ? (
          <>
            Sign in again to send it. <a href={'/sign-in?next=' + encodeURIComponent(window.location.pathname + window.location.search)}>Sign in</a>
          </>
        ) : (
          "We'll send it as soon as you have signal; keep the app open or reopen it."
        )}
      </span>
    </p>
  );
}
