import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T29: goals in times, minutes, miles or pages, the week's boxes, deadlines, looks and "Only me".

type Write = {path: string; body: unknown};

const goal = (id: string, fields: Record<string, unknown>) => ({
  id, member_id: 'm', display_name: 'Alex Member', kind: 'HABIT', unit: 'TIMES', visibility: 'GROUP', color: null, emoji: null,
  target: 3, progress: 0, week_progress: 0, has_logs: true, due_on: null, completed_at: null, mine: true, photo_count: 0, ...fields,
});

const HOME = {
  assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members: [], feed: [],
  goals: [
    goal('w', {title: 'Work out', emoji: '💪', color: 'green', target: 3, week_progress: 1}),
    goal('p', {title: 'Pray', unit: 'MINUTES', visibility: 'ONLY_ME', emoji: '🙏', color: 'royal', target: 150, week_progress: 90}),
    goal('r', {title: 'Marathon training', kind: 'COUNT', unit: 'MILES', target: 262, progress: 31, due_on: '2026-12-10'}),
    goal('b', {title: 'Read a book', kind: 'COUNT', unit: 'PAGES', target: 300, progress: 40, has_logs: false, due_on: '2026-12-08'}),
    goal('s', {title: 'Study', kind: 'DONE', target: 1, due_on: '2026-12-09'}),
    goal('t', {title: 'Lift with Ben', member_id: 'x0', display_name: 'Ben Hardy', mine: false, target: 4, week_progress: 2, due_on: '2026-12-21'}),
  ],
};

async function open(page: Page) {
  const writes: Write[] = [];
  // A Wednesday in Central Time, so the deadline chips are known.
  await page.clock.setFixedTime(new Date('2026-12-09T18:00:00Z'));
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s': HOME}, onWrite: (path, body) => {
    writes.push({path, body});
    return path.endsWith('/log') ? {progress: 2, completed: false} : {status: 'SAVED', id: 'new'};
  }});
  await page.goto('/group');
  return writes;
}

/** Your goal's card opens its sheet (T32), which holds Log more, Edit and the rest. */
async function openGoal(page: Page, title: string) {
  await page.getByRole('region', {name: 'My goals'}).getByRole('article', {name: title}).getByRole('button', {name: title, exact: true}).click();
}

async function logMore(page: Page, title: string) {
  await openGoal(page, title);
  await page.getByRole('dialog').getByRole('button', {name: 'Log more'}).click();
}

const created = (writes: Write[], n: number) => writes.filter((w) => w.path === '/api/group/s/goals')[n]?.body;

