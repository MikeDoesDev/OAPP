import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T43: the weekly challenge in two kinds. The clock is pinned to Wednesday 13 January 2027, noon in Central Time.
const NOW = new Date('2027-01-13T18:00:00Z');
type Write = {path: string; body: unknown};
type Row = Record<string, unknown>;

const challenge = (id: string, extra: Row = {}): Row => ({
  id, title: 'Murph', instructions: 'Run a mile, 100 pull-ups, 200 push-ups, 300 squats, run a mile.', format: 'completion', unit: 'completion', target: 1,
  starts_on: '2027-01-12', ends_on: '2027-01-18', scoring: 'CAPPED_AVERAGE', status: 'active', participating: true, my_progress: 0, ...extra,
});
const miles = (extra: Row = {}) => challenge('t', {title: 'Miles run', instructions: 'Log every run.', format: 'count', unit: 'miles', target: null, scoring: 'TOTAL', ...extra});

/** A server that remembers your mark and your amounts, like the real one. Your group is Alpha, 2 of 5 done without you. */
async function open(page: Page, challenges: Row[], {now = NOW, path = '/group/challenges', refuse = '', delay = 0, manager = false} = {}) {
  const writes: Write[] = [];
  let done = challenges.some((c) => c.my_progress === 1);
  let logged = 0;
  await mockApi(page, {role: 'member', now, overrides: {'/api/leadership/s/access': {manager}, '/api/leadership/s/challenges': challenges}, onWrite: (p, body) => {
    writes.push({path: p, body});
    return undefined;
  }});
  await page.route('**/api/leadership/challenges/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p.endsWith('/done') || (p.endsWith('/logs') && route.request().method() === 'POST')) {
      const body = route.request().postDataJSON();
      writes.push({path: p, body});
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (refuse) return route.fulfill({status: 409, json: {code: 'CHALLENGE', message: refuse}});
      if (p.endsWith('/done')) done = body.on; else logged += Number(body.amount);
      return route.fulfill({json: {id: 'new', done}});
    }
    if (p.endsWith('/t/standings')) {
      return route.fulfill({json: [
        {name: 'Bravo', participants: 3, completed: 0, score: 0, total: 9.5, per_member: 3.17, mine: false, you: null},
        {name: 'Alpha', participants: 5, completed: 0, score: 0, total: 8 + logged, per_member: (8 + logged) / 5, mine: true, you: logged},
      ]});
    }
    if (p.endsWith('/standings')) {
      const mine = 2 + Number(done);
      return route.fulfill({json: [
        {name: 'Bravo', participants: 5, completed: 3, score: 60, mine: false, you: null},
        {name: 'Charlie', participants: 5, completed: 3, score: 60, mine: false, you: null},
        {name: 'Alpha', participants: 5, completed: mine, score: mine * 20, mine: true, you: Number(done)},
        {name: 'Delta', participants: 4, completed: 0, score: 0, mine: false, you: null},
      ]});
    }
    if (p.endsWith('/logs')) {
      const names = p.includes('/t/') ? [] : ['Carlos Reyes', 'Ben Hardy', ...(done ? ['Alex Member'] : [])];
      return route.fulfill({json: names.map((n) => ({id: n, member_id: n === 'Alex Member' ? 'm' : n, display_name: n, entry_date: '2027-01-13', amount: 1, note: null,
        created_at: now.toISOString(), voided_at: null, void_reason: null, voided_by_name: null, photo_id: null}))});
    }
    return route.fulfill({json: []});
  });
  await page.goto(path);
  return {writes, card: (name = 'Murph') => page.getByRole('article', {name})};
}
const board = (page: Page) => page.getByRole('list', {name: /^Group standings/}).getByRole('listitem');

test('one card says what to do and until when, and one tap marks it done and takes it back', async ({page}) => {
  const {writes, card} = await open(page, [challenge('e')], {delay: 400});
  await expect(card()).toContainText('Everyone does it · Ends Monday night, Jan 18');
  await expect(card()).toContainText('Run a mile, 100 pull-ups');
  await expect(card()).toContainText('2 of 5 done in your group');
  // Ties share a rank, and a group with nothing has none.
  await expect(board(page)).toHaveText([/Bravo.*60%.*3 of 5 done/, /Charlie.*60%/, /Alpha.*Your group.*40%.*2 of 5 done/, /Delta/]);
  expect(await board(page).evaluateAll((rows) => rows.map((row) => row.getAttribute('data-rank')))).toEqual(['1.', '1.', '3.', '–']);

  const mark = card().getByRole('button', {name: 'Mark done: Murph'});
  await mark.focus();
  await page.keyboard.press('Enter');
  // Before the server answers.
  await expect(card().getByRole('status')).toHaveText("You're done", {timeout: 350});
  await expect(card()).toContainText('3 of 5 done in your group');
  const undo = card().getByRole('button', {name: 'Undo: Murph'});
  await expect(undo).toBeFocused();
  await expect(card().getByText("Who's done in your group (3)")).toBeVisible(); // the group's list has loaded again
  await undo.click();
  await expect(card()).toContainText('2 of 5 done in your group');
  await expect(mark).toBeVisible();
  await expect.poll(() => writes.map((w) => w.body)).toEqual([{on: true}, {on: false}]);
});

