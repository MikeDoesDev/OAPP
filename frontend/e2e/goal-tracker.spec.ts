import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';
import {trackerFor, weekly, type Logs} from './support/tracker';

// T32: your goals as tracker cards, with Check-in, streaks and the Day | Month | Semester switch.

const TODAY = '2026-12-09'; // a Wednesday

const goal = (id: string, fields: Record<string, unknown>) => ({
  id, member_id: 'm', display_name: 'Alex Member', kind: 'HABIT', unit: 'TIMES', visibility: 'GROUP', color: null, emoji: null,
  target: 3, progress: 0, week_progress: 0, has_logs: true, due_on: null, completed_at: null, mine: true, photo_count: 0, ...fields,
});

const GOALS = [
  goal('w', {title: 'Work out', emoji: '💪', color: 'green', target: 3}),
  goal('p', {title: 'Pray', unit: 'MINUTES', visibility: 'ONLY_ME', emoji: '🙏', color: 'royal', target: 150}),
  goal('r', {title: 'Read', kind: 'COUNT', unit: 'PAGES', target: 300, progress: 120, due_on: '2026-12-10'}),
];

/** A small fake server: check-ins are kept, so the tracker and the Group tab answer with them, as the real one does. */
async function open(page: Page, {path = '/group', width}: {path?: string; width?: number} = {}) {
  if (width) await page.setViewportSize({width, height: 800});
  await page.clock.setFixedTime(new Date(TODAY + 'T18:00:00Z'));
  // Monday, Wednesday and Friday every week up to yesterday; the week of Nov 2 was missed: a 4-week streak.
  const logs: Logs = {w: weekly('2026-08-24', '2026-12-08', [0, 2, 4], 1, ['2026-11-02']), p: weekly('2026-08-24', '2026-12-08', [1, 3], 45), r: {}};
  const weekOf = (id: string) => Object.entries(logs[id] ?? {}).filter(([day]) => day >= '2026-12-07').reduce((sum, [, n]) => sum + n, 0);
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}, onWrite: (path, body) => {
    const logged = path.match(/^\/api\/group\/goals\/(\w+)\/log$/);
    if (logged) {
      const amount = (body as {amount: number}).amount;
      logs[logged[1]] = {...logs[logged[1]], [TODAY]: (logs[logged[1]]?.[TODAY] ?? 0) + amount};
      return {progress: amount, completed: false};
    }
    return {status: 'SAVED', id: 'new'};
  }});
  await page.route('**/api/group/s', (route) => route.fulfill({json: {assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members: [], feed: [],
    goals: GOALS.map((g) => ({...g, week_progress: weekOf(g.id)}))}}));
  await page.route('**/api/group/s/tracker*', (route) => route.fulfill({json: trackerFor(GOALS, {today: TODAY, logs})}));
  await page.goto(path);
  await expect(page.getByRole('heading', {name: 'My goals'})).toBeVisible();
}

const card = (page: Page, title: string) => page.getByRole('region', {name: 'My goals'}).getByRole('article', {name: title});
const logRequest = (page: Page, id: string) => page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith(`/api/group/goals/${id}/log`));

test('checking in fills today\'s dot, and a second check-in shows the count', async ({page}) => {
  await open(page);
  const workout = card(page, 'Work out');
  const today = workout.locator('.dot.today');
  await expect(today).not.toHaveClass(/full/);
  const checkIn = workout.getByRole('button', {name: /^Check in on Work out, \+1 time/});
  await expect(checkIn).not.toHaveClass(/checked/);

  const first = logRequest(page, 'w');
  await checkIn.click();
  expect((await first).postDataJSON()).toEqual({amount: 1, note: null});
  await expect(today).toHaveClass(/full/);
  await expect(checkIn).toHaveClass(/checked/);
  await expect(checkIn).toHaveAccessibleName('Check in on Work out, +1 time, logged today');

  const second = logRequest(page, 'w');
  await checkIn.click();
  await second;
  await expect(checkIn).toHaveText('2');
  await expect(checkIn).toHaveAccessibleName('Check in on Work out, +1 time, 2 today');
  await expect(workout).toContainText('3 of 3 this week');
});

test('a long press on Check-in opens Log more instead of logging', async ({page}) => {
  await open(page);
  let logged = false;
  page.on('request', (r) => { if (r.url().endsWith('/log')) logged = true; });
  await card(page, 'Pray').getByRole('button', {name: /^Check in on Pray/}).hover();
  await page.mouse.down();
  await expect(page.getByRole('dialog', {name: 'Log progress'})).toBeVisible();
  await page.mouse.up();
  await expect(page.getByRole('dialog', {name: 'Log progress'}).getByLabel('How many minutes?')).toHaveValue('15');
  expect(logged).toBe(false);
});

