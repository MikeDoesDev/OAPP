import {useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent} from 'react';

/**
 * A very small client-side router built on the History API.
 * Every screen has a real URL, so links can be shared and the phone's back button stays inside the app.
 * The server returns index.html for these paths (see PortalController); /api paths never do.
 */

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

const currentPath = () => window.location.pathname;

/** Go to another screen. Scrolls to the top like a normal page load, unless told otherwise. */
export function navigate(to: string, options: {replace?: boolean; keepScroll?: boolean} = {}) {
  if (to !== window.location.pathname + window.location.search) {
    if (options.replace) window.history.replaceState(null, '', to);
    else window.history.pushState(null, '', to);
    listeners.forEach((listener) => listener());
  }
  if (!options.keepScroll) window.scrollTo(0, 0);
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
