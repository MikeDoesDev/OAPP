import {test, expect, type Page} from '@playwright/test';
import {daysAgo, daysAhead, mockApi} from './support/demo';

// T10: an event's QR code can be shown on a screen, where it changes every 30 seconds.

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const openEvent = (qrMode: 'STATIC' | 'ROTATING') => ({
  validCount: 12,
  attendance: [],
  event: {id: 'r1', semester_id: 's', title: 'Ring Dunk Support', category: 'Brotherhood', points: 2, opens_at: daysAgo(0.01), closes_at: daysAhead(0.1),
    closed: false, password_required: false, mandatory: true, location: 'MSC 2400', attendee_count: 12, qr_mode: qrMode},
});

/** The event page answers with the event's current QR mode, which the officer's choice changes. */
async function mockEvent(page: Page, start: 'STATIC' | 'ROTATING') {
  let mode = start;
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    role: 'officer',
    onWrite: (path, body) => {
      writes.push({path, body});
      if (path.endsWith('/qr-mode')) mode = (body as {mode: typeof mode}).mode;
      return undefined;
    },
  });
  await page.route('**/api/officer/events/r1/attendance', (route) => route.fulfill({json: openEvent(mode)}));
  return writes;
}

test('an officer switches an event to a code on a screen, after a plain warning', async ({page}) => {
  const writes = await mockEvent(page, 'STATIC');
  await page.goto('/officer/events/r1');
  const lasting = page.getByRole('radio', {name: 'Printed/shared link (lasting)'});
  const screen = page.getByRole('radio', {name: 'On a screen (changes every 30 s)'});
  await expect(lasting).toBeChecked();
  await expect(page.getByRole('button', {name: 'Show link and QR'})).toBeVisible();

  await page.getByText('On a screen (changes every 30 s)').click();
  const dialog = page.getByRole('dialog', {name: 'Show the QR code on a screen?'});
  await expect(dialog).toContainText('Printed QR codes and shared links stop working for this event.');
  await dialog.getByRole('button', {name: 'Cancel'}).click();
  await expect(lasting).toBeChecked();
  expect(writes).toEqual([]);

  await page.getByText('On a screen (changes every 30 s)').click();
  await page.getByRole('dialog').getByRole('button', {name: 'Use a screen'}).click();
  await expect(screen).toBeChecked();
  expect(writes).toContainEqual({path: '/api/officer/events/r1/qr-mode', body: {mode: 'ROTATING'}});
  // There is no lasting link to show any more; the display screen takes its place.
  await expect(page.getByRole('button', {name: 'Show link and QR'})).toHaveCount(0);
  await expect(page.getByRole('link', {name: 'Open display screen'})).toHaveAttribute('href', '/officer/events/r1/display');

  await page.getByText('Printed/shared link (lasting)').click(); // going back needs no warning
  await expect(lasting).toBeChecked();
  expect(writes).toContainEqual({path: '/api/officer/events/r1/qr-mode', body: {mode: 'STATIC'}});
});

test('the display screen shows the code, counts down by the server clock, rotates and recovers', async ({page}) => {
  await page.clock.install({time: new Date('2026-11-10T18:00:10Z')});
  await mockEvent(page, 'ROTATING');
  const codes = [
    {url: 'https://example.test/check-in/t?c=AAAAAAAA', expiresAt: '2026-11-10T18:00:30Z', serverTime: '2026-11-10T18:00:10Z'},
    {url: 'https://example.test/check-in/t?c=BBBBBBBB', expiresAt: '2026-11-10T18:01:00Z', serverTime: '2026-11-10T18:00:36Z'},
  ];
  let current = 0;
  let offline = false;
  await page.route('**/api/officer/events/r1/rotating', (route) => (offline ? route.abort('internetdisconnected') : route.fulfill({json: codes[current]})));
  await page.route('**/api/officer/events/r1/qr?rotating=1', (route) => route.fulfill({status: 200, contentType: 'image/png', body: PNG}));

  await page.goto('/officer/events/r1/display');
  await expect(page.getByRole('heading', {name: 'Ring Dunk Support', level: 1})).toBeVisible();
  await expect(page.getByText('Scan to check in')).toBeVisible();
  const qr = page.getByRole('img', {name: 'Check-in QR code'});
  await expect(qr).toBeVisible();
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /^New code in (20|19|18) seconds$/);
  await expect(page.getByText('12', {exact: true})).toBeVisible();
  await expect(page.getByText('checked in')).toBeVisible();
  const first = await qr.getAttribute('src');

  // The code changes at 18:00:30; the display asks again just after, finds the network down, and says so.
  offline = true;
  await page.clock.runFor(21_000);
  await expect(page.getByRole('status').filter({hasText: 'Reconnecting'})).toBeVisible();
  await expect(qr).toBeVisible(); // the last code stays up meanwhile

  // A few seconds later it tries again by itself and shows the new code.
  offline = false;
  current = 1;
  await page.clock.runFor(5_000);
  await expect(page.getByRole('status').filter({hasText: 'Reconnecting'})).toHaveCount(0);
  await expect(qr).not.toHaveAttribute('src', first!);
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /^New code in (2\d|30) seconds$/);
});

test('the display screen explains when the event uses its lasting link', async ({page}) => {
  await mockEvent(page, 'STATIC');
  const message = 'This event uses its lasting QR code. Choose "On a screen" on the event\'s page first.';
  await page.route('**/api/officer/events/r1/rotating', (route) => route.fulfill({status: 409, json: {code: 'NOT_ROTATING', message}}));
  await page.goto('/officer/events/r1/display');
  await expect(page.getByRole('alert')).toHaveText(message);
  await expect(page.getByRole('img', {name: 'Check-in QR code'})).toHaveCount(0);
  await page.getByRole('link', {name: 'Back to event'}).click();
  await expect(page).toHaveURL(/\/officer\/events\/r1$/);
});

test('a member with an expired code is asked to scan again, never told they are checked in', async ({page}) => {
  const posts: unknown[] = [];
  await mockApi(page, {role: 'member'});
  await page.route('**/api/check-ins/demo', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    posts.push(route.request().postDataJSON());
    return route.fulfill({status: 422, json: {code: 'CODE_EXPIRED', message: 'This code has expired. Scan the code on the screen again.'}});
  });
  await page.goto('/check-in/demo?c=ABCD2345');
  await page.getByLabel('Event password').fill('gigem');
  await page.getByRole('button', {name: 'Confirm my attendance'}).click();

  const notice = page.getByRole('alert');
  await expect(notice).toContainText('This code has expired.');
  await expect(notice).toContainText("You're not checked in yet. Scan the code on the screen again.");
  await expect(page.getByRole('button', {name: 'Confirm my attendance'})).toHaveCount(0);
  await expect(page.getByText(/checked in\. Your points/)).toHaveCount(0);
  expect(posts).toEqual([{password: 'gigem', code: 'ABCD2345'}]);
});

test('a rotating code survives Google sign-in; other screens keep their plain address', async ({page}) => {
  await mockApi(page, {signedIn: false});
  await page.goto('/check-in/demo?c=ABCD2345');
  await expect(page.getByRole('link', {name: 'Continue with Google'})).toHaveAttribute('href', '/sign-in?next=' + encodeURIComponent('/check-in/demo?c=ABCD2345'));
  await page.goto('/members?view=map');
  await expect(page.getByRole('link', {name: 'Continue with Google'})).toHaveAttribute('href', '/sign-in?next=%2Fmembers');
});