test('a goal counts times, minutes, miles or pages, with its own emoji, color and audience', async ({page}) => {
  const writes = await open(page);
  await page.getByRole('button', {name: 'Add a goal'}).click();
  const sheet = page.getByRole('dialog', {name: 'Add a goal'});
  await sheet.getByLabel("What's the goal?").fill('Pray');
  await sheet.getByRole('radio', {name: /Weekly habit/}).check();
  await expect(sheet.getByRole('radio', {name: 'Times'})).toHaveAttribute('aria-checked', 'true'); // Times by default
  await sheet.getByRole('radio', {name: 'Minutes', exact: true}).click();
  await sheet.getByLabel('Minutes a week', {exact: true}).fill('150');
  await sheet.getByLabel('Emoji (optional)').fill('🙏');
  await sheet.getByRole('radio', {name: 'Royal'}).check();
  const share = sheet.getByRole('switch', {name: 'Show to my group'});
  await expect(share).toBeChecked(); // shown to the group by default, as before
  await share.uncheck();
  await expect(sheet.getByText('Only you see this goal, its progress and photos.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect.poll(() => created(writes, 0)).toEqual({title: 'Pray', kind: 'HABIT', target: 150, dueOn: null, unit: 'MINUTES', visibility: 'ONLY_ME', color: 'royal', emoji: '🙏'});

  // Miles take tenths: 26.2 is sent as 262.
  await page.getByRole('button', {name: 'Add a goal'}).click();
  await sheet.getByLabel("What's the goal?").fill('Marathon training');
  await sheet.getByRole('radio', {name: /Reach a number/}).check();
  await sheet.getByRole('radio', {name: 'Miles', exact: true}).click();
  await sheet.getByLabel('How many miles? (optional)').fill('26.2');
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect.poll(() => created(writes, 1)).toMatchObject({kind: 'COUNT', unit: 'MILES', target: 262, visibility: 'GROUP', color: null, emoji: null});

  // The icon is an emoji or nothing.
  await page.getByRole('button', {name: 'Add a goal'}).click();
  await sheet.getByLabel("What's the goal?").fill('Read');
  await sheet.getByLabel('Emoji (optional)').fill('ab');
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect(sheet.getByText('Use an emoji, or leave this empty.')).toBeVisible();
  expect(created(writes, 2)).toBeUndefined();
});

test("Check-in logs the unit's amount, and Log more steps by the unit", async ({page}) => {
  const writes = await open(page);
  const logs = (id: string) => writes.filter((w) => w.path === `/api/group/goals/${id}/log`).map((w) => w.body);
  const pray = page.getByRole('article', {name: 'Pray'});
  await expect(pray).toContainText('90 of 150 min this week');
  await pray.getByRole('button', {name: /^Check in on Pray, \+15 min/}).click();
  await expect.poll(() => logs('p')).toEqual([{amount: 15, note: null}]);
  await expect(page.getByText('Logged +15 min')).toBeVisible();

  const miles = page.getByRole('article', {name: 'Marathon training'});
  await expect(miles).toContainText('3.1 of 26.2 mi');
  await expect(miles.getByRole('button', {name: /^Check in on Marathon training, \+1 mi/})).toBeVisible();
  await expect(page.getByRole('article', {name: 'Read a book'}).getByRole('button', {name: /^Check in on Read a book, \+10 pages/})).toBeVisible();

  await logMore(page, 'Marathon training');
  const sheet = page.getByRole('dialog', {name: 'Log progress'});
  const amount = sheet.getByLabel('How many miles?');
  await expect(amount).toHaveValue('1');
  await sheet.getByRole('button', {name: '0.5 more'}).click();
  await sheet.getByRole('button', {name: '0.5 more'}).click();
  await expect(amount).toHaveValue('2');
  await sheet.getByRole('button', {name: '0.5 less'}).click();
  await sheet.getByLabel('Note (optional)').fill('Easy run');
  await expectNoSidewaysScroll(page);
  await sheet.getByRole('button', {name: 'Log progress'}).click();
  await expect.poll(() => logs('r')).toEqual([{amount: 15, note: 'Easy run'}]);
  await expect(page.getByText('Logged +1.5 mi')).toBeVisible();

  // A negative amount still fixes a mistake.
  await logMore(page, 'Marathon training');
  await amount.fill('-0.5');
  await sheet.getByRole('button', {name: 'Log progress'}).click();
  await expect.poll(() => logs('r')[1]).toEqual({amount: -5, note: null});
});

test('a small Times habit is one box per time, and a check-in fills the next one at once', async ({page}) => {
  await open(page);
  const workout = page.getByRole('article', {name: 'Work out'});
  const boxes = workout.locator('.goal-boxes li');
  await expect(boxes).toHaveCount(3);
  await expect(workout.locator('.goal-boxes li.filled')).toHaveCount(1);
  await expect(workout).toContainText('1 of 3 this week');
  // Other units and bigger targets get a bar instead.
  await expect(page.getByRole('article', {name: 'Pray'}).locator('.goal-boxes')).toHaveCount(0);
  await expect(page.getByRole('progressbar', {name: 'This week on Pray'})).toBeVisible();

  // Hold the server's answer: the box is already ticked.
  let answer!: () => void;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/api/group/goals/w/log', async (route) => {
    await held;
    await route.fulfill({json: {progress: 2, completed: false}});
  });
  await workout.getByRole('button', {name: /^Check in on Work out/}).click();
  await expect(workout.locator('.goal-boxes li.filled')).toHaveCount(2);
  await expect(workout).toContainText('2 of 3 this week');
  answer();
  await expect(page.getByText('Logged +1 time')).toBeVisible();
});

test('a failed one-tap log puts the box back and says why', async ({page}) => {
  await open(page);
  await page.route('**/api/group/goals/w/log', (route) => route.fulfill({status: 422, json: {message: 'This goal is archived.'}}));
  const workout = page.getByRole('article', {name: 'Work out'});
  await workout.getByRole('button', {name: /^Check in on Work out/}).click();
  await expect(page.getByText('This goal is archived.')).toBeVisible();
  await expect(workout.locator('.goal-boxes li.filled')).toHaveCount(1);
});

