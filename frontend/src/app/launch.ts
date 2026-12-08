/**
 * The launch screen (T21). index.html draws it (#launch) from the first paint, before any script runs, over the app,
 * which stays inert behind it. The logo fills with gold on a loop until the first screen is ready; then the fill
 * completes and the screen fades out. A sleeping server takes up to a minute to wake, so the screen says so.
 */
const SLOW = 4_000;
const STALLED = 60_000;
const FADE = 300;

const timers: number[] = [];
let ready = false;

/** Explains a slow start, timed from when the page began to load. Called once, from main.tsx. */
export function watchLaunch() {
  const launch = document.getElementById('launch');
  const note = launch?.querySelector('.launch-note');
  const retry = launch?.querySelector<HTMLButtonElement>('.launch-retry');
  if (!note || !retry) return;
  retry.addEventListener('click', () => window.location.reload());
  const at = (ms: number, show: () => void) => timers.push(window.setTimeout(show, ms - performance.now()));
  at(SLOW, () => {
    note.textContent = 'Waking up the server. This can take up to a minute after a quiet stretch.';
  });
  at(STALLED, () => {
    note.textContent = 'Still waking up…';
    retry.hidden = false;
  });
}

/**
 * Hands over to the app: the gold fill completes and the screen fades out (300 ms) without blocking a tap. Called the
 * moment the first screen can show (App.tsx); only the first call counts. Reduced motion has no fill, so only the fade.
 */
export function launchReady() {
  const launch = document.getElementById('launch');
  if (ready || !launch) return;
  ready = true;
  timers.forEach((timer) => window.clearTimeout(timer));
  document.getElementById('root')?.removeAttribute('inert');
  // Gone for screen readers, focus and taps at once; the fade is only for the eye.
  launch.inert = true;
  launch.setAttribute('aria-hidden', 'true');
  launch.style.pointerEvents = 'none';
  const gold = launch.querySelector('.launch-gold');
  gold?.getAnimations().forEach((loop) => loop.pause());
  gold?.animate({clipPath: 'inset(0)', opacity: 1}, {duration: FADE / 2, easing: 'ease-out', fill: 'forwards'});
  launch.animate({opacity: 0}, {duration: FADE, easing: 'ease-out', fill: 'forwards'}).onfinish = () => launch.remove();
}
