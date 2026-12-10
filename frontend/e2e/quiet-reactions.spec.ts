import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {demoData, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

/** T30: goal updates take a quiet 👏 chip, and comments fold under the update about their goal. */
type Write = {path: string; body: unknown};
type Home = {feed: {id: string; cheers: number; cheered: boolean}[]};

/**
 * Records your cheer the way the server does. After every cheer the group loads again (useLiveQuery's `optimistic`),
 * so a mock that forgot it would take the cheer away again, sometimes before the test looks.
 */
function recordCheer(home: Home, id: string, {on}: {on: boolean}) {
  const item = home.feed.find((f) => f.id === id)!;
  if (item.cheered === on) return;
  item.cheers += on ? 1 : -1;
  item.cheered = on;
}

async function open(page: import('@playwright/test').Page) {
  const writes: Write[] = [];
  const home = structuredClone(demoData('/api/group/s', 'member')) as Home;
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s/posts': [], '/api/group/s': home}, onWrite: (path, body) => {
    writes.push({path, body});
    const cheered = path.match(/^\/api\/group\/updates\/(\w+)\/cheer$/);
    if (cheered) recordCheer(home, cheered[1], body as {on: boolean});
    return {status: 'SAVED', id: 'new'};
  }});
  await page.goto('/group/activity');
  const feed = page.getByRole('region', {name: 'Group activity'});
  return {writes, feed, items: feed.locator('ol.activity > li')};
}

test('goal updates show what happened, newest first, each with a cheer chip', async ({page}) => {
  const {writes, feed, items} = await open(page);
  await expect(items).toHaveCount(2); // the two comments fold under Ben's goal
  await expect(items.first()).toContainText('You logged 1 on Read 3 books');
  await expect(items.first()).toContainText('Finished Dune');
  await expect(items.first()).toContainText('now 1 of 3');
  await expect(items.nth(1)).toContainText('Ben Hardy set a new goal: Run a half marathon');

  const cheer = feed.getByRole('button', {name: /^Cheer for Alex Member, 2 so far/});
  await expect(cheer).toHaveText('👏2');
  await cheer.click();
  await expect(feed.getByRole('button', {name: /^Remove your cheer for Alex Member, 3 so far/})).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => writes.find(w => w.path === '/api/group/updates/f1/cheer')?.body).toEqual({on: true});
  // No cheers yet: just the 👏, no "0".
  await expect(items.nth(1).getByRole('button', {name: /^Cheer for Ben Hardy, 0 so far/})).toHaveText('👏');
});

test('comments fold to a count and the newest line; tap to read, cheer and reply', async ({page}) => {
  const {writes, items} = await open(page);
  const goal = items.nth(1);
  const fold = goal.getByRole('button', {name: /^2 comments/});
  await expect(fold).toHaveAttribute('aria-expanded', 'false');
  await expect(fold).toContainText('Ben Saturday at 7, river trail.');
  await expect(goal.getByText('You have got this. Long run Saturday?')).toHaveCount(0);

  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  const thread = goal.locator('.comment-list > li');
  await expect(thread).toHaveCount(2);
  await expect(thread.first()).toContainText('Carlos Reyes You have got this. Long run Saturday?'); // oldest first
  await expect(thread.nth(1)).toContainText('Ben Hardy Saturday at 7');

  await thread.first().getByRole('button', {name: /^Remove your cheer for Carlos Reyes/}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/updates/f2/cheer')?.body).toEqual({on: false});

  const reply = goal.getByRole('button', {name: 'Reply'});
  await expect(reply).toBeDisabled();
  await goal.getByLabel('Comment on Run a half marathon').fill('Count me in');
  await reply.click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/goals/g2/comments')?.body).toEqual({body: 'Count me in'});
  await expect(page.getByText('Comment posted')).toBeVisible();
  await expect(goal.getByLabel('Comment on Run a half marathon')).toHaveValue('');

  await fold.click();
  await expect(thread).toHaveCount(0);
});

test('a refused reply keeps what you wrote and says why', async ({page}) => {
  const {items} = await open(page);
  await page.route('**/api/group/goals/g2/comments', (r) => r.fulfill({status: 400, json: {message: 'Comments are too long.'}}));
  const goal = items.nth(1);
  await goal.getByRole('button', {name: /^2 comments/}).click();
  await goal.getByLabel('Comment on Run a half marathon').fill('Count me in');
  await goal.getByRole('button', {name: 'Reply'}).click();
  await expect(page.getByText('Comments are too long.')).toBeVisible();
  await expect(goal.getByLabel('Comment on Run a half marathon')).toHaveValue('Count me in');
});

test('comments on a goal with no update in the feed stand on their own', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s/posts': [],
    '/api/group/s': {assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members: [], goals: [], feed: [
      {id: 'c1', kind: 'COMMENT', body: 'Keep going!', delta: null, created_at: '2026-12-01T12:00:00Z', member_id: 'x1', display_name: 'Carlos Reyes',
        has_photo: false, goal_id: 'g9', goal_title: 'Learn to swim', goal_kind: 'DONE', goal_target: 1, goal_progress: 0, cheers: 0, cheered: false}]}}});
  await page.goto('/group/activity');
  const item = page.locator('ol.activity > li');
  await expect(item).toHaveCount(1);
  await expect(item).toContainText('Carlos Reyes commented on Learn to swim');
  await expect(item.getByRole('button', {name: /^1 comment/})).toContainText('Carlos Keep going!');
});

for (const width of [320, 375, 390, 430])
  test(`the feed fits ${width} px with every thread open`, async ({page}) => {
    await page.setViewportSize({width, height: 800});
    const {items} = await open(page);
    await items.nth(1).getByRole('button', {name: /^2 comments/}).click();
    await expectNoSidewaysScroll(page);
  });

test('reactions, threads and their menus pass an accessibility scan in light and dark', async ({page}) => {
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({colorScheme: theme as 'light' | 'dark'});
    await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}});
    await page.goto('/group/activity');
    await page.getByRole('button', {name: /^2 comments/}).click();
    await page.getByRole('button', {name: 'Add a reaction'}).first().click();
    await expect(page.getByRole('button', {name: 'React with fire'})).toBeVisible();
    const results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(results.violations.map(v => `${theme}: ${v.id}`)).toEqual([]);
  }
});

test('with reduced motion, the reaction menu and the fold appear without moving', async ({page}) => {
  await page.emulateMedia({reducedMotion: 'reduce'});
  const {items} = await open(page);
  await items.nth(1).getByRole('button', {name: /^2 comments/}).click();
  const chevron = items.nth(1).locator('.comments-chevron');
  expect(await chevron.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}});
  await page.goto('/group/activity');
  await page.getByRole('button', {name: 'Add a reaction'}).first().click();
  const menu = page.locator('.reaction-popover, .modal-sheet').first();
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});
