import {useEffect, useId, useRef, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent} from 'react';
import {flushSync} from 'react-dom';

/**
 * A very small client-side router built on the History API.
 * Every screen has a real URL, so links can be shared and the phone's back button stays inside the app.
 * The server returns index.html for these paths (see PortalController); /api paths never do.
 */

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const currentPath = () => window.location.pathname;

/*
 * Screen transitions (T24a), where the browser has View Transitions: a short slide for going into a screen and back,
 * a cross-fade between tabs, nothing with reduced motion. Only the screen moves (styles.css, .screen-view); the bars
 * stay put. A tap during a transition ends it at once and lands on the new screen: it never waits.
 */
type Direction = 'forward' | 'back' | 'across';
let running: {skipTransition: () => void} | null = null;

/** Which way a change of address goes: deeper into a section, back out of it, or across to another. */
export function direction(from: string, to: string): Direction {
  const a = from.split('/').filter(Boolean);
  const b = to.split('/').filter(Boolean);
  if (a[0] !== b[0] || a.length === b.length) return 'across';
  return b.length > a.length ? 'forward' : 'back';
}

/** Shows the screen for the address `change` moves to, with a transition when the screen itself changes. */
function show(change: () => void, way: Direction | null): Promise<void> {
  const notify = () => listeners.forEach((listener) => listener());
  const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!way || !motion || !document.startViewTransition) {
    change();
    notify();
    return Promise.resolve();
  }
  running?.skipTransition();
  document.documentElement.dataset.screenChange = way;
  // The new screen must be drawn before the browser takes its picture of it.
  const transition = document.startViewTransition(() => {
    change();
    flushSync(notify);
  });
  running = transition;
  void transition.finished.finally(() => {
    if (running !== transition) return;
    running = null;
    delete document.documentElement.dataset.screenChange;
  });
  return transition.updateCallbackDone;
}

if (typeof window !== 'undefined') {
  // The address has already changed when Back fires: show the screen for it (going back), unless only a sheet closed.
  let shown = currentPath();
  window.addEventListener('popstate', (event) => {
    const from = shown;
    shown = currentPath();
    // iPhone's edge swipe draws its own transition; don't add a second one.
    const own = from !== shown && !(event as PopStateEvent & {hasUAVisualTransition?: boolean}).hasUAVisualTransition;
    void show(() => {}, own ? 'back' : null);
  });
  window.addEventListener('pointerdown', () => running?.skipTransition(), {capture: true});
  listeners.add(() => {
    shown = currentPath();
  });
}

/**
 * Go to another screen. Scrolls to the top like a normal page load, unless told otherwise (`scrollTo`, `keepScroll`). Resolves once the new
 * screen is drawn (after a transition has started), so a caller can scroll it.
 */
export function navigate(to: string, options: {replace?: boolean; keepScroll?: boolean; scrollTo?: number} = {}): Promise<void> {
  if (to === window.location.pathname + window.location.search) {
    if (!options.keepScroll) window.scrollTo(0, options.scrollTo ?? 0);
    return Promise.resolve();
  }
  const from = currentPath();
  const path = new URL(to, window.location.href).pathname;
  return show(() => {
    // Leaving from a sheet (open or spent) takes its place in the history, so Back returns to the screen under it.
    if (options.replace || modalEntry()) window.history.replaceState(null, '', to);
    else window.history.pushState(null, '', to);
    here = undefined;
    if (!options.keepScroll) window.scrollTo(0, options.scrollTo ?? 0);
  }, path === from || options.replace ? null : direction(from, path)); // a redirect (replace) has no transition
}

/** The current path, e.g. "/events/123". Re-renders the component when it changes. */
export function usePath(): string {
  return useSyncExternalStore(subscribe, currentPath);
}

/**
 * Matches a path against a pattern such as "/events/:id". Returns the named parts, or null.
 * A pattern ending in "/*" also matches anything below it.
 */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const open = pattern.endsWith('/*');
  const want = (open ? pattern.slice(0, -2) : pattern).split('/').filter(Boolean);
  const have = path.split('/').filter(Boolean);
  if (have.length < want.length || (!open && have.length !== want.length)) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) params[want[i].slice(1)] = decodeURIComponent(have[i]);
    else if (want[i] !== have[i]) return null;
  }
  return params;
}

/** True when `path` is `base` or a screen below it ("/officer" matches "/officer/roster"). */
export function isWithin(base: string, path: string): boolean {
  return path === base || path.startsWith(base + '/');
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  to: string;
  /** Replace the current history entry (used for tabs that shouldn't pile up in the back stack). */
  replace?: boolean;
};

/** An in-app link: a real anchor (so it can be opened in a new tab) that navigates without reloading. */
export function Link({to, replace, onClick, ...rest}: LinkProps) {
  function handle(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    const plainLeftClick = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (event.defaultPrevented || !plainLeftClick || rest.target === '_blank') return;
    event.preventDefault();
    navigate(to, {replace});
  }
  return <a href={to} onClick={handle} {...rest} />;
}

/*
 * The phone's Back closes the top sheet or dialog before it leaves the screen. Each open one adds a history entry with
 * the same address; Back removes it and closes the sheet. A sheet closed in the app (X, Escape, Save) leaves a spent
 * entry behind instead of stepping back, which would race whatever happens next. The next screen or sheet reuses a
 * spent entry, and Back over one takes the extra step itself, so Back always does something you can see.
 */
const MODAL = 'oaModal';
type OpenModal = {id: string; close: () => void};
const openModals: OpenModal[] = [];

function modalEntry(): string | undefined {
  const state: unknown = window.history.state;
  return state && typeof state === 'object' && MODAL in state ? String((state as Record<string, unknown>)[MODAL]) : undefined;
}

/** The entry of a sheet that is no longer open. */
const spent = (id: string | undefined) => !!id && !openModals.some((modal) => modal.id === id);

let here: string | undefined; // the modal entry we are on, if any
let stepping = false; // our own extra step back is on its way

if (typeof window !== 'undefined') {
  here = modalEntry();
  window.addEventListener('popstate', () => {
    const left = here;
    const leftSpent = spent(left);
    here = modalEntry();
    // Close every sheet opened after the entry we are back on: the top one, or all of them.
    const keep = openModals.findIndex((modal) => modal.id === here) + 1;
    openModals.splice(keep).reverse().forEach((modal) => modal.close());
    if (stepping) {
      stepping = false;
    } else if (leftSpent && left !== here) {
      // Stepping off a spent entry changed nothing on screen: take the step that was meant.
      stepping = true;
      window.history.back();
    }
  });
}

/** While `open`, the phone's Back calls `close` instead of leaving the screen. Used by Dialog and Sheet. */
export function useBackCloses(open: boolean, close: () => void) {
  const id = useId();
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const modal = {id, close: () => latestClose.current()};
    openModals.push(modal);
    // Already on its entry when React runs this twice in development.
    if (modalEntry() !== id) {
      if (spent(modalEntry())) window.history.replaceState({[MODAL]: id}, '');
      else window.history.pushState({[MODAL]: id}, '');
      here = id;
    }
    return () => {
      const at = openModals.indexOf(modal);
      if (at >= 0) openModals.splice(at, 1);
    };
  }, [open, id]);
}