test('the Day | Month | Semester switch changes every card, fits 320 px and is remembered', async ({page}) => {
  await open(page, {width: 320});
  const views = page.getByRole('radiogroup', {name: 'Show goals by'});
  await expect(views.getByRole('radio', {name: 'Semester'})).toHaveAttribute('aria-checked', 'true'); // the default
  // Semester: weeks as columns, 7 days as rows, every grid labelled in words.
  await expect(page.locator('.semester-grid')).toHaveCount(3);
  await expect(page.getByRole('img', {name: 'Work out: 14 of 15 weeks on target, logged on 43 days'})).toBeVisible();
  await expect(card(page, 'Work out').locator('.semester-week')).toHaveCount(16);
  await expect(card(page, 'Work out').locator('.semester-week').first().locator('.dot')).toHaveCount(7);
  await expectNoSidewaysScroll(page, 'semester');

  await views.getByRole('radio', {name: 'Day'}).click();
  await expect(page.locator('.semester-grid, .month-grid')).toHaveCount(0);
  await expect(card(page, 'Work out')).toContainText('1 of 3 this week');
  await expect(card(page, 'Work out').locator('.goal-boxes li')).toHaveCount(3);
  await expect(card(page, 'Read')).toContainText('Due Thu');
  await expectNoSidewaysScroll(page, 'day');

  await views.getByRole('radio', {name: 'Month'}).click();
  await expect(page.getByRole('heading', {name: 'December 2026'})).toBeVisible();
  await expect(page.getByRole('img', {name: /^Work out in December: logged on 3 days; by week 3 of 3, 1 of 3$/})).toBeVisible();
  await expectNoSidewaysScroll(page, 'month');

  await page.reload();
  await expect(page.getByRole('radiogroup', {name: 'Show goals by'}).getByRole('radio', {name: 'Month'})).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.month-grid')).toHaveCount(3);
});

test('the Month view steps back through the semester, with each week\'s result at the row\'s end', async ({page}) => {
  await open(page);
  await page.getByRole('radio', {name: 'Month'}).click();
  await expect(page.getByRole('button', {name: 'Next month'})).toBeDisabled(); // December is the semester's last
  await page.getByRole('button', {name: 'Previous month'}).click();
  await expect(page.getByRole('heading', {name: 'November 2026'})).toBeVisible();
  const workout = card(page, 'Work out');
  // The week of Nov 2 had nothing logged: an empty week, never "failed".
  await expect(workout.locator('.week-result')).toHaveText(['3 of 3', '0 of 3', '3 of 3', '3 of 3', '3 of 3', '3 of 3']);
  await expect(workout.locator('.dot.full')).toHaveCount(10); // Mondays, Wednesdays and Fridays but the week of Nov 2
  await expect(page.getByText(/failed|missed/i)).toHaveCount(0);
  for (let i = 0; i < 3; i++) await page.getByRole('button', {name: 'Previous month'}).click();
  await expect(page.getByRole('heading', {name: 'August 2026'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Previous month'})).toBeDisabled();
  await expect(workout.locator('.dot:not(.blank)')).toHaveCount(8); // Aug 24 to 31: the rest is before the semester
});

test('streaks count weeks, and tapping a card opens its weeks and actions', async ({page}) => {
  await open(page);
  const workout = card(page, 'Work out');
  await expect(workout.locator('.streak-chip')).toContainText('🔥 4 wk');
  await expect(workout.locator('.streak-chip .sr-only')).toHaveText('4 weeks in a row');
  await expect(card(page, 'Read').locator('.streak-chip')).toHaveCount(0); // nothing logged yet

  await workout.getByRole('button', {name: 'Work out', exact: true}).click();
  const sheet = page.getByRole('dialog', {name: '💪 Work out'});
  await expect(sheet).toContainText('1 of 3 this week');
  const weeks = sheet.getByRole('region', {name: 'Week by week'}).getByRole('listitem');
  await expect(weeks.first()).toContainText('1 of 3');
  await expect(weeks.first()).toContainText('this week');
  await expect(weeks.nth(1)).toContainText('3 of 3');
  await expect(weeks.nth(1)).toContainText('Week of Nov 30 · on target');
  await expect(sheet.getByRole('button', {name: 'Edit'})).toBeVisible();
  await sheet.getByRole('button', {name: 'Log more'}).click();
  await expect(page.getByRole('dialog', {name: 'Log progress'})).toBeVisible();
});

test('a new dot pops in, and just appears with reduced motion', async ({page}) => {
  await open(page);
  const dot = card(page, 'Work out').locator('.dot.today');
  await card(page, 'Work out').getByRole('button', {name: /^Check in on Work out/}).click();
  await expect(dot).toHaveClass(/pop/);
  expect(await dot.evaluate((el) => getComputedStyle(el).animationName)).toBe('dot-pop');
  // Dots already filled when the card first showed don't pop.
  await expect(card(page, 'Work out').locator('.dot.pop')).toHaveCount(1);

  await page.emulateMedia({reducedMotion: 'reduce'});
  expect(await dot.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});

for (const theme of ['light', 'dark'] as const) {
  test(`the tracker passes WCAG 2.1 AA in every view (${theme})`, async ({page}) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    await open(page);
    const scan = async (where: string) => {
      const {violations} = await new AxeBuilder({page}).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    };
    for (const view of ['Semester', 'Month', 'Day']) {
      await page.getByRole('radio', {name: view}).click();
      // Let the switch's color change finish before measuring contrast.
      await page.locator('.tracker-switch').evaluate((el) => Promise.all(el.getAnimations({subtree: true}).map((a) => a.finished)));
      await scan(view);
    }
    // Every grid has words for screen readers.
    await page.getByRole('radio', {name: 'Semester'}).click();
    await expect(page.getByRole('img', {name: /^Pray: \d+ of \d+ weeks on target/})).toBeVisible();
    await expect(page.getByRole('img', {name: /^Read: 0 pages logged on 0 days$/})).toBeVisible();
    await card(page, 'Pray').getByRole('button', {name: 'Pray', exact: true}).click();
    await page.getByRole('dialog').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await scan('detail sheet');
  });
}