test('a double tap sends one mark', async ({page}) => {
  const {writes, card} = await open(page, [challenge('e')], {delay: 300});
  await card().getByRole('button', {name: 'Mark done: Murph'}).dblclick();
  await expect(card().getByText("Who's done in your group (3)")).toBeVisible();
  expect(writes.map((w) => w.body)).toEqual([{on: true}]);
});

test("a mark that can't be saved goes back and says why", async ({page}) => {
  const {card} = await open(page, [challenge('e')], {refuse: 'This challenge has ended.'});
  await card().getByRole('button', {name: 'Mark done: Murph'}).click();
  await expect(card().getByRole('alert')).toHaveText("That wasn't saved: This challenge has ended.");
  await expect(card().getByRole('button', {name: 'Mark done: Murph'})).toBeVisible();
  await expect(card()).toContainText('2 of 5 done in your group');
});

test("your group sees who's done, by name; other groups are only numbers", async ({page}) => {
  const {card} = await open(page, [challenge('e', {my_progress: 1})]);
  await card().getByText("Who's done in your group (3)").click();
  await expect(card().locator('.entry-log li')).toHaveText(['Alex Member', 'Ben Hardy', 'Carlos Reyes']);
  await expect(card().getByLabel(/photo/i)).toHaveCount(0);
  for (const row of await board(page).allTextContents()) expect(row).not.toMatch(/Ben|Carlos|Alex/);
});

test('a group total adds up what you log, decimals included', async ({page}) => {
  const {writes, card} = await open(page, [miles()]);
  const total = card('Miles run');
  await expect(total).toContainText('Group total · Ends Monday night, Jan 18');
  await expect(total).toContainText('8 miles from your group');
  await expect(total).not.toContainText('Your progress'); // no target
  await total.getByRole('button', {name: 'Log for Miles run'}).click();
  const sheet = page.getByRole('dialog', {name: 'Miles run'});
  await expect(sheet.getByLabel('Date')).toHaveValue('2027-01-13');
  await sheet.getByLabel('Amount (miles)').fill('2.68');
  await sheet.getByRole('button', {name: 'Log', exact: true}).click();
  await expect(page.getByText('Logged 2.68 miles.')).toBeVisible();
  await expect(board(page)).toHaveText([/Alpha.*10.68 miles.*You: 2.68 miles/, /Bravo.*9.5 miles/]);
  expect(writes[0].body).toMatchObject({entryDate: '2027-01-13', amount: 2.68});
});

test('the last results stay on top until the next challenge starts', async ({page}) => {
  const {card} = await open(page, [
    challenge('n', {title: 'Cook a meal', status: 'upcoming', starts_on: '2027-01-19', ends_on: '2027-01-25'}),
    challenge('e', {status: 'past', starts_on: '2027-01-05', ends_on: '2027-01-11', my_progress: 1}),
    miles({status: 'past', starts_on: '2026-12-29', ends_on: '2027-01-04'}),
  ]);
  await expect(card()).toContainText('Ended Jan 11');
  await expect(card().getByRole('status')).toHaveText("You're done");
  await expect(card().getByRole('button')).toHaveCount(0);
  await expect(board(page)).toHaveCount(4);
  await expect(card('Cook a meal')).toContainText('Starts Tuesday, Jan 19');
  await expect(card('Cook a meal').getByRole('button')).toHaveCount(0);
  await page.getByRole('heading', {name: 'Past challenges'}).click();
  await page.getByRole('heading', {name: 'Miles run'}).click();
  await expect(card('Miles run').getByText('Ranked by total')).toBeVisible();
});

test('on Monday evening the card says it ends tonight, in Central Time', async ({page}) => {
  const {card} = await open(page, [challenge('e')], {now: new Date('2027-01-19T05:30:00Z')}); // 11:30 pm on Monday the 18th
  await expect(card()).toContainText('Ends tonight');
});

test('a member placed after it was published is told when they join in', async ({page}) => {
  const {card} = await open(page, [challenge('e', {participating: false})]);
  await expect(card()).toContainText("You'll be in the next one");
  await expect(card().getByRole('button', {name: /^Mark done/})).toHaveCount(0);
});

test('publishing Everyone does it takes an example and one more tap', async ({page}) => {
  const {writes} = await open(page, [], {path: '/group/portal', manager: true});
  await page.getByRole('button', {name: 'Publish a challenge'}).click();
  const sheet = page.getByRole('dialog', {name: 'Publish a challenge'});
  await expect(sheet.getByRole('radiogroup', {name: 'Kind of challenge'}).getByRole('radio')).toHaveCount(2);
  await expect(sheet.getByRole('radio', {name: 'Everyone does it'})).toBeChecked();
  await expect(sheet.getByLabel('Unit')).toHaveCount(0);
  await expect(sheet.getByRole('button', {name: 'This week'})).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', {name: 'Murph', exact: true}).click();
  await sheet.getByRole('button', {name: 'Publish challenge'}).click();
  await expect(page.getByText('Challenge published to every group.')).toBeVisible();
  expect(writes).toEqual([{path: '/api/leadership/s/challenges', body: {title: 'Murph', instructions: expect.stringContaining('100 pull-ups'), format: 'completion',
    unit: null, scoring: null, startsOn: '2027-01-13', endsOn: '2027-01-18'}}]);
});

