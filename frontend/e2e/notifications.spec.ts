import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function setup(page: Page, options: {empty?: boolean; malformed?: boolean; failPreferences?: boolean; failRead?: boolean} = {}) {
  const preferences: Record<string, boolean> = {REQUEST_DECISION: true, POST: true, POLL: true, MANDATORY_EVENT: true, RECAP: true};
  let read = false, enabled = false, rotations = 0;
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
        read = true;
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
    if (path.endsWith('/notifications')) return route.fulfill({json: options.malformed ? {} : {items: options.empty ? [] : [{key: 'point:one', type: 'REQUEST_DECISION', title: 'Point request approved', href: '/progress', occurredAt: '2026-11-10T18:00:00Z', read}], unreadCount: options.empty || read ? 0 : 1}});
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

for (const theme of ['light', 'dark']) test(`accessible without horizontal overflow in ${theme}`, async ({page}) => {
  await setup(page);
  await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
  await expect(page.getByRole('button', {name: 'Create calendar link'})).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({path: `test-results-notifications/settings-${theme}-${test.info().project.name}.png`, fullPage: true});
  await page.getByRole('button', {name: 'Notifications, 1 unread'}).click();
  expect((await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  await page.screenshot({path: `test-results-notifications/center-${theme}-${test.info().project.name}.png`, fullPage: true});
});
