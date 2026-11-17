import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

test('members see the bar for restricted events on Progress and on the event page', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const section = page.getByRole('region', {name: 'Requirements'});
  await expect(section).toContainText('Semi Formal');
  await expect(section).toContainText('Not yet');
  await expect(section).toContainText('You need 4 more Service and 1 more Leadership by Dec 1.');
  await expect(section).toContainText('3 / 3');
  await expectNoSidewaysScroll(page);

  await section.getByRole('link', {name: /Semi Formal/}).click();
  await expect(page).toHaveURL(/\/events\/u3$/);
  await expect(page.getByRole('heading', {name: 'Point requirement'})).toBeVisible();
  await expect(page.getByText('Required to buy a Semi ticket')).toBeVisible();
  await expect(page.getByText('Points count when their event happened by Dec 1.')).toBeVisible();

  // The event list marks it as restricted.
  await page.goto('/events');
  await expect(page.getByRole('region', {name: 'Upcoming'}).getByRole('listitem').filter({hasText: 'Semi Formal'})).toContainText('Restricted');
});

test('a semester without restricted events shows no Requirements section', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/requirements': []}});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Requirements'})).toHaveCount(0);
  await expect(page.getByText('Policy not configured')).toHaveCount(0);
});

test('officers set a requirement, see who qualifies and export the list', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {
      '/api/officer/events/e1/requirement': {set: false},
      '/api/officer/events/e1/attendance': {validCount: 0, attendance: [], event: {id: 'e1', semester_id: 's', title: 'Firesides', category: 'Brotherhood', points: 2,
        opens_at: '2026-11-19T01:30:00Z', closes_at: '2026-11-19T03:30:00Z', closed: false, password_required: false, mandatory: true, location: 'MSC', attendee_count: 0}},
    },
    onWrite: (path, body) => {
      writes.push({path, body});
      return {status: 'SAVED'};
    },
  });
  await page.goto('/officer/events/e1');
  const panel = page.getByRole('region', {name: 'Point requirement'});
  await expect(panel).toContainText('Open to everyone');
  await panel.getByRole('button', {name: 'Set a requirement'}).click();
  const sheet = page.getByRole('dialog', {name: 'Set a point requirement'});
  await sheet.getByRole('button', {name: /Use the semester requirement/}).click();
  await expect(sheet.getByLabel('Service points')).toHaveValue('6');
  await sheet.getByLabel('Earned by').fill('2026-11-18');
  await sheet.getByLabel('Note for members (optional)').fill('Required to buy a Semi ticket');
  await sheet.getByRole('button', {name: 'Save requirement'}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/officer/events/e1/requirement')?.body).toEqual({
    serviceMin: 6, brotherhoodMin: 3, leadershipMin: 4, gdRequired: false, deadline: '2026-11-18', blockCheckIn: false, note: 'Required to buy a Semi ticket'});

  // An event that already has one: the qualifying list, filters and export.
  await page.goto('/officer/events/e3');
  const semi = page.getByRole('region', {name: 'Point requirement'});
  await expect(semi).toContainText('6 Service, 3 Brotherhood, 4 Leadership by Dec 1');
  await expect(semi).toContainText('can still check in');
  await semi.getByRole('button', {name: 'See who qualifies'}).click();
  await expect(semi).toContainText('2 of 4 active members qualify so far.');
  const table = semi.getByRole('table', {name: 'Who qualifies'});
  await expect(table.getByRole('row').filter({hasText: 'Alex Member'})).toContainText('Needs 4 Service, 1 Leadership');
  await semi.getByRole('button', {name: /qualify yet/}).click();
  await expect(table.getByRole('row')).toHaveCount(3); // header + 2
  const download = page.waitForEvent('download');
  await semi.getByRole('button', {name: 'Export CSV'}).click();
  expect((await download).suggestedFilename()).toBe('semi-formal-qualifying.csv');
  await expectNoSidewaysScroll(page);

  await semi.getByRole('button', {name: 'Remove', exact: true}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Remove requirement'}).click();
  await expect.poll(() => writes.some(w => w.path === '/api/officer/events/e3/requirement/remove')).toBe(true);
});

test('check-in refused by a requirement shows the reason, not success', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.route('**/api/check-ins/demo', route => route.request().method() === 'POST'
    ? route.fulfill({status: 403, json: {code: 'NOT_QUALIFIED', message: 'Check-in for this event is limited to members who met its point requirement by 2026-12-01. You needed 4 more Service.'}})
    : route.fallback());
  await page.goto('/check-in/demo');
  await page.getByLabel('Event password').fill('demo');
  await page.getByRole('button', {name: 'Confirm my attendance'}).click();
  await expect(page.getByRole('alert')).toContainText('You needed 4 more Service.');
  await expect(page.getByText('Your points have been recorded.')).toHaveCount(0);
});
