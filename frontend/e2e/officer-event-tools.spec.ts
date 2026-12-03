import {test, expect} from '@playwright/test';
import {daysAhead, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// Phase 2 (spec decisions 21–22): QR, points, edit and count on the event page, for the event's own officers only.
const officerRow = (id: string, title: string, category: string) => ({id, semester_id: 's', title, category, points: 2, opens_at: daysAhead(4), closes_at: daysAhead(4.1),
  closed: false, password_required: false, mandatory: false, location: 'MSC', attendee_count: 7, kind: 'POINTS'});
const overrides = {
  '/api/officer/events/u2/attendance': {validCount: 7, attendance: [], event: officerRow('u2', 'Leadership Workshop II', 'Leadership')},
  '/api/officer/events/p2/attendance': {validCount: 12, attendance: [], event: officerRow('p2', 'Service at the Food Bank', 'Service')},
};

test('an officer gets QR, points, edit and the check-in count on the event page', async ({page}) => {
  const writes: string[] = [];
  await mockApi(page, {overrides, onWrite: (path) => {
    writes.push(path);
    return path.endsWith('/share') ? {token: 'tok123'} : undefined;
  }});
  await page.goto('/events/u2');
  const tools = page.getByRole('region', {name: 'Officer tools'});
  await expect(tools.getByRole('button', {name: 'Change type or points'})).toBeEnabled();
  await expect(tools.getByRole('button', {name: 'Edit event'})).toBeVisible();
  await expect(tools.getByRole('link', {name: '7 checked in'})).toHaveAttribute('href', '/officer/events/u2');
  await tools.getByRole('button', {name: 'Show link and QR'}).click();
  await expect(tools.getByLabel('Check-in link')).toHaveValue(/\/check-in\/tok123$/);
  await expect(tools.getByRole('img', {name: 'Event check-in QR'})).toBeVisible();
  expect(writes).toContain('/api/officer/events/u2/share');
  await expectNoSidewaysScroll(page);

  await tools.getByRole('button', {name: 'Change type or points'}).click();
  await expect(page.getByRole('dialog', {name: 'Edit event'}).getByLabel('Type')).toHaveValue('Leadership');
});

test('members never see officer tools', async ({page}) => {
  await mockApi(page, {role: 'member', overrides});
  await page.goto('/events/u2');
  await expect(page.getByRole('heading', {level: 1, name: 'Leadership Workshop II'})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Officer tools'})).toHaveCount(0);
});

test('a Service chair sees them on Service events only', async ({page}) => {
  await mockApi(page, {overrides: {...overrides,
    '/api/me': {id: 'm', displayName: 'Sam Service', role: 'officer', positions: ['service'], permissions: ['events_service', 'requests_service'], adminExists: true}}});
  await page.goto('/events/p2');
  await expect(page.getByRole('region', {name: 'Officer tools'}).getByRole('link', {name: '12 checked in'})).toBeVisible();
  await page.goto('/events/u2');
  await expect(page.getByRole('heading', {level: 1, name: 'Leadership Workshop II'})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Officer tools'})).toHaveCount(0);
});
