import {readFileSync} from 'node:fs';
import {describe, expect, it, vi} from 'vitest';

type Handler = (event: Record<string, unknown>) => void;

/** Runs public/sw.js against a fake worker scope and returns its event handlers. */
function loadWorker(windows: Array<{url: string; focus: () => Promise<unknown>; navigate: (url: string) => Promise<unknown>}> = []) {
  const handlers: Record<string, Handler> = {};
  const self = {
    location: {origin: 'https://app.example'},
    addEventListener: (type: string, handler: Handler) => (handlers[type] = handler),
    registration: {showNotification: vi.fn(() => Promise.resolve())},
    clients: {matchAll: vi.fn(() => Promise.resolve(windows)), openWindow: vi.fn(() => Promise.resolve()), claim: vi.fn()},
    skipWaiting: vi.fn(),
  };
  const source = readFileSync(new URL('../../../public/sw.js', import.meta.url), 'utf8');
  new Function('self', 'caches', source)(self, {});
  return {handlers, self};
}

async function push(data: unknown) {
  const {handlers, self} = loadWorker();
  let done: Promise<unknown> = Promise.resolve();
  handlers.push({data: {json: () => (typeof data === 'string' ? JSON.parse(data) : data)}, waitUntil: (p: Promise<unknown>) => (done = p)});
  await done;
  return self.registration.showNotification.mock.calls[0] as unknown as [string, {body: string; tag: string; data: {url: string}}];
}

async function click(url: unknown, windows: Parameters<typeof loadWorker>[0] = []) {
  const {handlers, self} = loadWorker(windows);
  let done: Promise<unknown> = Promise.resolve();
  const close = vi.fn();
  handlers.notificationclick({notification: {close, data: {url}}, waitUntil: (p: Promise<unknown>) => (done = p)});
  await done;
  expect(close).toHaveBeenCalled();
  return self.clients.openWindow;
}

describe('service worker: push', () => {
  it('shows the title and body, with a tag so a repeat replaces the last one', async () => {
    const [title, options] = await push({title: 'One Army Points', body: 'Notifications are on for this device.', url: '/me', tag: 'push-test'});
    expect(title).toBe('One Army Points');
    expect(options).toMatchObject({body: 'Notifications are on for this device.', tag: 'push-test', data: {url: '/me'}, icon: '/icon-192.png'});
  });
  it('falls back to a plain notification when the message is not JSON, and drops links to other sites', async () => {
    expect((await push('not json'))[0]).toBe('One Army Points');
    expect((await push({url: 'https://evil.example/x'}))[1].data.url).toBe('/');
  });
});

describe('service worker: notificationclick', () => {
  it('opens a new window at the path when the app is not open', async () => {
    expect(await click('/events/1?x=1')).toHaveBeenCalledWith('https://app.example/events/1?x=1');
  });
  it.each(['https://evil.example/x', '//evil.example/x', '/\\evil.example', 'javascript:alert(1)', 42])('never leaves the site for %s', async (url) => {
    expect(await click(url)).toHaveBeenCalledWith('https://app.example/');
  });
  it('focuses an open app window and moves it to the path', async () => {
    const navigate = vi.fn(() => Promise.resolve());
    const win = {url: 'https://app.example/progress', focus: () => Promise.resolve(win), navigate};
    const other = {url: 'https://elsewhere.example/', focus: vi.fn(), navigate: vi.fn()};
    const openWindow = await click('/me', [other, win]);
    expect(navigate).toHaveBeenCalledWith('https://app.example/me');
    expect(openWindow).not.toHaveBeenCalled();
    expect(other.focus).not.toHaveBeenCalled();
  });
});
