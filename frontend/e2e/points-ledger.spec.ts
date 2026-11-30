import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const progress = {
  categories: {
    Service: {earned: 3, required: 6, remaining: 3, pace: {status: 'BEHIND', expectedByToday: 5, perWeekToCatchUp: 1, daysLeft: 20, dueOn: '2026-12-13'}},
    Brotherhood: {earned: 3, required: 3, remaining: 0, pace: {status: 'COMPLETE', expectedByToday: 2, perWeekToCatchUp: 0, daysLeft: 20, dueOn: '2026-12-13'}},
    Leadership: {earned: 2, required: 4, remaining: 2, pace: {status: 'ON_TRACK', expectedByToday: 2, perWeekToCatchUp: 1, daysLeft: 20, dueOn: '2026-12-13'}},
  },
  pending: {Service: 2, Brotherhood: 0, Leadership: 0},
  semester: {startsOn: '2026-08-24', endsOn: '2026-12-13'},
};
const ledger = {
  category: 'Service',
  total: 3,
  rows: [
    {kind: 'ADJUSTMENT', title: null, eventId: null, points: 1, late: false, at: '2026-11-12T18:00:00Z', reason: 'Helped set up'},
    {kind: 'REMOVED', title: 'Park cleanup', eventId: 'b', points: 0, late: false, at: '2026-11-10T18:00:00Z', reason: 'Left early'},
    {kind: 'CHECKED_IN', title: 'Food bank', eventId: 'a', points: 2, late: true, at: '2026-11-08T15:04:00Z', reason: null},
  ],
  pending: [{id: 'r', kind: 'OTHER', points: 2, title: null, description: 'Blood drive', submitted_at: '2026-11-20T18:00:00Z'}],
};

test('a member traces a category total back to every record', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/progress': progress, '/api/me/points/Service': ledger, '/api/me/events': {events: [], summary: {}}}});
  await page.goto('/progress');
  await expect(page.getByText('+2 pending, waiting for an officer')).toBeVisible();
  await page.getByRole('button', {name: 'Service: 3 of 6 points. See where they came from'}).click();
  const sheet = page.getByRole('dialog', {name: 'Service points'});
  await expect(sheet.getByText('3 points counted this semester')).toBeVisible();
  const list = sheet.getByRole('list', {name: 'Where your Service points came from'});
  await expect(list.getByText(/Counted: checked in .* · late/)).toBeVisible();
  await expect(list.getByText('Not counted: an officer removed this credit (Left early)')).toBeVisible();
  await expect(list.getByText('Officer adjustment: Helped set up')).toBeVisible();
  await expect(sheet.getByRole('heading', {name: 'Waiting for an officer'})).toBeVisible();
  await expect(sheet.getByText('+2 pending')).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('the most useful next step sits at the top of Progress', async ({page}) => {
  const open = {id: 'o', title: 'Firesides', category: 'Brotherhood', points: 1, mandatory: false, kind: 'POINTS', status: 'OPEN',
    opens_at: new Date(Date.now() - 600000).toISOString(), closes_at: new Date(Date.now() + 3600000).toISOString(), location: null, can_request_absence: false};
  await mockApi(page, {role: 'member', overrides: {'/api/me/progress': progress, '/api/me/events': {events: [open], summary: {}}}});
  await page.goto('/progress');
  const card = page.getByRole('region', {name: 'Needs your attention'});
  await expect(card.getByText('Check-in is open for Firesides')).toBeVisible();
  await card.getByRole('link', {name: 'Open event'}).click();
  await expect(page).toHaveURL(/\/events\/o$/);
});

test('with nothing open, a category behind pace is the next step', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/progress': progress, '/api/me/events': {events: [], summary: {}}}});
  await page.goto('/progress');
  await expect(page.getByRole('region', {name: 'Needs your attention'}).getByText("You're 2 Service points behind pace.")).toBeVisible();
});
