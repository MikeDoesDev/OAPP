import {useEffect, useRef, useState, type ReactNode} from 'react';
import {RefreshCw} from 'lucide-react';
import {refreshLiveQueries} from '@/lib/useLiveQuery';

/** How far the indicator travels before letting go refreshes, and at most (it moves half as far as the finger). */
const READY = 56;
const MOST = 88;
/** The spinner stays at least this long, so a quick answer still reads as "refreshed". */
const SHORTEST = 400;

/**
 * Pull down from the top of the screen to load it again (T24a): Progress, Events and Group. It loads again what the
 * screen already shows (the same requests its tier makes, just now), and polling carries on from there as before.
 * Touch only; a pull that starts in a sheet, below the top of the page or sideways is left alone. The app's own
 * refreshing on return and on reconnect still covers everyone else.
 */
export function PullToRefresh({children}: {children: ReactNode}) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [held, setHeld] = useState(false); // the finger is on it: follow without easing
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
      }
      event.preventDefault();
      distance = Math.min(MOST, Math.max(0, down / 2));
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
      if (distance < READY) {
        setPull(0);
        return;
      }
      busy.current = true;
      setRefreshing(true);
      setPull(READY);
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

  return (
    <>
      <div
        className={'pull-refresh' + (refreshing ? ' refreshing' : '') + (pull >= READY ? ' ready' : '') + (held ? ' held' : '')}
        style={{transform: `translate(-50%, ${pull}px)`, opacity: pull ? 1 : 0}}
        aria-hidden="true"
      >
        <RefreshCw size={20} style={refreshing ? undefined : {transform: `rotate(${pull * 4}deg)`}} />
      </div>
      <p className="sr-only" role="status">
        {refreshing ? 'Refreshing' : ''}
      </p>
      {children}
    </>
  );
}
