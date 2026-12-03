import {test, expect} from '@playwright/test';
import {daysAhead, mockApi} from './support/demo';

// Phase 2 (spec decisions 18 and 20): one Type per event; mandatory with or without points.
const event = {id: 'e9', semester_id: 's', title: 'Chapter Meeting', category: 'Service', points: 1, opens_at: daysAhead(2), closes_at: daysAhead(2.1),
  closed: false, password_required: false, mandatory: false, location: 'Rudder 301', attendee_count: 0, kind: 'POINTS'};

async function openEdit(page: import('@playwright/test').Page, writes: Array<{path: string; body: unknown}>) {
  await mockApi(page, {
    overrides: {'/api/officer/events/e9/attendance': {validCount: 0, attendance: [], event}, '/api/officer/events/e9/requirement': {set: false}},
    onWrite: (path, body) => {
      writes.push({path, body});
      return {status: 'SAVED', checkIns: 0};
    },
  });
  await page.goto('/officer/events/e9');
  await page.getByRole('button', {name: 'Edit event'}).click();
  return page.getByRole('dialog', {name: 'Edit event'});
}

test('a meeting can be mandatory with no type and no points', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  const sheet = await openEdit(page, writes);
  await expect(sheet.getByLabel('Type')).toHaveValue('Service');
  await sheet.getByLabel('Type').selectOption('');
  await expect(sheet.getByLabel('Points', {exact: true})).toHaveCount(0);
  await expect(sheet).toContainText('on the calendar only');
  await sheet.getByLabel(/Mandatory event/).check();
  await expect(sheet.getByLabel('Late after (optional)')).toBeVisible(); // mandatory keeps check-in
  await sheet.getByRole('button', {name: 'Save event'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/events/e9/edit')?.body).toMatchObject({
    earnsPoints: false, category: null, points: null, mandatory: true});
});

test('Gladiator Dash and Sponsorship Blitz events carry no points', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  const sheet = await openEdit(page, writes);
  await expect(sheet.getByLabel('Type').locator('option')).toHaveText(['None', 'Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Sponsorship Blitz']);
  await sheet.getByLabel('Type').selectOption('Gladiator Dash');
  await expect(sheet.getByLabel('Points', {exact: true})).toHaveCount(0);
  await sheet.getByRole('button', {name: 'Save event'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/events/e9/edit')?.body).toMatchObject({
    earnsPoints: true, category: 'Gladiator Dash', points: null, mandatory: false});
});

test('creating an attendance-only event sends no type', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {onWrite: (path, body) => {
    writes.push({path, body});
    return path === '/api/officer/events' ? {id: 'new', token: 'tok'} : {token: 'tok'};
  }});
  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Create event', exact: true}).click();
  const sheet = page.getByRole('dialog', {name: 'Create an event'});
  await sheet.getByLabel('Event name').fill('Chapter Meeting');
  await sheet.getByLabel('Type').selectOption({label: 'None (attendance only)'});
  await expect(sheet.getByLabel('Points', {exact: true})).toHaveCount(0);
  await sheet.getByLabel('Check-in opens').fill('2026-12-08T19:30');
  await sheet.getByLabel('Check-in closes').fill('2026-12-08T21:00');
  await sheet.getByLabel(/Mandatory event/).check();
  await sheet.getByRole('button', {name: 'Create event and QR'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/events')?.body).toMatchObject({category: null, points: 0, mandatory: true});
});

test('members see a typeless meeting as attendance only, not "0 points"', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {summary: {mandatoryHeld: 0, mandatoryAttended: 0, excused: 0, unexcused: 0, streak: 0, ratePercent: null, recent: []},
    events: [{id: 'm1', title: 'Chapter Meeting', category: null, points: 0, opens_at: daysAhead(2), closes_at: daysAhead(2.1), mandatory: true, location: null,
      status: 'UPCOMING', awarded_points: null, absence_status: null, absence_note: null, can_request_absence: true, kind: 'POINTS'},
    {id: 'g1', title: 'GD Tabling', category: 'Gladiator Dash', points: 0, opens_at: daysAhead(3), closes_at: daysAhead(3.1), mandatory: false, location: null,
      status: 'UPCOMING', awarded_points: null, absence_status: null, absence_note: null, can_request_absence: false, kind: 'POINTS'}]}}});
  await page.goto('/events/m1');
  await expect(page.getByRole('region', {name: 'Event details'})).toContainText('Attendance only');
  await expect(page.getByRole('region', {name: 'Event details'})).not.toContainText('null');
  await expect(page.getByRole('region', {name: 'Event details'})).not.toContainText('0 points');
  await page.goto('/events/g1');
  await expect(page.getByRole('region', {name: 'Event details'})).toContainText('Gladiator Dash');
  await expect(page.getByRole('region', {name: 'Event details'})).not.toContainText('0 points');
});

test('a chair can’t make a no-type meeting mandatory; that’s for the President and VP', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {
      '/api/officer/events/e9/attendance': {validCount: 0, attendance: [], event},
      '/api/officer/events/e9/requirement': {set: false},
      '/api/me': {id: 'm', displayName: 'Sam Service', role: 'officer', positions: ['service'], permissions: ['events_service', 'requests_service'], adminExists: true},
    },
    onWrite: (path, body) => {
      writes.push({path, body});
      return {status: 'SAVED', checkIns: 0};
    },
  });
  await page.goto('/officer/events/e9');
  await page.getByRole('button', {name: 'Edit event'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit event'});
  await expect(sheet.getByLabel('Type').locator('option')).toHaveText(['None', 'Service']);
  await sheet.getByLabel('Type').selectOption('');
  await expect(sheet.getByLabel(/Mandatory event/)).toBeDisabled();
  await expect(sheet).toContainText('Meetings with no type are run by the President and VP.');
});
