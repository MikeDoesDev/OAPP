import {test, expect} from '@playwright/test';
import {daysAgo, demoData, ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const base = demoData('/api/me/events', 'member') as {summary: unknown};
const events = [
  ev('a1', 'Fall Kickoff', daysAgo(40), 'ATTENDED', {points: 2, awarded_points: 2}),
  ev('a2', 'Brotherhood Night', daysAgo(33), 'ATTENDED', {category: 'Brotherhood', points: 3, awarded_points: 3}),
  ev('a3', 'Pancake Social', daysAgo(28), 'NOT_ATTENDED', {points: 1}),
  ev('a4', 'Leadership Workshop', daysAgo(21), 'LATE', {category: 'Leadership', points: 3, awarded_points: 3}),
  ev('a5', 'Service at the Food Bank', daysAgo(9), 'MISSED', {mandatory: true, can_request_absence: true}),
  ev('a6', 'Ring Dunk Support', daysAgo(2), 'ATTENDED', {points: 2, awarded_points: 2}),
];

test('each past event is its own card, and attended ones show the total building up', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('events-view', 'list'));
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {summary: base.summary, events}}});
  await page.goto('/events');
  const past = page.getByRole('region', {name: 'Past events'});
  await expect(past).toContainText('4 events attended');
  await expect(past).toContainText('10 points earned');
  await expect(past.getByRole('img', {name: /^Points built up, oldest first: Fall Kickoff \+2, Brotherhood Night \+3/})).toBeVisible();

  const cards = past.getByRole('listitem');
  await expect(cards).toHaveCount(6);
  await expect(cards.first()).toContainText('Ring Dunk Support');
  await expect(cards.filter({hasText: 'Ring Dunk Support'})).toContainText('+2 points10 points so far');
  await expect(cards.filter({hasText: 'Leadership Workshop'})).toContainText('+3 points8 points so far');
  await expect(cards.filter({hasText: 'Fall Kickoff'})).toContainText('+2 points2 points so far');
  await expect(cards.filter({hasText: 'Pancake Social'})).not.toContainText('so far');
  await expect(cards.filter({hasText: 'Service at the Food Bank'}).getByRole('button', {name: 'Request excused absence'})).toBeVisible();

  // Filtering doesn't change the totals: they're the semester's, not the filter's.
  await past.getByRole('button', {name: 'Attended'}).click();
  await expect(cards).toHaveCount(4);
  await expect(cards.filter({hasText: 'Leadership Workshop'})).toContainText('8 points so far');
  await expectNoSidewaysScroll(page);
});
