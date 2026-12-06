import {test, expect} from '@playwright/test';
import {daysAgo, daysAhead, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// Phase 2 (spec decisions 17–19): select events by search, then set one type and points on all of them.
const row = (id: string, title: string, category: string | null, extra: Record<string, unknown> = {}) => ({
  id, semester_id: 's', title, category, points: category && ['Service', 'Brotherhood', 'Leadership'].includes(category) ? 1 : 0,
  opens_at: daysAhead(3), closes_at: daysAhead(3.1), closed: false, password_required: false, mandatory: false, location: null,
  attendee_count: 0, kind: 'POINTS', ...extra,
});
const events = [
  row('s1', 'Still Creek Basketball', 'Brotherhood', {attendee_count: 6, opens_at: daysAgo(6), closes_at: daysAgo(6)}),
  row('s2', 'Still Creek Basketball (rematch)', 'Brotherhood'),
  row('m1', 'Chapter Meeting', null, {mandatory: true}),
  row('l1', 'Leadership Workshop', 'Leadership'),
];

test('officers select events by search and set their type and points in one go', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {'/api/officer/events': events},
    onWrite: (path, body) => {
      writes.push({path, body});
      return path.endsWith('/bulk-type') ? {updated: 2, withCheckIns: 1} : undefined;
    },
  });
  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Edit events'}).click();
  await expect(page.getByRole('button', {name: 'Cancel'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Create event'})).toHaveCount(0);

  await page.getByLabel('Search events').fill('still creek');
  await page.getByLabel(/Select all shown/).check();
  const bar = page.getByRole('region', {name: 'Selected events'});
  await expect(bar).toContainText('2 selected');
  // A selection survives a new search.
  await page.getByLabel('Search events').fill('');
  await expect(page.getByLabel('Select Still Creek Basketball', {exact: true})).toBeChecked();
  await expect(page.getByLabel('Select Chapter Meeting')).not.toBeChecked();
  await expectNoSidewaysScroll(page);

  await bar.getByRole('button', {name: 'Edit events'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit 2 events'});
  await expect(sheet.getByRole('button', {name: 'Save 2 events'})).toBeDisabled();
  await sheet.getByLabel('Type').selectOption('Gladiator Dash');
  await expect(sheet).toContainText('1 of the selected events already has check-ins');
  await expect(sheet.getByLabel('Points for each event')).toHaveCount(0);
  await sheet.getByLabel('Type').selectOption('Service');
  await sheet.getByLabel('Points for each event').fill('1');
  await sheet.getByRole('button', {name: 'Save 2 events'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/events/bulk-type')?.body).toEqual({eventIds: ['s1', 's2'], type: 'Service', points: 1, mandatory: null});
  await expect(page.getByText('2 events updated. 1 already had check-ins; those members keep their points.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Cancel'})).toHaveCount(0);
  await expect(bar).toHaveCount(0);
});

test('a chair can only select their own events', async ({page}) => {
  await mockApi(page, {
    overrides: {
      '/api/officer/events': events,
      '/api/me': {id: 'm', displayName: 'Sam Service', role: 'officer', positions: ['service'], permissions: ['events_service', 'requests_service'], adminExists: true},
    },
  });
  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Edit events'}).click();
  // Brotherhood, Leadership and the typeless meeting belong to other positions.
  await expect(page.getByLabel(/Select all shown \(0\)/)).toBeDisabled();
  await expect(page.getByText('Locked')).toHaveCount(4);
});

test('officers make a batch of meetings mandatory without touching their type or points', async ({page}) => {
  const meetings = [
    row('m1', 'Chapter Meeting', null, {kind: 'CALENDAR'}),
    row('m2', 'Chapter Meeting (week 2)', null, {kind: 'CALENDAR'}),
    row('s2', 'Still Creek Basketball (rematch)', 'Brotherhood'),
  ];
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {'/api/officer/events': meetings},
    onWrite: (path, body) => {
      writes.push({path, body});
      return path.endsWith('/bulk-type') ? {updated: 2, unchanged: 0, withCheckIns: 0} : undefined;
    },
  });
  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Edit events'}).click();
  await page.getByLabel('Search events').fill('chapter meeting');
  await page.getByLabel(/Select all shown/).check();
  await page.getByRole('region', {name: 'Selected events'}).getByRole('button', {name: 'Edit events'}).click();

  const sheet = page.getByRole('dialog', {name: 'Edit 2 events'});
  await expect(sheet.getByLabel('Type')).toHaveValue('');
  await expect(sheet.getByLabel('Type').locator('option', {hasText: 'No type (attendance only)'})).toHaveCount(1);
  await sheet.getByLabel('Mandatory').selectOption('Mandatory');
  await expect(sheet.getByLabel('Points for each event')).toHaveCount(0);
  await sheet.getByRole('button', {name: 'Save 2 events'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/events/bulk-type')?.body).toEqual({eventIds: ['m1', 'm2'], type: null, points: null, mandatory: true});
  await expect(page.getByText('2 events marked mandatory.')).toBeVisible();
});

test('a chair has no "No type" choice', async ({page}) => {
  await mockApi(page, {
    overrides: {
      '/api/officer/events': events,
      '/api/me': {id: 'm', displayName: 'Lee Leadership', role: 'officer', positions: ['leadership'], permissions: ['events_leadership'], adminExists: true},
    },
  });
  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Edit events'}).click();
  await page.getByLabel('Select Leadership Workshop').check();
  await page.getByRole('region', {name: 'Selected events'}).getByRole('button', {name: 'Edit events'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit 1 event'});
  await expect(sheet.getByLabel('Type').locator('option')).toHaveText(['Keep each event’s type and points', 'Leadership']);
  await expect(sheet.getByLabel('Mandatory')).toBeVisible();
});
