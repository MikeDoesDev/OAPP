import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Slack direct messages (T17) on the notifications harness, against a scripted /api/me/slack.
type Status = {available: boolean; connected: boolean; email: string | null; types: Record<string, boolean>};
type Write = {method: string; path: string; body: Record<string, unknown>};
const TYPES = {REQUEST_DECISION: true, POST: true, POLL: true, MANDATORY_EVENT: true, RECAP: true};
const EMAIL = 'alex@example.com';

async function setup(page: Page, start: Partial<Status>, options: {found?: boolean} = {}) {
  let status: Status = {available: true, connected: false, email: EMAIL, types: {...TYPES}, ...start};
  const writes: Write[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === '/api/csrf') return route.fulfill({json: {headerName: 'X-CSRF-TOKEN', token: 'test'}});
    if (request.method() !== 'GET') {
      expect(request.headers()['x-csrf-token']).toBe('test');
      const body = request.postDataJSON();
      writes.push({method: request.method(), path, body});
      if (path === '/api/me/slack' && request.method() === 'POST') {
        if (options.found === false)
          return route.fulfill({status: 422, json: {code: 'SLACK_NOT_FOUND', message: `No Slack account with ${EMAIL} in the One Army workspace. Use that email in Slack, then try again.`}});
        status = {...status, connected: true};
        return route.fulfill({json: status});
      }
      if (path === '/api/me/slack') status = {...status, connected: false};
      if (path === '/api/me/slack/preferences') status = {...status, types: {...status.types, [body.type]: body.enabled}};
      return route.fulfill({json: {status: 'OK'}});
    }
    if (path === '/api/me/slack') return route.fulfill({json: status});
    if (path === '/api/push/config') return route.fulfill({json: {enabled: false, publicKey: null}});
    if (path.endsWith('/preferences')) return route.fulfill({json: TYPES});
    if (path.endsWith('/calendar-feed')) return route.fulfill({json: {enabled: false, semesterId: null}});
    if (path.endsWith('/notifications')) return route.fulfill({json: {items: [], unreadCount: 0}});
    return route.fulfill({status: 404, json: {message: 'Unknown API'}});
  });
  await page.goto('/e2e/notifications/harness.html');
  await expect(page.getByRole('heading', {name: 'Private calendar'})).toBeVisible();
  return writes;
}

const block = (page: Page) => page.getByRole('region', {name: 'Slack messages'});

test('hidden without a Slack token or while officers have Slack off', async ({page}) => {
  await setup(page, {available: false, email: null, types: {}});
  await expect(page.getByRole('checkbox', {name: 'Request decisions'})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Slack messages'})).toHaveCount(0);
});

test('connect, choose types, disconnect', async ({page}) => {
  const writes = await setup(page, {});
  await expect(block(page)).toContainText('Off');
  await expect(block(page)).toContainText(`Connecting finds your Slack account by your email, ${EMAIL}.`);
  await expect(block(page).getByRole('checkbox')).toHaveCount(0);

  await block(page).getByRole('button', {name: 'Connect Slack'}).click();
  await expect(block(page)).toContainText('Connected');
  await expect(block(page)).toContainText(`Connected as ${EMAIL}. You get the notifications you chose above as direct messages`);
  expect(writes.at(-1)).toEqual({method: 'POST', path: '/api/me/slack', body: {}});

  const types = block(page).getByRole('group', {name: 'Also send to Slack'});
  await types.getByRole('checkbox', {name: 'New bulletin posts'}).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await expect(types.getByRole('checkbox', {name: 'New bulletin posts'})).not.toBeChecked();
  expect(writes.at(-1)).toEqual({method: 'POST', path: '/api/me/slack/preferences', body: {type: 'POST', enabled: false}});
  expect((await new AxeBuilder({page}).include('[aria-labelledby="me-slack-messages"]').analyze()).violations).toEqual([]);

  await block(page).getByRole('button', {name: 'Disconnect Slack'}).click();
  await expect(block(page).getByRole('button', {name: 'Connect Slack'})).toBeVisible();
  await expect.poll(() => writes.at(-1)).toEqual({method: 'DELETE', path: '/api/me/slack', body: {}});
});

test('no Slack account with the email says so plainly', async ({page}) => {
  await setup(page, {}, {found: false});
  await block(page).getByRole('button', {name: 'Connect Slack'}).click();
  await expect(block(page).getByRole('alert')).toHaveText(`No Slack account with ${EMAIL} in the One Army workspace. Use that email in Slack, then try again.`);
  await expect(block(page).getByRole('button', {name: 'Connect Slack'})).toBeVisible();
});

test('still connected after officers pause Slack: shown, so the member can disconnect', async ({page}) => {
  await setup(page, {available: false, connected: true});
  await expect(block(page)).toContainText('Officers have paused Slack messages for now.');
  await expect(block(page).getByRole('button', {name: 'Disconnect Slack'})).toBeVisible();
});
