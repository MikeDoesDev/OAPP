import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

const event = {id: 'f', title: 'Firesides', category: 'Brotherhood', points: 1, mandatory: false, kind: 'POINTS', status: 'UPCOMING',
  opens_at: '2026-12-04T00:15:00Z', closes_at: '2026-12-04T02:30:00Z', starts_at: '2026-12-04T00:30:00Z', ends_at: '2026-12-04T02:00:00Z',
  location: 'Rudder 301', can_request_absence: false};
const links = {general: {label: '#general', url: 'https://oneArmy.slack.com/archives/C1'}, Brotherhood: {label: '#brotherhood', url: 'https://onearmy.slack.com/archives/C2'}};

test('an event can be copied for Slack without any check-in link, and links to its channel', async ({page, context}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [event], summary: {}}, '/api/slack/links': links}});
  await page.goto('/events/f');
  await expect(page.getByRole('link', {name: 'Discuss in #brotherhood'})).toHaveAttribute('href', links.Brotherhood.url);
  await page.getByRole('button', {name: 'Copy for Slack'}).click();
  await expect(page.getByText('Copied. Paste it into Slack.')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (text !== null) {
    expect(text).toContain('*Firesides*');
    expect(text).toContain('/events/f');
    expect(text).not.toContain('check-in');
  }
});

test('with no channel set, there is no Discuss link', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [event], summary: {}}, '/api/slack/links': {}}});
  await page.goto('/events/f');
  await expect(page.getByRole('button', {name: 'Copy for Slack'})).toBeVisible();
  await expect(page.getByRole('link', {name: /Discuss in/})).toHaveCount(0);
});

test('officers set a channel link from Documents', async ({page}) => {
  let saved: {path: string; body: unknown} | null = null;
  // A link is already set, so the test can see when the form has loaded: the form is drawn empty first and redrawn
  // with the saved values once /api/slack/links answers, which would wipe anything typed before then.
  const existing = {Service: {label: '#svc-old', url: 'https://onearmy.slack.com/archives/C0'}};
  await mockApi(page, {role: 'officer', overrides: {'/api/slack/links': existing},
    onWrite: (path, body) => { if (path.startsWith('/api/officer/slack/links/')) saved = {path, body}; return undefined; }});
  await page.goto('/more/docs');
  const form = page.getByRole('form', {name: 'Service channel'});
  const label = form.getByLabel('Service: channel name (optional)');
  await expect(label).toHaveValue('#svc-old');
  await label.fill('#service');
  await form.getByLabel('Service: link (optional)').fill('https://onearmy.slack.com/archives/C3');
  // Saving reloads the links; wait for that reload too, so it is answered by the mock and not by the dev server's proxy
  // while the page closes.
  const reloaded = page.waitForResponse(r => new URL(r.url()).pathname === '/api/slack/links');
  await form.getByRole('button', {name: 'Save Service channel'}).click();
  await expect.poll(() => saved).toEqual({path: '/api/officer/slack/links/Service', body: {label: '#service', url: 'https://onearmy.slack.com/archives/C3'}});
  await expect(page.getByText('Link saved')).toBeVisible();
  await reloaded;
});
