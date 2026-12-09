import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {daysAgo, daysAhead, ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T22: Home's "Coming up" card: the next three events, their points, which are mandatory, and the needed-points hint.

const summary = {mandatoryHeld: 0, mandatoryAttended: 0, excused: 0, unexcused: 0, streak: 0, ratePercent: null, recent: [],
  semesterCounted: 0, semesterAttended: 0, semesterPercent: null, highAttendance: false, highPercent: 80};
const withEvents = (events: unknown[]) => ({overrides: {'/api/me/events': {summary, events}}});
const card = (page: Page) => page.getByRole('region', {name: 'Coming up'});

async function expectNoAxeViolations(page: Page) {
  const result = await new AxeBuilder({page}).include('.coming-up').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test('shows the next three events with their points, mandatory and open check-in, and opens one', async ({page}) => {
  // Demo data: two past events, Ring Dunk Support (open now), Firesides (mandatory), Leadership Workshop II, Semi Formal.
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const rows = card(page).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Ring Dunk Support');
  await expect(rows.nth(0)).toContainText('+2 Brotherhood');
  await expect(rows.nth(0)).toContainText('Check-in open');
  await expect(rows.nth(1)).toContainText('Firesides');
  await expect(rows.nth(1)).toContainText('Mandatory');
  await expect(rows.nth(2)).toContainText('+2 Leadership');
  // Leadership Workshop II earns a needed category, so there's no hint, and the old card is gone.
  await expect(card(page)).not.toContainText('Next chance for');
  await expect(page.getByRole('region', {name: 'Next chances to earn points'})).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await expectNoAxeViolations(page);

  await rows.nth(1).getByRole('link').click();
  await expect(page).toHaveURL(/\/events\/u1$/);
});

test('labels events without points, and points to the next event in a needed category', async ({page}) => {
  await mockApi(page, {role: 'member', ...withEvents([
    ev('m1', 'Chapter Meeting', daysAhead(1), 'UPCOMING', {category: null, points: 0, mandatory: true}),
    ev('m2', 'Silver Taps', daysAhead(2), 'UPCOMING', {category: null, points: 0, mandatory: true}),
    ev('c1', 'Finals study night', daysAhead(3), 'UPCOMING', {category: null, points: 0, kind: 'CALENDAR'}),
    ev('s1', 'Food bank', daysAhead(6), 'UPCOMING', {category: 'Service'}),
  ])});
  await page.goto('/progress');
  const rows = card(page).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Mandatory');
  await expect(rows.nth(1)).toContainText('Silver Taps');
  await expect(rows.nth(2)).toContainText('No points');
  await expect(card(page)).toContainText('Next chance for Service: Food bank');
  await expectNoSidewaysScroll(page);
  await expectNoAxeViolations(page);

  await card(page).getByRole('link', {name: /^Food bank/}).click();
  await expect(page).toHaveURL(/\/events\/s1$/);
});

test('says so when the calendar has nothing left', async ({page}) => {
  await mockApi(page, {role: 'member', ...withEvents([ev('p1', 'Chapter Meeting', daysAgo(5), 'ATTENDED', {mandatory: true})])});
  await page.goto('/progress');
  await expect(card(page)).toContainText('Nothing else on the calendar yet.');
  await expect(card(page).getByRole('listitem')).toHaveCount(0);
});

test('the next event slides in the moment one ends', async ({page}) => {
  const endsSoon = new Date(Date.now() + 2500).toISOString();
  await mockApi(page, {role: 'member', ...withEvents([
    ev('a', 'Ending now', daysAgo(0.05), 'HAPPENING', {category: null, points: 0, kind: 'CALENDAR', closes_at: endsSoon, ends_at: endsSoon}),
    ev('b', 'Second', daysAhead(1), 'UPCOMING'),
    ev('c', 'Third', daysAhead(2), 'UPCOMING'),
    ev('d', 'Fourth', daysAhead(3), 'UPCOMING'),
  ])});
  await page.goto('/progress');
  const rows = card(page).getByRole('listitem');
  await expect(rows.nth(0)).toContainText('Ending now');
  await expect(rows.nth(0)).not.toContainText('Ending now', {timeout: 8000});
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText('Fourth');
});
