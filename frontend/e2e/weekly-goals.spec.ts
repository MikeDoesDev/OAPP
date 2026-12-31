import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi, weeklyGoal} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T42: this week's goals as cards with boxes, the week's progress on top, copy last week, and past weeks.
// The clock is pinned to Wednesday 9 December 2026, noon in Central Time.
const NOW = new Date('2026-12-09T18:00:00Z');
const WEEK = '2026-12-07';

type Goal = ReturnType<typeof weeklyGoal>;
type Write = {path: string; body: unknown};

const GOALS = () => [
  weeklyGoal('work', 'Work out', {emoji: '💪', color: 'green', target: 4, boxes: [1, 2]}),
  weeklyGoal('pray', 'Pray', {target: 5, boxes: [1, 2, 3], visibility: 'ONLY_ME'}),
  weeklyGoal('study', 'Finish studying', {kind: 'DONE', target: 1, due_on: '2026-12-10'}),
];
const HISTORY = {
  weeks: [{week_of: '2026-11-30', done: 8, total: 10}, {week_of: '2026-11-23', done: 6, total: 9}],
  earlier: [
    {id: 'old1', title: 'Read 3 books', kind: 'COUNT', unit: 'TIMES', visibility: 'GROUP', emoji: null, target: 3, progress: 1, completed_at: null, archived: false, photo_count: 0},
    {id: 'old2', title: 'Journal', kind: 'HABIT', unit: 'MINUTES', visibility: 'ONLY_ME', emoji: null, target: 60, progress: 340, completed_at: null, archived: false, photo_count: 0}],
};

/** A server that remembers ticks, copies and hides, like the real one. */
async function open(page: Page, {goals = GOALS(), copyable = 0, history = structuredClone(HISTORY)}: {goals?: Goal[]; copyable?: number; history?: typeof HISTORY} = {}) {
  const writes: Write[] = [];
  const home = {assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members: [], feed: [], weekOf: WEEK, today: '2026-12-09', copyable, goals};
  await mockApi(page, {role: 'member', now: NOW, overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s': home, '/api/group/s/weeks': history},
    onWrite: (path, body) => {
      writes.push({path, body});
      const tick = path.match(/^\/api\/group\/goals\/(\w+)\/boxes\/(\d+)$/);
      if (tick) {
        const goal = home.goals.find((g) => g.id === tick[1])!;
        const others = goal.boxes.filter((b) => b !== Number(tick[2]));
        goal.boxes = (body as {on: boolean}).on ? [...others, Number(tick[2])].sort() : others;
        return {done: goal.boxes.length, completed: goal.boxes.length === goal.target};
      }
      if (path === '/api/group/s/goals/copy') {
        home.goals.push(weeklyGoal('c1', 'Call home', {target: 2}), weeklyGoal('c2', 'Clean my room', {kind: 'DONE', target: 1, due_on: '2026-12-12'}));
        const copied = home.copyable;
        home.copyable = 0;
        return {copied};
      }
      const hide = path.match(/^\/api\/group\/goals\/(\w+)\/hide$/);
      if (hide) history.earlier.find((g) => g.id === hide[1])!.visibility = 'ONLY_ME';
      const remove = path.match(/^\/api\/group\/goals\/(\w+)\/remove$/);
      if (remove) home.goals = home.goals.filter((g) => g.id !== remove[1]);
      return {status: 'SAVED', id: 'new'};
    }});
  await page.goto('/group');
  const mine = page.getByRole('region', {name: 'My goals this week'});
  await expect(mine).toBeVisible();
  return {writes, mine};
}

