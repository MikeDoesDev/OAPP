import {useEffect, useState} from 'react';
import {ArrowLeft, Maximize, Minimize} from 'lucide-react';
import {Skeleton} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {officerPaths, type EventAttendanceResponse, type RotatingCode} from '@/features/officer/api';
import {checkInTier} from '@/features/officer/shared';
import {api, ApiError} from '@/lib/api';
import {Link} from '@/lib/router';
import {useLiveQuery} from '@/lib/useLiveQuery';

/** Seconds each code is shown (RotatingQr.PERIOD_SECONDS on the server). */
const PERIOD = 30;
const RETRY_MS = 5_000;

/**
 * The rotating check-in QR code for a projector or TV (T10): the code as large as the screen allows, the event's
 * title, a countdown to the next code and the live check-in count. It counts down by the server's clock, keeps the
 * screen awake where the browser allows, and recovers by itself after a network blip.
 */
export function EventDisplay({id}: {id: string}) {
  // The check-in count is LIVE while the window is open, like the event page.
  const live = useLiveQuery<EventAttendanceResponse>(officerPaths.eventAttendance(id), (data) => checkInTier(data?.event ? [data.event] : []));
  const code = useRotatingCode(id);
  const now = useNow();
  const fullScreen = useFullScreen();
  useWakeLock();
  const event = live.data?.event;
  const closed = !!event && (event.closed || now > Date.parse(event.closes_at));
  const left = code.shown ? Math.min(PERIOD, Math.max(0, Math.ceil((code.shown.changesAt - now) / 1000))) : PERIOD;

  return (
    <main className="qr-display">
      <div className="qr-display-bar">
        <Button variant="ghost" asChild>
          <Link to={`/officer/events/${id}`}>
            <ArrowLeft size={17} aria-hidden="true" />
            Back to event
          </Link>
        </Button>
        {fullScreen.supported && (
          <Button variant="ghost" onClick={fullScreen.toggle}>
            {fullScreen.on ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
            {fullScreen.on ? 'Exit full screen' : 'Full screen'}
          </Button>
        )}
      </div>

      <div className="qr-display-main">
        <p className="qr-display-eyebrow">Scan to check in</p>
        <h1>{event?.title ?? 'Event check-in'}</h1>
        {code.refused ? (
          <p className="notice error" role="alert">
            {code.refused}
          </p>
        ) : closed ? (
          <p className="qr-display-closed">Check-in is closed.</p>
        ) : (
          <div className={code.reconnecting ? 'qr-display-code stale' : 'qr-display-code'}>
            {code.shown ? <img src={code.shown.image} alt="Check-in QR code" /> : <Skeleton width="100%" height="100%" />}
          </div>
        )}
        <div className="qr-display-stats">
          {!code.refused && !closed && <Countdown left={left} />}
          <p className="qr-display-count">
            <strong>{live.data?.validCount ?? '–'}</strong>
            <span>checked in</span>
          </p>
        </div>
        <p className="qr-display-status" role="status">
          {code.reconnecting && !code.refused ? 'Reconnecting… The code updates as soon as the connection is back.' : ''}
        </p>
      </div>
    </main>
  );
}

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring that empties as the code's 30 seconds run out, with the seconds left in the middle. */
function Countdown({left}: {left: number}) {
  return (
    <div className="countdown" role="timer" aria-label={`New code in ${left} seconds`}>
      <div className="countdown-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className="countdown-track" cx="50" cy="50" r={RADIUS} />
          <circle className="countdown-left" cx="50" cy="50" r={RADIUS} strokeDasharray={CIRCUMFERENCE} strokeDashoffset={CIRCUMFERENCE * (1 - left / PERIOD)} />
        </svg>
        <strong aria-hidden="true">{left}</strong>
      </div>
      <span aria-hidden="true">until a new code</span>
    </div>
  );
}

/**
 * Follows the event's code: loads it, again just after it changes by the server's clock, and again as soon as the
 * screen is shown or the device is back online. A failed load keeps the last code on screen and retries every few
 * seconds. If the server refuses (e.g. the event went back to its lasting link), it stops and says why.
 */
function useRotatingCode(id: string) {
  const [shown, setShown] = useState<{image: string; changesAt: number} | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [refused, setRefused] = useState('');

  useEffect(() => {
    let live = true;
    let timer: number | undefined;
    let image = '';
    async function load() {
      window.clearTimeout(timer);
      try {
        const sent = Date.now();
        const code = await api.get<RotatingCode>(officerPaths.rotating(id));
        // The server's clock decides when the code changes; this device's clock may be off by a few seconds.
        const changesAt = Date.parse(code.expiresAt) - (Date.parse(code.serverTime) - (sent + Date.now()) / 2);
        const response = await fetch(officerPaths.rotatingQr(id), {credentials: 'same-origin'});
        if (!response.ok) throw new ApiError(response.status, 'The QR code could not be loaded.');
        const next = URL.createObjectURL(await response.blob());
        if (!live) {
          URL.revokeObjectURL(next);
          return;
        }
        URL.revokeObjectURL(image);
        image = next;
        setShown({image, changesAt});
        setReconnecting(false);
        timer = window.setTimeout(load, Math.max(changesAt - Date.now(), 0) + 500);
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
          setRefused(e.message);
        } else {
          setReconnecting(true);
          timer = window.setTimeout(load, RETRY_MS);
        }
      }
    }
    const again = () => {
      if (!document.hidden) void load();
    };
    void load();
    document.addEventListener('visibilitychange', again);
    window.addEventListener('online', again);
    return () => {
      live = false;
      window.clearTimeout(timer);
      URL.revokeObjectURL(image);
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('online', again);
    };
  }, [id]);

  return {shown, reconnecting, refused};
}

/** The time, refreshed four times a second so the countdown turns over on time. */
function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** Keeps the screen on while the display is open (Wake Lock API, where supported). Hiding the page drops the lock, so it is asked for again on return. */
function useWakeLock() {
  useEffect(() => {
    let live = true;
    let lock: WakeLockSentinel | null = null;
    async function request() {
      if (document.hidden || !('wakeLock' in navigator)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (live) lock = next;
        else void next.release();
      } catch {
        // Refused (e.g. battery saver): the screen may dim on its own schedule.
      }
    }
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}

/** Browser full screen, for a laptop on a projector. Not offered where the browser doesn't support it (iPhone). */
function useFullScreen() {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  return {supported: document.fullscreenEnabled, on, toggle};
}
