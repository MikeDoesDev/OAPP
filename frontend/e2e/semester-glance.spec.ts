import {test, expect, type Locator, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';
import {trackerFor, weekly} from './support/tracker';

// T33: a teammate's semester at a glance, goals by weeks, in their sheet and on their profile, for their group only.

const person = (id: string, display_name: string) => ({id, display_name, has_photo: false, last_activity: null});

/**
 * Ben's goals from the tracker (fall 2026, today Wednesday 9 December, the 16th week): lifting three times a week with
 * two weeks missed, reading in minutes from 2 September, and a one-time goal done in October.
 */
const BENS_TRACKER = trackerFor([
  {id: 'lift', title: 'Lift', kind: 'HABIT', emoji: '🏋️', color: 'green', target: 3, progress: 0, due_on: null, completed_at: null},
  {id: 'read', title: 'Read my Bible', kind: 'HABIT', unit: 'MINUTES', color: 'royal', target: 60, progress: 0, due_on: null, completed_at: null, created_on: '2026-09-02'},
  {id: 'call', title: 'Call home', kind: 'DONE', target: 1, progress: 1, due_on: null, completed_at: '2026-10-14T18:00:00Z'},
], {mine: false, member: 'x0', logs: {
  lift: weekly('2026-08-24', '2026-12-09', [0, 2, 4], 1, ['2026-09-21', '2026-11-02']),
  read: weekly('2026-09-02', '2026-12-09', [0, 3], 30),
}});

const home = {assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members: [person('m', 'Alex Member'), person('x0', 'Ben Hardy')], goals: [], feed: []};
const bensWeek = {member: person('x0', 'Ben Hardy'), latest: null};
const bensProfile = {id: 'x0', display_name: 'Ben Hardy', role: 'member', has_photo: false, socials: {}, self: false};

async function mock(page: Page, overrides: Record<string, unknown> = {}) {
  await mockApi(page, {role: 'member', overrides: {
    '/api/leadership/s/access': {manager: false},
    '/api/group/s': home,
    '/api/group/s/members/x0/week': bensWeek,
    '/api/group/s/tracker?member=x0': BENS_TRACKER,
    '/api/members/x0': bensProfile,
    ...overrides,
  }});
}

/** The sheet's own tabs; the tracker cards under This week have a Day | Month | Semester switch of their own. */
const tabs = (sheet: Locator) => sheet.getByRole('radiogroup', {name: "View Ben's"});

async function openSheet(page: Page) {
  await mock(page);
  await page.goto('/group');
  await page.getByRole('list', {name: 'Teammates'}).getByRole('button', {name: /^Ben Hardy's week/}).click();
  const sheet = page.getByRole('dialog', {name: "Ben's week"});
  await tabs(sheet).getByRole('radio', {name: 'Semester'}).click();
  return sheet;
}

test('the Semester tab in a teammate\'s sheet shows every goal by week', async ({page}) => {
  const sheet = await openSheet(page);
  await expect(tabs(sheet).getByRole('radio', {name: 'Semester'})).toHaveAttribute('aria-checked', 'true');
  const grid = sheet.getByTestId('glance-grid');
  await expect(grid.locator('.glance-row')).toHaveCount(3);
  await expect(grid.locator('.glance-row').first().locator('.glance-cell')).toHaveCount(16);
  // Lift: 13 full weeks, two with nothing logged, and this week (in progress, 2 of 3 so far: a ring) outlined.
  const lift = grid.locator('.glance-row').nth(0);
  await expect(lift.locator('.glance-cell.full')).toHaveCount(13);
  await expect(lift.locator('.glance-cell.current')).toHaveCount(1);
  await expect(lift.locator('.glance-cell').last()).toHaveClass(/current/);
  await expect(lift.locator('.glance-cell').last()).toHaveAttribute('data-shade', 'some');
  await expect(lift.locator('.glance-cell.none')).toHaveCount(2);
  // Read my Bible: set on 2 September, so the first week is blank.
  await expect(grid.locator('.glance-row').nth(1).locator('.glance-cell').first()).toHaveAttribute('data-shade', 'outside');
  // Call home: one mark, in its week.
  await expect(grid.locator('.glance-row').nth(2).locator('.glance-cell.full')).toHaveCount(1);
  // The table underneath, for screen readers.
  const table = sheet.getByRole('table', {name: "Ben's goals this semester"});
  await expect(table.getByRole('row', {name: /Lift/})).toContainText('13 of 15 weeks');
  await expect(table.getByRole('row', {name: /Read my Bible/})).toContainText('13 of 13 weeks');
  await expect(table.getByRole('row', {name: /Call home/})).toContainText('done in the week of Oct 12');
  // Back to This week: the tracker cards again.
  await tabs(sheet).getByRole('radio', {name: 'This week'}).click();
  await expect(sheet.getByRole('article')).toHaveCount(3);
});

test('the glance fits a 320 px phone', async ({page}) => {
  await page.setViewportSize({width: 320, height: 700});
  const sheet = await openSheet(page);
  const grid = sheet.getByTestId('glance-grid');
  await expect(grid.locator('.glance-row')).toHaveCount(3);
  expect(await grid.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const box = (await grid.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  await expectNoSidewaysScroll(page, ' with the glance open');
});

test("a teammate's profile shows their semester", async ({page}) => {
  await mock(page);
  const request = page.waitForRequest('**/api/group/s/tracker?member=x0');
  await page.goto('/members/x0');
  await request;
  const section = page.getByRole('region', {name: /^Semester/});
  await expect(section).toContainText('only your group sees this');
  await expect(section.getByTestId('glance-grid').locator('.glance-row')).toHaveCount(3);
});

test("another group's member sees no Semester section on the profile", async ({page}) => {
  await mock(page);
  // The tracker turns away anyone outside the group (GoalTracker.java): 404 for another group, 403 for no group.
  await page.route('**/api/group/s/tracker?member=x0', (route) =>
    route.fulfill({status: 404, json: {code: 'MEMBER_NOT_FOUND', message: "This member isn't in your group."}}));
  const request = page.waitForRequest('**/api/group/s/tracker?member=x0');
  await page.goto('/members/x0');
  await request;
  await expect(page.getByRole('heading', {name: 'Ben Hardy'})).toBeVisible();
  await expect(page.getByRole('region', {name: /^Semester/})).toHaveCount(0);
  await expect(page.getByTestId('glance-grid')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('an alumnus sees no Semester section and never asks for it', async ({page}) => {
  let asked = false;
  await mock(page, {'/api/me': {id: 'a', displayName: 'Sam Senior', role: 'member', alumnus: true, responsibilities: []}});
  page.on('request', (r) => {
    if (r.url().includes('/api/group/')) asked = true;
  });
  await page.goto('/members/x0');
  await expect(page.getByRole('heading', {name: 'Ben Hardy'})).toBeVisible();
  await expect(page.getByRole('region', {name: /^Semester/})).toHaveCount(0);
  expect(asked).toBe(false);
});

test('your own profile shows no Semester section', async ({page}) => {
  await mock(page, {'/api/members/x0': {...bensProfile, self: true}});
  await page.goto('/members/x0');
  await expect(page.getByRole('heading', {name: 'Ben Hardy'})).toBeVisible();
  await expect(page.getByRole('region', {name: /^Semester/})).toHaveCount(0);
});

test('the glance passes an accessibility scan in light and dark', async ({page}) => {
  for (const theme of ['light', 'dark'] as const) {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    const sheet = await openSheet(page);
    await expect(sheet.getByTestId('glance-grid').locator('.glance-row')).toHaveCount(3);
    // The tab just left fades from the selected color: scan once it has settled.
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
    let results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => `${theme} sheet: ${v.id}`)).toEqual([]);
    await page.goto('/members/x0');
    await expect(page.getByRole('region', {name: /^Semester/}).getByTestId('glance-grid')).toBeVisible();
    results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.map((v) => `${theme} profile: ${v.id}`)).toEqual([]);
  }
});
