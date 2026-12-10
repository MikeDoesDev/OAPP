import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Phone notifications (T9) on the notifications harness, with the browser's push APIs replaced by a fake device.
const KEY = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/device-1';

type Device = {permission?: NotificationPermission; grant?: NotificationPermission; subscribed?: 'same-key' | 'old-key'; push?: boolean; standalone?: boolean};
type Write = {method: string; path: string; body: Record<string, unknown>};

async function setup(page: Page, options: {enabled?: boolean; device?: Device; testStatus?: number} = {}) {
  const writes: Write[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === '/api/csrf') return route.fulfill({json: {headerName: 'X-CSRF-TOKEN', token: 'test'}});
    if (request.method() !== 'GET') {
      expect(request.headers()['x-csrf-token']).toBe('test');
      writes.push({method: request.method(), path, body: request.postDataJSON()});
      if (path.endsWith('/test') && options.testStatus) return route.fulfill({status: options.testStatus, json: {message: 'Too many requests.'}});
      return route.fulfill({status: path.endsWith('/test') ? 202 : 200, json: {status: 'OK'}});
    }
    if (path === '/api/push/config') return route.fulfill({json: options.enabled === false ? {enabled: false, publicKey: null} : {enabled: true, publicKey: KEY}});
    if (path.endsWith('/preferences')) return route.fulfill({json: {REQUEST_DECISION: true, POST: true, POLL: true, MANDATORY_EVENT: true, RECAP: true}});
    if (path.endsWith('/calendar-feed')) return route.fulfill({json: {enabled: false, semesterId: null}});
    if (path.endsWith('/notifications')) return route.fulfill({json: {items: [], unreadCount: 0}});
    return route.fulfill({status: 404, json: {message: 'Unknown API'}});
  });
  await page.addInitScript(({device, key, endpoint}) => {
    const decode = (v: string) => Uint8Array.from(atob(v.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (v.length % 4)) % 4)), (c) => c.charCodeAt(0));
    const state = {permission: device.permission ?? 'default', subscription: null as unknown};
    const subscription = (serverKey: ArrayBuffer) => ({
      endpoint, options: {applicationServerKey: serverKey},
      toJSON: () => ({endpoint, keys: {p256dh: 'device-public-key', auth: 'device-auth'}}),
      unsubscribe: async () => { state.subscription = null; (window as unknown as {unsubscribed: boolean}).unsubscribed = true; return true; },
    });
    if (device.subscribed) {
      const serverKey = decode(key);
      if (device.subscribed === 'old-key') serverKey[64] ^= 1;
      state.subscription = subscription(serverKey.buffer);
    }
    const registration = {pushManager: {
      getSubscription: async () => state.subscription,
      subscribe: async (o: {applicationServerKey: Uint8Array}) => (state.subscription = subscription(o.applicationServerKey.slice().buffer)),
    }};
    Object.defineProperty(navigator, 'standalone', {value: device.standalone ?? true});
    Object.defineProperty(navigator, 'serviceWorker', {value: {getRegistration: async () => registration, ready: Promise.resolve(registration)}});
    if (device.push === false) {
      delete (window as Partial<Window>).PushManager;
      delete (window as Partial<Window>).Notification;
    } else {
      Object.defineProperty(window, 'PushManager', {value: function PushManager() {}, configurable: true});
      Object.defineProperty(window, 'Notification', {configurable: true, value: {
        get permission() { return state.permission; },
        requestPermission: async () => (state.permission = device.grant ?? 'granted'),
      }});
    }
  }, {device: options.device ?? {}, key: KEY, endpoint: ENDPOINT});
  await page.goto('/e2e/notifications/harness.html');
  await expect(page.getByRole('checkbox', {name: 'Request decisions'})).toBeVisible();
  return writes;
}

const block = (page: Page) => page.getByRole('region', {name: 'Phone notifications'});