test('the form says who a challenge published now would leave out', async ({page}) => {
  await open(page, [], {manager: true});
  await page.route('**/api/leadership/s/roster', (r) => r.fulfill({json: ['m', 'x0', 'x1', 'x2'].map((id) => ({id, display_name: id}))}));
  // A graduate can still have a group row; only active members count.
  await page.route('**/api/leadership/s/groups', (r) => r.fulfill({json: ['m', 'x1', 'graduate'].map((id) => ({id: 'g', name: 'Alpha', member_id: id, display_name: id}))}));
  await page.goto('/group/portal');
  await page.getByRole('button', {name: 'Publish a challenge'}).click();
  await expect(page.getByRole('dialog').getByText('Place members in groups first, then publish.'))
    .toHaveText('Place members in groups first, then publish. 2 active members will take part. 2 active members not in a group yet will wait for the next challenge.');
});

test('publishing a Group total per member for next week, Tuesday to Monday', async ({page}) => {
  const {writes} = await open(page, [], {path: '/group/portal', manager: true});
  await page.getByRole('button', {name: 'Publish a challenge'}).click();
  const sheet = page.getByRole('dialog', {name: 'Publish a challenge'});
  await sheet.getByRole('radio', {name: 'Group total'}).click();
  await sheet.getByLabel('Title').fill('Push-ups');
  await sheet.getByLabel('What to do').fill('Log every set.');
  const unit = sheet.getByLabel('Unit');
  await unit.pressSequentially('push-ups every day');
  await expect(unit).toHaveValue('push-ups eve'); // 12 characters at most
  await unit.fill('push-ups');
  await sheet.getByRole('radiogroup', {name: 'Rank groups by'}).getByRole('radio', {name: 'Per member'}).click();
  await sheet.getByRole('button', {name: 'Next week'}).click();
  await expect(sheet.getByLabel('Starts')).toHaveValue('2027-01-19');
  await expect(sheet.getByLabel('Ends')).toHaveValue('2027-01-25');
  await sheet.getByRole('button', {name: 'Publish challenge'}).click();
  await expect(page.getByText('Challenge published to every group.')).toBeVisible();
  expect(writes[0].body).toEqual({title: 'Push-ups', instructions: 'Log every set.', format: 'count', unit: 'push-ups', scoring: 'PER_MEMBER', startsOn: '2027-01-19', endsOn: '2027-01-25'});
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the card and the form fit 320 px, keep 44 px targets and pass axe in ${colorScheme}`, async ({page}) => {
    await page.setViewportSize({width: 320, height: 700});
    await page.addInitScript((theme) => localStorage.setItem('theme', theme), colorScheme);
    await page.emulateMedia({reducedMotion: 'reduce'});
    const {card} = await open(page, [challenge('e'), miles(), challenge('p', {title: 'A past challenge with a long name', status: 'past', ends_on: '2027-01-11'})], {manager: true});
    await expect(board(page)).toHaveCount(6);
    const check = async (where: string) => {
      await expectNoSidewaysScroll(page, ` (${where})`);
      const parts = where === 'publish form' ? 'dialog[open]' : '.group-challenges';
      // The teammate strip above has a label mismatch from before T43; everything else on the page is scanned.
      for (const scan of [new AxeBuilder({page}).exclude('.teammate-strip').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']), new AxeBuilder({page}).include(parts)]) {
        expect((await scan.analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].target}`), where).toEqual([]);
      }
      const small = await page.locator(parts).locator('button, summary, input, textarea').evaluateAll((all) => all
        .map((el) => ({name: el.getAttribute('aria-label') ?? el.textContent ?? '', box: el.getBoundingClientRect()}))
        .filter(({box}) => box.width > 0 && box.height < 43.5).map(({name, box}) => `${name}: ${Math.round(box.height)} px`));
      expect(small, `targets under 44 px (${where})`).toEqual([]);
    };
    await page.getByRole('heading', {name: 'Past challenges'}).click();
    await check('to do');
    await card().getByRole('button', {name: 'Mark done: Murph'}).click();
    await expect(card().getByText("Who's done in your group (3)")).toBeVisible();
    await card().getByText("Who's done in your group (3)").click();
    await check('done');
    await page.screenshot({path: `test-results/challenge-kinds-${colorScheme}-${test.info().project.name}.png`, fullPage: true});
    await page.getByRole('link', {name: 'Leadership Portal', exact: true}).click();
    await page.getByRole('button', {name: 'Publish a challenge'}).click();
    await page.getByRole('radio', {name: 'Group total'}).click();
    await check('publish form');
    await page.getByRole('dialog').screenshot({path: `test-results/challenge-publish-${colorScheme}-${test.info().project.name}.png`});
  });
}
