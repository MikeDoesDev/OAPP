import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

type Item = {key: string; type: string; title: string; href: string; occurredAt: string};
const pointApproved: Item = {key: 'point:one', type: 'REQUEST_DECISION', title: 'Point request approved', href: '/progress', occurredAt: '2026-11-10T18:00:00Z'};

async function setup(page: Page, options: {empty?: boolean; malformed?: boolean; failPreferences?: boolean; failRead?: boolean; items?: Item[]} = {}) {
  const preferences: Record<string, boolean> = {REQUEST_DECISION: true, POST: true, POLL: true, MANDATORY_EVENT: true, RECAP: true};
  const items = options.empty ? [] : options.items ?? [pointApproved];
  const read = new Set<string>();
  let enabled = false, rotations = 0;
  const writes: {path: string; body: Record<string, unknown>}[] = [];
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === '/api/csrf') return route.fulfill({json: {headerName: 'X-CSRF-TOKEN', token: 'test'}});
    if (request.method() === 'POST') {
      const body = request.postDataJSON();
      writes.push({path, body});
      expect(request.headers()['x-csrf-token']).toBe('test');
      if (path.endsWith('/preferences')) {
        if (options.failPreferences) return route.fulfill({status: 500, json: {message: 'Preferences could not be saved.'}});
        preferences[body.type] = body.enabled;
      }
      if (path.endsWith('/read')) {
        if (options.failRead) return route.fulfill({status: 500, json: {message: 'Read status could not be saved.'}});
        (body.keys as string[]).forEach(key => read.add(key));
      }
      if (path.endsWith('/rotate')) {
        enabled = true; rotations++;
        return route.fulfill({json: {path: `/api/calendar/feeds/${String(rotations).repeat(43)}.ics`, semesterId: 'semester'}});
      }
      if (path.endsWith('/revoke')) enabled = false;
      return route.fulfill({json: {status: 'SAVED'}});
    }
    if (path.endsWith('/preferences')) return route.fulfill({json: preferences});
    if (path.endsWith('/calendar-feed')) return route.fulfill({json: {enabled, semesterId: enabled ? 'semester' : null}});
    if (path.endsWith('/notifications')) return route.fulfill({json: options.malformed ? {} : {
      items: items.map(item => ({...item, read: read.has(item.key)})), unreadCount: items.filter(item => !read.has(item.key)).length}});
    return route.fulfill({status: 404, json: {message: 'Unknown API'}});
  });
  await page.goto('/e2e/notifications/harness.html');
  await expect(page.getByRole('checkbox', {name: 'Request decisions'})).toBeVisible();
  return writes;
}

test('bell, read state, links and per-type preference persistence', async ({page}) => {
  const writes = await setup(page);
  await page.getByRole('button', {name: 'Notifications, 1 unread'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('link', {name: 'Point request approved'})).toHaveAttribute('href', '/progress');
  await page.getByRole('button', {name: 'Mark all as read'}).click();
  await expect(page.getByRole('button', {name: 'Mark all as read'})).toBeDisabled();
  await expect.poll(() => writes.find(w => w.path.endsWith('/read'))?.body).toEqual({semesterId: 'semester', keys: ['point:one']});
  await expect(page.getByRole('button', {name: 'Notifications', exact: true})).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', {name: 'Notifications', exact: true})).toBeFocused();
  await page.getByRole('checkbox', {name: 'New polls'}).click();
  await expect(page.getByRole('checkbox', {name: 'New polls'})).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole('checkbox', {name: 'New polls'})).not.toBeChecked();
  await expect(page.getByRole('checkbox', {name: 'New bulletin posts'})).toBeChecked();
});

test('the semester recap can be turned off like the other types (D23)', async ({page}) => {
  const writes = await setup(page);
  const recap = page.getByRole('checkbox', {name: 'Semester recap'});
  await expect(recap).toBeChecked();
  await recap.click();
  await expect(recap).not.toBeChecked();
  expect(writes.find(w => w.path.endsWith('/preferences'))?.body).toEqual({type: 'RECAP', enabled: false});
  await expect(page.getByText('if you turned them on, as phone notifications')).toBeVisible();
});