test('the week on one screen: progress on top, and a card with boxes for each goal', async ({page}) => {
  const {mine} = await open(page);
  await expect(mine).toContainText('Dec 7 – Dec 13');
  await expect(mine.locator('.week-progress')).toContainText('5 of 10 done');
  await expect(mine.getByRole('progressbar', {name: 'My week'})).toHaveJSProperty('value', 5);
  await expect(mine.getByRole('article', {name: 'Work out'})).toContainText('2 of 4 done');
  await expect(mine.getByRole('article', {name: 'Work out'}).getByRole('checkbox')).toHaveCount(4);
  await expect(mine.getByRole('article', {name: 'Pray'})).toContainText('Only me');
  await expect(mine.getByRole('article', {name: 'Finish studying'})).toContainText('Due Thu');
  // The old views are gone.
  await expect(page.getByRole('radio', {name: /Day|Month|Semester/})).toHaveCount(0);
  await expect(page.getByRole('button', {name: /Check in/})).toHaveCount(0);
});

test('a tap ticks a box, another unticks it, and the week follows at once', async ({page}) => {
  const {writes, mine} = await open(page);
  const third = mine.getByRole('checkbox', {name: 'Work out: 3 of 4'});
  await third.click();
  await expect(third).toBeChecked();
  await expect(mine.locator('.week-progress')).toContainText('6 of 10 done');
  await expect.poll(() => writes[0]).toEqual({path: '/api/group/goals/work/boxes/3', body: {on: true}});
  await third.click();
  await expect(third).not.toBeChecked();
  await expect(mine.locator('.week-progress')).toContainText('5 of 10 done');
  await expect.poll(() => writes[1]).toEqual({path: '/api/group/goals/work/boxes/3', body: {on: false}});

  await mine.getByRole('checkbox', {name: 'Finish studying: done'}).click();
  await expect(mine.getByRole('article', {name: 'Finish studying'})).toContainText('Done');
  await expect(mine.getByRole('article', {name: 'Finish studying'})).not.toContainText('Due Thu');
});

test('the keyboard ticks too', async ({page}) => {
  const {mine} = await open(page);
  const fourth = mine.getByRole('checkbox', {name: 'Work out: 4 of 4'});
  await fourth.focus();
  await page.keyboard.press('Space');
  await expect(fourth).toBeChecked();
});

test('quick taps are all kept, in order', async ({page}) => {
  const {writes, mine} = await open(page, {goals: [weeklyGoal('w', 'Drink water', {target: 7})]});
  for (let i = 1; i <= 7; i++) await mine.getByRole('checkbox', {name: `Drink water: ${i} of 7`}).click();
  await expect(mine.locator('.week-progress')).toContainText('7 of 7 done');
  await expect.poll(() => writes.map((w) => w.path.split('/').pop())).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  await expect(mine.getByRole('checkbox', {checked: true})).toHaveCount(7);
});

test("a tick that can't be saved goes back and says why", async ({page}) => {
  const {mine} = await open(page);
  await page.route('**/api/group/goals/work/boxes/3', (r) => r.fulfill({status: 422, json: {message: 'That week is over.'}}));
  const third = mine.getByRole('checkbox', {name: 'Work out: 3 of 4'});
  await third.click();
  await expect(page.getByText('That week is over.')).toBeVisible();
  await expect(third).not.toBeChecked();
  await expect(mine.locator('.week-progress')).toContainText('5 of 10 done');
});

test('a saved tick stays when loading the week again fails', async ({page}) => {
  const {writes, mine} = await open(page);
  await page.route('**/api/group/s', (r) => r.fulfill({status: 503, json: {message: 'Try again soon.'}}));
  const failed = page.waitForResponse((r) => r.url().endsWith('/api/group/s') && r.status() === 503);
  const third = mine.getByRole('checkbox', {name: 'Work out: 3 of 4'});
  await third.click();
  await failed;
  expect(writes).toHaveLength(1);
  await expect(third).toBeChecked();
});

