import {navigate} from '@/lib/router';

/*
 * Tabs remember where you were (T24a), like the phone apps members use: each tab keeps the last screen opened in it,
 * and each screen its scroll position. Tapping another tab returns to that screen, scrolled where you left it.
 * Tapping the tab you are on goes back to the tab's first screen, or, already there, scrolls to the top.
 */

const lastIn = new Map<string, string>(); // tab → the address last open inside it
const scrolledTo = new Map<string, number>(); // address → how far down it was scrolled

const here = () => window.location.pathname + window.location.search;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Notes how far the current screen is scrolled. Starts once, with the tab bar. */
let watching = false;
export function watchScroll() {
  if (watching) return;
  watching = true;
  let queued = false;
  window.addEventListener(
    'scroll',
    () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        scrolledTo.set(here(), window.scrollY);
      });
    },
    {passive: true},
  );
}

/** Notes that the current screen belongs to `tab`. */
export function rememberIn(tab: string) {
  lastIn.set(tab, here());
}

/** Scrolls to `top` once the screen is tall enough, trying for a few frames while it draws. */
function scrollBackTo(top: number, frames = 10) {
  requestAnimationFrame(() => {
    window.scrollTo(0, top);
    if (window.scrollY < top - 1 && frames > 0) scrollBackTo(top, frames - 1);
  });
}

/** What a tap on a tab does. `root` is the tab's first screen; `active` says whether you are in the tab now. */
export function openTab(tab: string, root: string, active: boolean) {
  if (active && here() !== root) {
    void navigate(root);
  } else if (active) {
    window.scrollTo({top: 0, behavior: reduced() ? 'auto' : 'smooth'});
  } else {
    const to = lastIn.get(tab) ?? root;
    const top = scrolledTo.get(to) ?? 0;
    void navigate(to, {scrollTo: top}).then(() => {
      if (top) scrollBackTo(top);
    });
  }
}