test('failed saves keep preferences and unread state unchanged', async ({page}) => {
  await setup(page, {failPreferences: true, failRead: true});
  await page.getByRole('checkbox', {name: 'New polls'}).click();
  await expect(page.getByRole('alert').filter({hasText: 'Preferences could not be saved.'})).toBeVisible();
  await expect(page.getByRole('checkbox', {name: 'New polls'})).toBeChecked();
  await page.getByRole('button', {name: 'Notifications, 1 unread'}).click();
  await page.getByRole('button', {name: 'Mark all as read'}).click();
  await expect(page.getByRole('alert').filter({hasText: 'Read status could not be saved.'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Mark all as read'})).toBeEnabled();
});

test('calendar creation, rotation confirmation, revocation and one-time display', async ({page}) => {
  const writes = await setup(page);
  await page.getByRole('button', {name: 'Create calendar link'}).click();
  const link = page.getByLabel('Your secret calendar URL');
  await expect(link).toHaveValue(/1{43}\.ics$/);
  // Google can't reach this computer, so the one-tap button waits for the public address.
  await expect(page.getByText('Add to Google Calendar works once the app is at its public web address.')).toBeVisible();
  await expect(page.getByRole('link', {name: 'Add to Google Calendar'})).toHaveCount(0);
  await page.getByRole('button', {name: 'Replace calendar link'}).click();
  await page.getByRole('button', {name: 'Cancel', exact: true}).click();
  expect(writes.filter(w => w.path.endsWith('/rotate'))).toHaveLength(1);
  await expect(link).toHaveValue(/1{43}\.ics$/);
  await page.getByRole('button', {name: 'Replace calendar link'}).click();
  await page.getByRole('button', {name: 'Replace', exact: true}).click();
  await expect(link).toHaveValue(/2{43}\.ics$/);
  await page.reload();
  await expect(page.getByRole('button', {name: 'Revoke calendar link'})).toBeVisible();
  await expect(link).toHaveCount(0);
  await page.getByRole('button', {name: 'Revoke calendar link'}).click();
  await page.getByRole('button', {name: 'Revoke', exact: true}).click();
  await expect(page.getByText('No active calendar link.')).toBeVisible();
  expect(writes.filter(w => w.path.endsWith('/revoke'))).toHaveLength(1);
});

for (const malformed of [false, true]) test(`empty or legacy response stays usable (${malformed})`, async ({page}) => {
  await setup(page, {empty: true, malformed});
  await page.getByRole('button', {name: 'Notifications', exact: true}).click();
  await expect(page.getByText("You're all caught up")).toBeVisible();
});

// Noon on 12 December 2026 in Central Time; one card of every kind, under every heading.
const noon = new Date('2026-12-12T18:00:00Z');
const cards: Item[] = [
  {key: 'event:e', type: 'MANDATORY_EVENT', title: 'Chapter meeting', href: '/events/e', occurredAt: '2026-12-14T00:00:00Z'},
  {key: 'post:p', type: 'POST', title: 'Ruck march sign-ups are open', href: '/more/bulletin', occurredAt: '2026-12-12T17:58:00Z'},
  {key: 'poll:q', type: 'POLL', title: 'Which Saturday works for the ruck?', href: '/more/polls', occurredAt: '2026-12-12T15:00:00Z'},
  {key: 'recap:s', type: 'RECAP', title: 'Your Fall 2026 recap is ready', href: '/recap', occurredAt: '2026-12-11T18:00:00Z'},
  {key: 'buddy-checkin:b', type: 'BUDDY', title: 'Keep it up this week!', href: '/progress', occurredAt: '2026-12-11T07:00:00Z'},
  pointApproved,
];

test('cards sit under Coming up, Today, Yesterday and Earlier, and one is marked read with its button', async ({page}) => {
  await page.clock.setFixedTime(noon);
  const writes = await setup(page, {items: cards});
  await page.getByRole('button', {name: 'Notifications, 6 unread'}).click();
  const sheet = page.getByRole('dialog', {name: 'Notifications'});
  await expect(sheet.getByRole('heading', {level: 3})).toHaveText(['Coming up', 'Today', 'Yesterday', 'Earlier']);
  const post = sheet.getByRole('article').filter({hasText: 'Ruck march sign-ups are open'});
  await expect(post).toContainText('Bulletin post');
  await expect(post).toContainText('Unread, 2 min');
  await expect(sheet.getByRole('article').filter({hasText: 'Chapter meeting'})).toContainText('Tomorrow');
  await expect(sheet.getByRole('article').filter({hasText: 'Which Saturday'})).toContainText('3 h');
  await expect(sheet.getByRole('article').filter({hasText: 'Keep it up'})).toContainText('Yesterday');
  await expect(sheet.getByRole('article').filter({hasText: 'Point request approved'})).toContainText('Nov 10');

  await post.getByRole('button', {name: 'Mark Ruck march sign-ups are open as read'}).click();
  await expect(post).toContainText('Read, 2 min');
  await expect(post.getByRole('button')).toHaveCount(0);
  await expect.poll(() => writes.find(w => w.path.endsWith('/read'))?.body).toEqual({semesterId: 'semester', keys: ['post:p']});
  await expect(page.getByRole('button', {name: 'Notifications, 5 unread'})).toHaveCount(1);

  await post.click(); // anywhere on the card opens its screen
  await expect(page).toHaveURL(/\/more\/bulletin$/);
});

test('on a phone, swiping a card left marks it read without opening it', async ({page, browserName}, info) => {
  test.skip(info.project.name !== 'mobile' || browserName !== 'chromium', 'touch swipe is a phone gesture');
  await page.clock.setFixedTime(noon);
  const writes = await setup(page, {items: cards});
  await page.getByRole('button', {name: 'Notifications, 6 unread'}).click();
  const post = page.getByRole('article').filter({hasText: 'Ruck march sign-ups are open'});
  const box = (await post.boundingBox())!;
  const y = box.y + box.height / 2;
  const touch = await page.context().newCDPSession(page);
  const at = (x: number) => [{x, y, id: 1}];
  await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: at(box.x + box.width - 40)});
  for (const x of [box.width - 60, box.width - 120, box.width - 200, 40]) await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: at(box.x + x)});
  await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  await expect(post).toContainText('Read, 2 min');
  await expect.poll(() => writes.find(w => w.path.endsWith('/read'))?.body).toEqual({semesterId: 'semester', keys: ['post:p']});
  await expect(page).toHaveURL(/harness\.html$/);

  // A short or vertical move is not a swipe.
  const poll = page.getByRole('article').filter({hasText: 'Which Saturday'});
  const pollBox = (await poll.boundingBox())!;
  const py = pollBox.y + pollBox.height / 2;
  await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: pollBox.x + pollBox.width - 40, y: py, id: 2}]});
  await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: pollBox.x + pollBox.width - 70, y: py, id: 2}]});
  await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  await expect(poll).toContainText('Unread, 3 h');
  expect(writes.filter(w => w.path.endsWith('/read'))).toHaveLength(1);
});

for (const theme of ['light', 'dark']) test(`accessible without horizontal overflow in ${theme}`, async ({page}) => {
  await page.clock.setFixedTime(noon);
  await setup(page, {items: cards});
  await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
  await expect(page.getByRole('button', {name: 'Create calendar link'})).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({path: `test-results-notifications/settings-${theme}-${test.info().project.name}.png`, fullPage: true});
  await page.getByRole('button', {name: 'Notifications, 6 unread'}).click();
  await expect(page.getByRole('article')).toHaveCount(6);
  expect((await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  expect(await page.getByRole('dialog').evaluate(sheet => sheet.scrollWidth <= sheet.clientWidth)).toBe(true);
  await page.screenshot({path: `test-results-notifications/center-${theme}-${test.info().project.name}.png`, fullPage: true});
});