test('adding both kinds of goal', async ({page}) => {
  const {writes} = await open(page, {goals: []});
  await expect(page.getByText('Set your goals for the week')).toBeVisible();
  const sheet = page.getByRole('dialog', {name: 'Add a goal'});
  const added = () => writes.filter((w) => w.path === '/api/group/s/goals').map((w) => w.body);

  // An idea fills in the title and the number.
  await page.getByRole('button', {name: 'Work out 4 times'}).click();
  await expect(sheet.getByLabel('Times this week')).toHaveValue('4');
  await sheet.getByRole('button', {name: 'One more'}).click();
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect(sheet).toHaveCount(0);
  expect(added()[0]).toEqual({title: 'Work out', kind: 'HABIT', target: 5, dueDay: null, visibility: 'GROUP', color: null, emoji: null});

  // Done by a day: days already past can't be picked; Sunday unless changed. Only me, with an emoji and a color.
  await page.getByRole('button', {name: 'Add a goal'}).click();
  await sheet.getByLabel("What's the goal?").fill('Finish studying');
  await sheet.getByText('Done by a day').click();
  const day = sheet.getByLabel('Done by', {exact: true});
  await expect(day).toHaveValue('7');
  await expect(day.locator('option[disabled]')).toHaveText(['Monday', 'Tuesday']);
  await day.selectOption('Thursday');
  await sheet.getByRole('switch', {name: 'Show to my group'}).uncheck();
  await sheet.getByText('Emoji and color').click();
  await sheet.getByLabel(/^Emoji/).fill('📚');
  await sheet.getByRole('radio', {name: 'Green'}).check({force: true});
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect(sheet).toHaveCount(0);
  expect(added()[1]).toEqual({title: 'Finish studying', kind: 'DONE', target: null, dueDay: 4, visibility: 'ONLY_ME', color: 'green', emoji: '📚'});
});

test('times stop at 1 and 14, and words are not an emoji', async ({page}) => {
  const {writes} = await open(page);
  await page.getByRole('button', {name: 'Add a goal'}).click();
  const sheet = page.getByRole('dialog', {name: 'Add a goal'});
  await sheet.getByLabel("What's the goal?").fill('Drink water');
  const times = sheet.getByLabel('Times this week');
  await times.fill('14');
  await expect(sheet.getByRole('button', {name: 'One more'})).toBeDisabled();
  await times.fill('1');
  await expect(sheet.getByRole('button', {name: 'One less'})).toBeDisabled();
  await times.fill('15');
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect(sheet).toBeVisible();
  await times.fill('3');
  await sheet.getByText('Emoji and color').click();
  await sheet.getByLabel(/^Emoji/).fill('water');
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect(sheet.getByText('Use an emoji, or leave this empty.')).toBeVisible();
  expect(writes).toEqual([]);
});

