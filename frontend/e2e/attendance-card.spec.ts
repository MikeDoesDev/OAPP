import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** The Mandatory attendance card stays visible: above the list and the calendar, and before the first mandatory event. */
test('the attendance record shows above the calendar too', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/events/calendar');
  const card = page.getByRole('region', {name: 'Mandatory attendance'});
  await expect(card).toBeVisible();
  await expect(card.getByText(/of the last \d+ attended/)).toBeVisible();
  await page.getByRole('radio', {name: 'List'}).click();
  await expect(page.getByRole('region', {name: 'Mandatory attendance'})).toBeVisible();
});

test('before the first mandatory event, the card says when the record starts', async ({page}) => {
  const soon = new Date(Date.now() + 3 * 86400000).toISOString();
  const later = new Date(Date.now() + 3 * 86400000 + 7200000).toISOString();
  const events = [
    {id: 'opt', title: 'Social', category: 'Brotherhood', points: 1, mandatory: false, kind: 'POINTS', status: 'UPCOMING', opens_at: soon, closes_at: later, location: null, can_request_absence: false},
    {id: 'man', title: 'Chapter meeting', category: 'Service', points: 1, mandatory: true, kind: 'POINTS', status: 'UPCOMING', opens_at: soon, closes_at: later, location: null, can_request_absence: false},
  ];
  const summary = {mandatoryHeld: 0, mandatoryAttended: 0, excused: 0, unexcused: 0, streak: 0, ratePercent: null, lastTen: []};
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events, summary}}});
  await page.goto('/events');
  const card = page.getByRole('region', {name: 'Mandatory attendance'});
  await expect(card.getByText(/Your record starts after the first mandatory event this semester/)).toBeVisible();
  await card.getByRole('link', {name: 'Chapter meeting'}).click();
  await expect(page).toHaveURL(/\/events\/man$/);
});

test('with no mandatory events scheduled, the card says so', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [], summary: null}}});
  await page.goto('/events');
  await expect(page.getByRole('region', {name: 'Mandatory attendance'}).getByText(/None are scheduled yet/)).toBeVisible();
});