test('deadlines show as a chip: the day, the date, amber on the day, and past due', async ({page}) => {
  await open(page);
  await expect(page.getByRole('article', {name: 'Marathon training'})).toContainText('Due Thu');
  await expect(page.getByRole('article', {name: 'Lift with Ben'})).toContainText('Due Dec 21');
  await expect(page.getByRole('article', {name: 'Study'}).locator('.badge-warning')).toHaveText('Due today');
  await expect(page.getByRole('article', {name: 'Read a book'})).toContainText('Past due');
});

test('"Only me" is marked on your card, switched in the goal sheet, and the unit stays once logged', async ({page}) => {
  const writes = await open(page);
  const pray = page.getByRole('article', {name: 'Pray'});
  await expect(pray.getByText('Only me')).toBeVisible();
  await expect(page.getByRole('article', {name: 'Work out'}).getByText('Only me')).toHaveCount(0);
  // A teammate's goals come from the server without anyone's Only me goals; theirs never show the switch.
  await expect(page.getByRole('region', {name: 'Group goals'}).getByRole('article')).toHaveCount(1);

  await logMore(page, 'Pray');
  await expect(page.getByRole('dialog', {name: 'Log progress'}).getByText('Only you see it.')).toBeVisible();
  await page.keyboard.press('Escape');

  await openGoal(page, 'Work out');
  await page.getByRole('dialog').getByRole('button', {name: 'Edit'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit goal'});
  await expect(sheet.getByText('Counts times. The unit stays once progress is logged')).toBeVisible();
  await expect(sheet.getByRole('radiogroup', {name: 'Count in'})).toHaveCount(0);
  await expect(sheet.getByLabel('Emoji (optional)')).toHaveValue('💪');
  await expect(sheet.getByRole('radio', {name: 'Green'})).toBeChecked();
  await sheet.getByRole('switch', {name: 'Show to my group'}).uncheck();
  await sheet.getByRole('button', {name: 'Save goal'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/group/goals/w')?.body)
    .toEqual({title: 'Work out', target: 3, dueOn: null, unit: 'TIMES', visibility: 'ONLY_ME', color: 'green', emoji: '💪'});

  // Before the first log, the unit can still change.
  await openGoal(page, 'Read a book');
  await page.getByRole('dialog').getByRole('button', {name: 'Edit'}).click();
  await expect(sheet.getByRole('radio', {name: 'Pages'})).toHaveAttribute('aria-checked', 'true');
  await expect(sheet.getByLabel('How many pages? (optional)')).toHaveValue('300');
});

for (const theme of ['light', 'dark'] as const) {
  test(`goals, their sheets and the stepper pass WCAG 2.1 AA (${theme})`, async ({page}) => {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    await open(page);
    const scan = async (where: string) => {
      const {violations} = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    };
    await expect(page.getByRole('article', {name: 'Work out'})).toBeVisible();
    await scan('goals');
    const settle = () => page.getByRole('dialog').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await page.getByRole('button', {name: 'Add a goal'}).click();
    await page.getByRole('dialog').getByRole('radio', {name: /Weekly habit/}).check();
    await settle();
    await scan('add a goal');
    await page.keyboard.press('Escape');
    await logMore(page, 'Marathon training');
    await settle();
    await scan('log more');
  });
}

test('Activity writes logged amounts in the goal\'s unit', async ({page}) => {
  const item = {id: 'f9', kind: 'PROGRESS', body: null, delta: 25, created_at: new Date().toISOString(), member_id: 'x0', display_name: 'Ben Hardy',
    has_photo: false, goal_id: 'r', goal_title: 'Marathon training', goal_kind: 'COUNT', goal_unit: 'MILES', goal_target: 262, goal_progress: 56,
    cheers: 0, cheered: false, comments: []};
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s/posts': [], '/api/group/s': {...HOME, feed: [item]}}});
  await page.goto('/group/activity');
  await expect(page.getByRole('region', {name: 'Group activity'})).toContainText('Ben Hardy logged 2.5 mi on Marathon training');
  await expect(page.getByRole('region', {name: 'Group activity'})).toContainText('now 5.6 of 26.2 mi');
});
