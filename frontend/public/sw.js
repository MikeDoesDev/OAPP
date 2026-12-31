/*
 * One Army Points service worker (docs/mobile-ux-plan.md item 12).
 *
 * Purpose: the screen never sits blank. On the free host the server sleeps after a quiet stretch and the first
 * request can take up to a minute. This worker keeps a copy of the app's own files (the page shell, scripts, styles,
 * icons), so a reopened app draws itself straight away and then shows "waking up the server" while the data loads.
 *
 * Privacy and freshness rules:
 *  - Never touches /api, sign-in or sign-out: member data is never cached here.
 *  - Pages: the saved shell answers at once, and the network refreshes the copy in the background for next time
 *    (T24). After a deploy, the open after next picks up the new shell; a screen whose old code is gone says so and
 *    reloads (onDemand.tsx). With no saved shell yet, the page comes from the network as usual. A shell is saved only
 *    together with the scripts and styles it names, so it can always start with no signal (T48).
 *  - /assets: their names change on every build, so a saved copy is always the right one.
 *
 * Phone notifications (T9): the server sends {title, body, url, tag}. A repeat with the same tag replaces the last
 * one instead of stacking, and a tap only ever opens a path on this site.
 */
const SHELL = 'oa-shell-v1';
const STATIC = 'oa-static-v1';
const NEVER = /^\/(api|oauth2|login|logout|sign-in)(\/|$)/;
const STATIC_FILE = /^\/(oa-mark\.png|icon-[\w-]+\.png|favicon-\d+\.png|apple-touch-icon\.png|manifest\.json)$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch(new Request('/', {cache: 'reload'})).then((response) => (response.ok ? keepShell(response) : undefined)).catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== SHELL && key !== STATIC).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || NEVER.test(url.pathname)) return;
  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(cacheFirst(request));
  else if (STATIC_FILE.test(url.pathname)) event.respondWith(staleWhileRevalidate(request));
});

async function page(event) {
  const network = fetch(event.request);
  const kept = network.then((response) => {
    const html = (response.headers.get('content-type') || '').includes('text/html');
    return response.ok && html && !response.redirected ? keepShell(response.clone()) : undefined;
  });
  // Keep the worker alive until the fresh copy is saved; a sleeping server just leaves the old one in place.
  event.waitUntil(kept.catch(() => undefined));
  return (await caches.match('/', {cacheName: SHELL})) || network;
}

/**
 * Saves a page shell for next time, after the scripts and styles it names (T48). A saved shell can therefore always
 * start with no signal, even if the app was opened only once or a new version came out since. If a file can't be
 * downloaded, the old shell stays.
 */
async function keepShell(response) {
  const html = await response.clone().text();
  const files = await caches.open(STATIC);
  const named = [...new Set(html.match(/\/assets\/[^"']+/g))];
  await Promise.all(named.map(async (file) => (await files.match(file, {ignoreVary: true})) || files.add(file)));
  const shell = await caches.open(SHELL);
  await shell.put('/', response);
}

async function cacheFirst(request) {
  // The name alone says which file it is, so a Vary header (e.g. Origin) must not hide the copy keepShell saved.
  const saved = await caches.match(request, {cacheName: STATIC, ignoreVary: true});
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    caches.open(STATIC).then((cache) => cache.put(request, copy));
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const saved = await caches.match(request, {cacheName: STATIC});
  const network = fetch(request)
    .then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(STATIC).then((cache) => cache.put(request, copy));
      }
      return response;
    })
    .catch(() => saved);
  return saved || network;
}

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // Not JSON: show the plain default below.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'One Army Points', {
      body: message.body || '',
      icon: '/icon-192.png',
      badge: '/favicon-64.png',
      tag: message.tag || 'one-army',
      data: {url: sameOriginPath(message.url)},
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(sameOriginPath(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (!open) return self.clients.openWindow(url);
      return open.focus().then((client) => client.navigate(url)).catch(() => self.clients.openWindow(url));
    }),
  );
});

/** A path on this site, or '/': never another site, a protocol-relative '//host' or a 'javascript:' URL. */
function sameOriginPath(url) {
  if (typeof url !== 'string' || !url.startsWith('/')) return '/';
  try {
    const parsed = new URL(url, self.location.origin);
    return parsed.origin === self.location.origin ? parsed.pathname + parsed.search + parsed.hash : '/';
  } catch {
    return '/';
  }
}