test('the pencil edits a goal, and it can be removed from the week', async ({page}) => {
  const {writes, mine} = await open(page);
  await mine.getByRole('button', {name: 'Edit Work out'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit goal'});
  await expect(sheet.getByRole('radio', {name: /Done by a day/})).toHaveCount(0); // its kind stays
  await sheet.getByRole('button', {name: 'One less'}).click();
  await sheet.getByRole('button', {name: 'Save goal'}).click();
  await expect(sheet).toHaveCount(0);
  expect(writes[0]).toEqual({path: '/api/group/goals/work', body: {title: 'Work out', target: 3, dueDay: null, visibility: 'GROUP', color: 'green', emoji: '💪'}});

  await mine.getByRole('button', {name: 'Edit Finish studying'}).click();
  await expect(sheet.getByLabel('Done by', {exact: true})).toHaveValue('4');
  await sheet.getByRole('button', {name: 'Remove from this week'}).click();
  await page.getByRole('dialog', {name: 'Remove this goal?'}).getByRole('button', {name: 'Remove goal'}).click();
  await expect(mine.getByRole('article', {name: 'Finish studying'})).toHaveCount(0);
  await expect(mine.getByRole('article')).toHaveCount(2);
});

test("copy last week's goals fills an empty Monday in one tap, then the button goes", async ({page}) => {
  const {writes, mine} = await open(page, {goals: [], copyable: 2});
  const copy = page.getByRole('button', {name: "Copy last week's goals"});
  await copy.click();
  await expect(page.getByText('2 goals copied')).toBeVisible();
  await expect(mine.getByRole('article')).toHaveCount(2);
  await expect(mine.locator('.week-progress')).toContainText('0 of 3 done');
  await expect(copy).toHaveCount(0);
  expect(writes.map((w) => w.path)).toEqual(['/api/group/s/goals/copy']);
});

test('past weeks are a plain list, and earlier goals can still be hidden from the group', async ({page}) => {
  const {writes} = await open(page);
  await page.locator('.past-weeks summary').click();
  await expect(page.getByRole('list', {name: 'Past weeks'}).getByRole('listitem')).toHaveText(['Week of Nov 30: 8 of 10 done', 'Week of Nov 23: 6 of 9 done']);
  const earlier = page.getByRole('list', {name: 'Earlier goals'});
  await expect(earlier).toContainText('1 of 3');
  await expect(earlier).toContainText('340 min logged, 60 min a week');
  await earlier.getByRole('button', {name: 'Hide from group: Read 3 books'}).click();
  await expect(earlier.getByRole('button', {name: /^Hide/})).toHaveCount(0);
  expect(writes[0].path).toBe('/api/group/goals/old1/hide');
});

test('someone new has no past weeks to show', async ({page}) => {
  await open(page, {goals: [], history: {weeks: [], earlier: []}});
  await expect(page.getByText('Set your goals for the week')).toBeVisible();
  await expect(page.locator('.past-weeks summary')).toHaveCount(0);
});

test('profiles have no semester of goals any more', async ({page}) => {
  await open(page);
  await page.goto('/members/x0');
  await expect(page.getByRole('heading', {name: 'Ben Hardy', level: 2})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Semester'})).toHaveCount(0);
});

test('fourteen boxes fit a 320 px phone, each at least 44 px', async ({page}) => {
  await page.setViewportSize({width: 320, height: 640});
  const {mine} = await open(page, {goals: [weeklyGoal('w', 'Drink a full bottle of water before class', {emoji: '💧', target: 14, boxes: [1, 2]}), ...GOALS()]});
  await expectNoSidewaysScroll(page, ' with 14 boxes');
  const boxes = await mine.getByRole('checkbox').evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).map((r) => Math.min(r.width, r.height)));
  expect(boxes).toHaveLength(24);
  expect(Math.min(...boxes)).toBeGreaterThanOrEqual(44);
  await mine.getByRole('button', {name: /^Edit Drink/}).click();
  await expect(page.getByRole('dialog', {name: 'Edit goal'})).toBeVisible();
  await expectNoSidewaysScroll(page, ' with the sheet open');
});

test('the week, the sheet and past weeks pass an accessibility scan in light and dark', async ({page}) => {
  test.setTimeout(90_000);
  const scan = async (where: string) => {
    // The phone's top bar fades while the page is scrolled: back to the top, and let it finish.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('html')).not.toHaveAttribute('data-topbar', 'faded');
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    const {violations} = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0].target}`)).toEqual([]);
  };
  for (const theme of ['light', 'dark'] as const) {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    const {mine} = await open(page, {goals: [...GOALS(), weeklyGoal('d', 'Call home', {target: 2, boxes: [1, 2], completed_at: '2026-12-08T18:00:00Z'})], copyable: 1});
    await page.locator('.past-weeks summary').click();
    await scan(`${theme} week`);
    await page.screenshot({path: `test-results/weekly-goals-${theme}-${test.info().project.name}.png`, fullPage: true});
    await mine.getByRole('button', {name: 'Edit Work out'}).click();
    const sheet = page.getByRole('dialog', {name: 'Edit goal'});
    await sheet.getByText('Emoji and color').click();
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await scan(`${theme} sheet`);
    await page.screenshot({path: `test-results/weekly-goals-sheet-${theme}-${test.info().project.name}.png`});
    await page.keyboard.press('Escape');
  }
});
