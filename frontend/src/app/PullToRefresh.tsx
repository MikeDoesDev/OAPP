import {useEffect, useRef, useState, type CSSProperties, type ReactNode} from 'react';
import {OneArmyMark} from '@/app/OneArmyMark';
import {refreshLiveQueries} from '@/lib/useLiveQuery';

/** How far the page moves to open the loading space; letting go at least this far refreshes, and it stays this open. */
export const OPEN = 72;
/** The page never moves further than this, however far the finger goes. */
const FURTHEST = 160;
/** Finger travel at which the page has moved half of FURTHEST: the rubber band's stiffness. */
const GIVE = 200;
/** The spinner stays at least this long, so a quick answer still reads as "refreshed". */
const SHORTEST = 400;

/** Rubber band: the page follows the finger closely at first, then resists more the further it goes. */
export function resist(finger: number) {
  return finger > 0 ? (FURTHEST * finger) / (finger + GIVE) : 0;
}

/**
 * Pull down from the top of the screen to load it again (T40, replacing T24a's floating bubble): Progress, Events and
 * Group. The screen moves down with the finger and a space opens above it with the One Army mark; let go past OPEN and
 * the space stays open with a spinner while the screen loads again (the same requests it already makes), then the
 * screen slides back. With reduced motion the screen stays still and only the mark and spinner fade in over it.
 * Touch only; a pull that starts in a sheet, below the top of the page or sideways is left alone.
 */
export function PullToRefresh({children}: {children: ReactNode}) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [held, setHeld] = useState(false); // the finger is on it: follow without easing
  const [still, setStill] = useState(false); // reduced motion: the screen doesn't move
  const busy = useRef(false);

  useEffect(() => {
    let start: {x: number; y: number} | null = null;
    let pulling = false;
    let distance = 0;

    function onStart(event: TouchEvent) {
      const quiet = !busy.current && event.touches.length === 1 && window.scrollY <= 0 && !document.querySelector('dialog[open]');
      start = quiet ? {x: event.touches[0].clientX, y: event.touches[0].clientY} : null;
      pulling = false;
    }
    function onMove(event: TouchEvent) {
      if (!start) return;
      const down = event.touches[0].clientY - start.y;
      const sideways = Math.abs(event.touches[0].clientX - start.x);
      if (!pulling) {
        if (down < 8 && sideways < 8) return;
        if (down < sideways || window.scrollY > 0) {
          start = null; // scrolling or swiping a row: not ours
          return;
        }
        pulling = true;
        setHeld(true);
        setStill(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      }
      event.preventDefault();
      distance = resist(down);
      setPull(distance);
    }
    function onEnd() {
      if (!start || !pulling) {
        start = null;
        return;
      }
      start = null;
      pulling = false;
      setHeld(false);
      if (distance < OPEN) {
        setPull(0);
        return;
      }
      busy.current = true;
      setRefreshing(true);
      setPull(OPEN);
      void Promise.all([refreshLiveQueries(), new Promise((done) => setTimeout(done, SHORTEST))]).finally(() => {
        busy.current = false;
        setRefreshing(false);
        setPull(0);
      });
    }

    window.addEventListener('touchstart', onStart, {passive: true});
    window.addEventListener('touchmove', onMove, {passive: false});
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  const state = [held && 'held', still && 'still', pull >= OPEN && 'ready', refreshing && 'refreshing'].filter(Boolean).join(' ');
  const progress = Math.min(1, pull / OPEN);
  const look = {'--space': `${still ? OPEN : pull}px`, '--progress': progress} as CSSProperties;
  return (
    <div className={('pull-refresh ' + state).trim()} style={look}>
      <div className="pull-refresh-space" aria-hidden="true">
        <span className="pull-refresh-badge">
          <svg className="pull-refresh-ring" viewBox="0 0 48 48">
            <circle cx="24" cy="24" r="22" pathLength="100" />
            {/* Fills as you pull (full = let go to refresh), then a short arc that turns while loading. */}
            <circle className="pull-refresh-arc" cx="24" cy="24" r="22" pathLength="100" strokeDashoffset={refreshing ? 70 : 100 * (1 - progress)} />
          </svg>
          <OneArmyMark className="pull-refresh-mark" />
        </span>
      </div>
      {/* Moved only while pulled, so nothing inside has a transformed parent the rest of the time. */}
      <div className="pull-refresh-page" style={pull && !still ? {transform: `translateY(${pull}px)`} : undefined}>
        {children}
      </div>
      <p className="sr-only" role="status">
        {refreshing ? 'Refreshing' : ''}
      </p>
    </div>
  );
}
