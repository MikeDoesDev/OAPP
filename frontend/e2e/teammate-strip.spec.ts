import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {daysAgo, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';
import {trackerFor} from './support/tracker';

// T31: teammates' faces at the top of Group, a dot for news since you last looked, and a tap for their week.

const person = (id: string, display_name: string, last_activity: string | null = null) => ({id, display_name, has_photo: false, last_activity});

/** Out of order on purpose: the strip sorts them. Ben and Carlos have news this week; Dana has none. */
const MEMBERS = [person('m', 'Alex Member', daysAgo(0.01)), person('x1', 'Carlos Reyes', daysAgo(0.05)), person('x2', 'Dana Wu'), person('x0', 'Ben Hardy', daysAgo(0.2))];

const BENS_WEEK = {
  member: person('x0', 'Ben Hardy'),
  latest: {id: 'u1', kind: 'PROGRESS', body: 'River trail', delta: 31, created_at: daysAgo(0.2), member_id: 'x0', display_name: 'Ben Hardy', has_photo: false,
    goal_id: 'run', goal_title: 'Run', goal_kind: 'HABIT', goal_unit: 'MILES', goal_target: 100, goal_progress: 31, cheers: 1, cheered: false},
};

/** Ben's goals as the tracker shows them, read-only (T32): this week, Monday 7 December to Wednesday the 9th. */
const BENS_TRACKER = trackerFor([
  {id: 'lift', title: 'Lift', kind: 'HABIT', emoji: '🏋️', color: 'green', target: 3, progress: 0, due_on: null, completed_at: null},
  {id: 'run', title: 'Run', kind: 'HABIT', unit: 'MILES', target: 100, progress: 0, due_on: null, completed_at: null},
  {id: 'half', title: 'Run a half marathon', kind: 'DONE', target: 1, progress: 0, due_on: '2027-03-01', completed_at: null},
], {mine: false, member: 'x0', logs: {lift: {'2026-12-07': 1, '2026-12-08': 1}, run: {'2026-12-08': 31}}});

const home = (members = MEMBERS) => ({assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members, goals: [], feed: []});

async function open(page: Page, members = MEMBERS) {
  await mockApi(page, {role: 'member', overrides: {
    '/api/leadership/s/access': {manager: false},
    '/api/group/s': home(members),
    '/api/group/s/members/x0/week': BENS_WEEK,
    '/api/group/s/members/x1/week': {member: person('x1', 'Carlos Reyes'), latest: null},
    '/api/group/s/tracker?member=x0': BENS_TRACKER,
    '/api/group/s/tracker?member=x1': trackerFor([], {mine: false, member: 'x1'}),
  }});
  await page.goto('/group');
  return page.getByRole('list', {name: 'Teammates'});
}

test('the strip shows teammates alphabetically, not you, with a dot for news', async ({page}) => {
  const strip = await open(page);
  await expect(strip.locator('.teammate-name')).toHaveText(['Ben', 'Carlos', 'Dana']);
  await expect(strip.getByRole('button', {name: "Ben Hardy's week, new activity"})).toBeVisible();
  await expect(strip.getByRole('button', {name: "Carlos Reyes's week, new activity"})).toBeVisible();
  await expect(strip.getByRole('button', {name: "Dana Wu's week", exact: true})).toBeVisible();
  await expect(strip.getByTestId('news-dot')).toHaveCount(2);
});

test("a tap opens their week: their tracker cards with units, boxes and deadlines, and their latest update", async ({page}) => {
  const strip = await open(page);
  const request = page.waitForRequest('**/api/group/s/members/x0/week');
  const tracker = page.waitForRequest('**/api/group/s/tracker?member=x0');
  await strip.getByRole('button', {name: /^Ben Hardy's week/}).click();
  await request;
  await tracker;
  const sheet = page.getByRole('dialog', {name: "Ben's week"});
  await expect(sheet.getByRole('article')).toHaveCount(3);
  await expect(sheet.getByRole('article', {name: 'Lift'})).toContainText('2 of 3 this week');
  await expect(sheet.getByRole('article', {name: 'Lift'}).locator('.goal-boxes li.filled')).toHaveCount(2);
  await expect(sheet.getByRole('article', {name: 'Run', exact: true})).toContainText('3.1 of 10 mi this week');
  await expect(sheet.getByRole('article', {name: 'Run a half marathon'})).toContainText('Due Mar 1');
  // Read-only: nothing to log, edit or archive on someone else's goal, and no points anywhere.
  await expect(sheet.getByRole('button', {name: /^Log|More|Mark done|Check in/})).toHaveCount(0);
  // One Semester control (T37): the sheet's This week | Semester tabs. The cards show this week, with no switch of their own.
  await expect(sheet.getByRole('radiogroup')).toHaveCount(1);
  await expect(sheet.getByRole('radiogroup', {name: "View Ben's"})).toBeVisible();
  await expect(sheet.getByRole('radiogroup', {name: 'Show goals by'})).toHaveCount(0);
  await expect(sheet.locator('.semester-grid, .month-grid')).toHaveCount(0);
  await expect(sheet).not.toContainText('points');
  await expect(sheet.locator('.teammate-latest')).toContainText('Ben logged 3.1 mi on Run');
  await expect(sheet.locator('.teammate-latest')).toContainText('River trail');
  await expect(sheet.getByRole('link', {name: 'View profile'})).toHaveAttribute('href', '/members/x0');
});

test('their cards stay on this week even when your own goals are set to Month', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('goal-tracker-view', JSON.stringify('month')));
  const strip = await open(page);
  await strip.getByRole('button', {name: /^Ben Hardy's week/}).click();
  const sheet = page.getByRole('dialog', {name: "Ben's week"});
  await expect(sheet.getByRole('article', {name: 'Lift'})).toContainText('2 of 3 this week');
  await expect(sheet.locator('.month-grid, .month-nav')).toHaveCount(0);
  await expect(sheet.getByRole('radiogroup', {name: 'Show goals by'})).toHaveCount(0);
});

test('opening a week clears its dot, and it stays cleared on this device', async ({page}) => {
  const strip = await open(page);
  await strip.getByRole('button', {name: /^Ben Hardy's week/}).click();
  await page.getByRole('dialog', {name: "Ben's week"}).getByRole('button', {name: 'Close'}).click();
  await expect(strip.getByRole('button', {name: "Ben Hardy's week", exact: true})).toBeVisible();
  await expect(strip.getByTestId('news-dot')).toHaveCount(1); // Carlos still has news

  await page.reload();
  await expect(strip.getByRole('button', {name: "Ben Hardy's week", exact: true})).toBeVisible();
  await expect(strip.getByRole('button', {name: "Carlos Reyes's week, new activity"})).toBeVisible();
});

test('news after you looked brings the dot back', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('teammates-seen', JSON.stringify({x0: Date.now() - 86_400_000})));
  const strip = await open(page, [person('m', 'Alex Member'), person('x0', 'Ben Hardy', daysAgo(0.2)), person('x2', 'Dana Wu', daysAgo(2))]);
  await expect(strip.getByRole('button', {name: "Ben Hardy's week, new activity"})).toBeVisible();
  await expect(strip.getByRole('button', {name: "Dana Wu's week, new activity"})).toBeVisible();
});

test('cheering their latest update from the sheet', async ({page}) => {
  const strip = await open(page);
  await strip.getByRole('button', {name: /^Ben Hardy's week/}).click();
  const sheet = page.getByRole('dialog', {name: "Ben's week"});
  const cheer = sheet.getByRole('button', {name: /^Cheer for Ben Hardy, 1 so far/});
  await expect(cheer).toHaveText('👏1');
  const request = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/group/updates/u1/cheer'));
  await cheer.click();
  expect((await request).postDataJSON()).toEqual({on: true});
  await expect(sheet.getByRole('button', {name: /^Remove your cheer for Ben Hardy, 2 so far/})).toHaveAttribute('aria-pressed', 'true');
});

test('a teammate with nothing shared yet', async ({page}) => {
  const strip = await open(page);
  await strip.getByRole('button', {name: /^Carlos Reyes's week/}).click();
  const sheet = page.getByRole('dialog', {name: "Carlos's week"});
  await expect(sheet).toContainText('No goals yet');
  await expect(sheet).toContainText('No updates yet.');
});

test('the strip scrolls sideways inside its own box at 320 px, and the sheet fits', async ({page}) => {
  await page.setViewportSize({width: 320, height: 700});
  const many = ['Ben Hardy', 'Carlos Reyes', 'Daniel Okafor', 'Ethan Brooks', 'Frank Liu', 'Grant Walker', 'Henry Patel', 'Isaac Moore']
    .map((name, i) => person(i === 0 ? 'x0' : `y${i}`, name, daysAgo(i)));
  const strip = await open(page, [person('m', 'Alex Member'), ...many]);
  await expect(strip.getByRole('button')).toHaveCount(8);
  expect(await strip.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await expectNoSidewaysScroll(page, ' with the strip');
  await strip.getByRole('button', {name: /^Ben Hardy's week/}).click();
  await expect(page.getByRole('dialog', {name: "Ben's week"}).getByRole('article')).toHaveCount(3);
  await expectNoSidewaysScroll(page, ' with the sheet open');
});

test('the strip and the week sheet pass an accessibility scan in light and dark', async ({page}) => {
  for (const theme of ['light', 'dark'] as const) {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    const strip = await open(page);
    let results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => `${theme} strip: ${v.id}`)).toEqual([]);
    await strip.getByRole('button', {name: /^Ben Hardy's week/}).click();
    await expect(page.getByRole('dialog', {name: "Ben's week"}).getByRole('article')).toHaveCount(3);
    results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => `${theme} sheet: ${v.id}`)).toEqual([]);
  }
});