test('hidden when the server has no push keys', async ({page}) => {
  await setup(page, {enabled: false});
  await expect(page.getByRole('heading', {name: 'Private calendar'})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Phone notifications'})).toHaveCount(0);
});

test('turn on, send a test, turn off', async ({page}) => {
  const writes = await setup(page);
  await expect(block(page)).toContainText('Off');
  await expect(block(page)).toContainText('Turn on to get the notifications you chose above on this device');
  await block(page).getByRole('button', {name: 'Turn on'}).click();
  await expect(block(page)).toContainText('On');
  await expect(block(page)).toContainText('You get the notifications you chose above on this device');
  const saved = writes.find((w) => w.path === '/api/me/push-subscriptions');
  expect(saved).toMatchObject({method: 'POST', body: {endpoint: ENDPOINT, p256dh: 'device-public-key', auth: 'device-auth'}});
  expect(saved!.body.deviceLabel).toMatch(/ on /);

  await block(page).getByRole('button', {name: 'Send a test'}).click();
  await expect(page.getByText('Test sent')).toBeVisible();
  expect(writes.at(-1)).toEqual({method: 'POST', path: '/api/me/push-subscriptions/test', body: {endpoint: ENDPOINT}});
  expect((await new AxeBuilder({page}).include('.phone-notifications').analyze()).violations).toEqual([]);

  await block(page).getByRole('button', {name: 'Turn off on this device'}).click();
  await expect(block(page).getByRole('button', {name: 'Turn on'})).toBeVisible();
  expect(writes.at(-1)).toEqual({method: 'DELETE', path: '/api/me/push-subscriptions', body: {endpoint: ENDPOINT}});
  expect(await page.evaluate(() => (window as unknown as {unsubscribed: boolean}).unsubscribed)).toBe(true);
});

test('a fourth test in the hour explains the limit', async ({page}) => {
  await setup(page, {device: {permission: 'granted', subscribed: 'same-key'}, testStatus: 429});
  await block(page).getByRole('button', {name: 'Send a test'}).click();
  await expect(block(page).getByRole('alert')).toHaveText('You can send 3 tests an hour. Try again later.');
});

test('an existing subscription is saved again and shows On', async ({page}) => {
  const writes = await setup(page, {device: {permission: 'granted', subscribed: 'same-key'}});
  await expect(block(page).getByRole('button', {name: 'Send a test'})).toBeVisible();
  expect(writes.filter((w) => w.path === '/api/me/push-subscriptions')).toHaveLength(1);
});

test('a subscription made with an old server key counts as off', async ({page}) => {
  await setup(page, {device: {permission: 'granted', subscribed: 'old-key'}});
  await expect(block(page).getByRole('button', {name: 'Turn on'})).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as {unsubscribed: boolean}).unsubscribed)).toBe(true);
});

test('declining the browser prompt leaves it blocked with a plain way back', async ({page}) => {
  await setup(page, {device: {grant: 'denied'}});
  await block(page).getByRole('button', {name: 'Turn on'}).click();
  await expect(block(page)).toContainText('Blocked');
  await expect(block(page)).toContainText("Notifications are blocked for this site. Allow them in your browser's settings, then come back here.");
  await expect(block(page).getByRole('button')).toHaveCount(0);
});

test('a browser without push says so', async ({page}) => {
  await setup(page, {device: {push: false}});
  await expect(block(page)).toContainText("This browser can't show notifications from the app.");
  await expect(block(page).getByRole('button')).toHaveCount(0);
});

test.describe('iPhone in Safari', () => {
  test.use({userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'});
  test('asks to add the app to the Home Screen first', async ({page}) => {
    await setup(page, {device: {push: false, standalone: false}});
    await expect(block(page)).toContainText('On iPhone, add the app to your home screen first.');
    await expect(block(page)).toContainText('Add to Home Screen');
    await expect(block(page).getByRole('button')).toHaveCount(0);
  });
});
