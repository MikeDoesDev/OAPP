import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {addDays, centralDay, daysAgo, mockApi, mondayOf, weeklyGoal} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T31: teammates' faces at the top of Group, a dot for news since you last looked, and a tap for their week.

const person = (id: string, display_name: string, last_activity: string | null = null) => ({id, display_name, has_photo: false, last_activity});

/** Out of order on purpose: the strip sorts them. Ben and Carlos have news this week; Dana has none. */
const MEMBERS = [person('m', 'Alex Member', daysAgo(0.01)), person('x1', 'Carlos Reyes', daysAgo(0.05)), person('x2', 'Dana Wu'), person('x0', 'Ben Hardy', daysAgo(0.2))];

/** Ben's goals this week as his teammates get them: his Only me goals never leave the server. */
const his = (id: string, title: string, extra: Record<string, unknown>) => weeklyGoal(id, title, {member_id: 'x0', display_name: 'Ben Hardy', mine: false, ...extra});
const BENS_WEEK = {
  member: person('x0', 'Ben Hardy'),
  goals: [
    his('lift', 'Lift', {emoji: '🏋️', color: 'green', target: 3, boxes: [1, 2]}),
    his('call', 'Call home', {target: 2, boxes: [1, 2], completed_at: daysAgo(0.1)}),
    his('essay', 'Finish my essay', {kind: 'DONE', target: 1, due_on: addDays(mondayOf(centralDay(new Date())), 6)}),
  ],
  latest: {id: 'u1', kind: 'PROGRESS', body: null, delta: 1, ticked: true, created_at: daysAgo(0.2), member_id: 'x0', display_name: 'Ben Hardy', has_photo: false,
    goal_id: 'lift', goal_title: 'Lift', goal_kind: 'HABIT', goal_target: 3, goal_progress: 2, cheers: 1, cheered: false},
};

const home = (members = MEMBERS) => ({assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members, goals: [], feed: []});

async function open(page: Page, members = MEMBERS) {
  await mockApi(page, {role: 'member', overrides: {
    '/api/leadership/s/access': {manager: false},
    '/api/group/s': home(members),
    '/api/group/s/members/x0/week': BENS_WEEK,
    '/api/group/s/members/x1/week': {member: person('x1', 'Carlos Reyes'), goals: [], latest: null},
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

test("a tap opens their week: this week's goals with their boxes, and their latest update", async ({page}) => {
  const strip = await open(page);
  const request = page.waitForRequest('**/api/group/s/members/x0/week');
  await strip.getByRole('button', {name: /^Ben Hardy's week/}).click();
  await request;
  const sheet = page.getByRole('dialog', {name: "Ben's week"});
  await expect(sheet.getByRole('article')).toHaveCount(3);
  await expect(sheet.getByText('4 of 6 done', {exact: true})).toBeVisible();
  const lift = sheet.getByRole('article', {name: 'Lift'});
  await expect(lift).toContainText('2 of 3 done');
  await expect(lift.locator('.goal-box')).toHaveCount(3);
  await expect(lift.locator('.goal-box.ticked')).toHaveCount(2);
  await expect(sheet.getByRole('article', {name: 'Finish my essay'})).toContainText('Not done yet');
  await expect(sheet.getByRole('article', {name: 'Finish my essay'})).toContainText(/Due (Sun|today)/);
  // Read-only: nothing to tick or change on someone else's goal, no other time spans, and no points anywhere.
  await expect(sheet.getByRole('checkbox')).toHaveCount(0);
  await expect(sheet.getByRole('button', {name: /^Edit/})).toHaveCount(0);
  await expect(sheet.getByRole('radiogroup')).toHaveCount(0);
  await expect(sheet).not.toContainText('points');
  await expect(sheet.locator('.teammate-latest')).toContainText('Ben checked off Lift');
  await expect(sheet.getByRole('link', {name: 'View profile'})).toHaveAttribute('href', '/members/x0');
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
  await expect(sheet).toContainText('No goals this week yet');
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
