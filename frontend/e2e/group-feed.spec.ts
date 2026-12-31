import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {demoData, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

type Write = {path: string; body: unknown};
type Post = {id: string; reactions: {emoji: string; count: number; mine: boolean; names: string[]}[]};

/**
 * Records your reaction the way the server does. After every reaction the feed loads again (useLiveQuery's
 * `optimistic`), so a mock that forgot it would take the chip away again, sometimes before the test looks.
 */
function recordReaction(posts: Post[], id: string, {emoji, on}: {emoji: string; on: boolean}) {
  const reactions = posts.find((p) => p.id === id)!.reactions;
  const was = reactions.find((r) => r.emoji === emoji);
  if (!was) {
    if (on) reactions.push({emoji, count: 1, mine: true, names: []});
  } else if (was.mine !== on) {
    was.count += on ? 1 : -1;
    was.mine = on;
    if (!was.count) reactions.splice(reactions.indexOf(was), 1);
  }
}

/** docs/mobile-ux-plan.md item 4: anyone in the group can post, and others react. */
async function open(page: import('@playwright/test').Page, overrides: Record<string, unknown> = {}) {
  const writes: Write[] = [];
  const posts = structuredClone(overrides['/api/group/s/posts'] ?? demoData('/api/group/s/posts', 'member')) as Post[];
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, ...overrides, '/api/group/s/posts': posts}, onWrite: (path, body) => {
    writes.push({path, body});
    const reacted = path.match(/^\/api\/group\/posts\/(\w+)\/react$/);
    if (reacted) recordReaction(posts, reacted[1], body as {emoji: string; on: boolean});
    return {status: 'SAVED', id: 'new'};
  }});
  await page.goto('/group/activity');
  return writes;
}

test('posts and goal activity share one feed, newest first, and anyone can post', async ({page}) => {
  const writes = await open(page);
  const feed = page.locator('ol.activity > li');
  await expect(feed.first()).toContainText('Lift at 6 tomorrow?');
  await expect(feed.first().getByRole('link', {name: 'Ben Hardy'})).toHaveAttribute('href', '/members/x0');
  await expect(page.getByText('checked off Work out')).toBeVisible();
  await expect(page.getByText('· edited')).toBeVisible();

  const post = page.getByRole('button', {name: 'Post', exact: true});
  await expect(post).toBeDisabled();
  await page.getByLabel('Message to your group').fill('Pizza after the meeting?');
  await post.click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/s/posts')?.body).toEqual({body: 'Pizza after the meeting?'});
  await expect(page.getByText('Posted to your group')).toBeVisible();
  await expect(page.getByLabel('Message to your group')).toHaveValue('');
});

test('reactions are small chips: tap toggles yours, and only the ones used are shown', async ({page}) => {
  const writes = await open(page);
  const first = page.locator('ol.activity > li').first();
  const bar = first.getByRole('group', {name: 'Reactions'});
  // Only 💪 was used, then the one round add button, then the post's quiet "…" (T38). No line of names any more.
  await expect(bar.getByRole('button')).toHaveText(['💪2', '', '']);
  const flex = bar.getByRole('button', {name: 'React with muscle, 2 people'});
  await expect(flex).toHaveAttribute('aria-pressed', 'false');
  await expect(first.getByText(/Carlos, Ben/)).toHaveCount(0);

  await flex.click();
  await expect(bar.getByRole('button', {name: 'React with muscle, 3 people'})).toHaveAttribute('aria-pressed', 'true'); // at once
  await expect.poll(() => writes.find(w => w.path === '/api/group/posts/p1/react')?.body).toEqual({emoji: '💪', on: true});
});

test('the add button opens the five reactions; picking one adds it, picking yours again removes it', async ({page}) => {
  const writes = await open(page, {'/api/group/s/posts': [{id: 'p1', member_id: 'x0', display_name: 'Ben Hardy', has_photo: false,
    body: 'Lift at 6 tomorrow?', created_at: '2026-12-01T12:00:00Z', edited_at: null, mine: false,
    reactions: [{emoji: '💪', count: 2, mine: true, names: ['Alex Member', 'Ben Hardy']}]}]});
  const first = page.locator('ol.activity > li').filter({hasText: 'Lift at 6'});
  const reacts = () => writes.filter(w => w.path === '/api/group/posts/p1/react').map(w => w.body);
  const narrow = (page.viewportSize()?.width ?? 1200) <= 760;
  const add = first.getByRole('button', {name: 'Add a reaction'});
  // A popover beside the button on wide screens, a bottom sheet on phones.
  const menu = narrow ? page.getByRole('dialog', {name: 'React'}) : first.getByRole('dialog', {name: 'React'});

  await add.click();
  await expect(add).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.getByRole('button', {name: /^React with/})).toHaveCount(5);
  await menu.getByRole('button', {name: 'React with fire'}).click();
  await expect(menu).toBeHidden();
  await expect(first.getByRole('button', {name: 'React with fire, 1 person'})).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(reacts).toEqual([{emoji: '🔥', on: true}]);

  // Yours is marked in the menu too, and picking it takes it away.
  await add.click();
  await expect(menu.getByRole('button', {name: 'React with muscle'})).toHaveAttribute('aria-pressed', 'true');
  await menu.getByRole('button', {name: 'React with muscle'}).click();
  await expect(first.getByRole('button', {name: 'React with muscle, 1 person'})).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(reacts).toEqual([{emoji: '🔥', on: true}, {emoji: '💪', on: false}]);

  await add.click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(add).toHaveAttribute('aria-expanded', 'false');
});

test('who reacted opens in a sheet, from a long press or from the add menu', async ({page}) => {
  await open(page);
  const first = page.locator('ol.activity > li').first();
  const who = page.getByRole('dialog', {name: 'Who reacted'});

  const chip = first.getByRole('button', {name: 'React with muscle, 2 people'});
  await chip.hover();
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(who).toContainText('Carlos Reyes, Ben Hardy');
  await expect(chip).toHaveAttribute('aria-pressed', 'false'); // the long press didn't also react
  await who.getByRole('button', {name: 'Close'}).click();

  await first.getByRole('button', {name: 'Add a reaction'}).click();
  await page.getByRole('button', {name: 'Who reacted'}).click();
  await expect(who).toContainText('muscle: Carlos Reyes, Ben Hardy');
});

test('only your own posts can be edited or deleted', async ({page}) => {
  const writes = await open(page);
  const items = page.locator('ol.activity > li');
  await expect(items.filter({hasText: 'Lift at 6'}).getByRole('button', {name: 'Edit'})).toHaveCount(0);
  const mine = items.filter({hasText: 'Study room 204'});
  await mine.getByRole('button', {name: 'Edit'}).click();
  await mine.getByLabel('Edit your post').fill('Study room 204 is open till 11.');
  await mine.getByRole('button', {name: 'Save'}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/posts/p2')?.body).toEqual({body: 'Study room 204 is open till 11.'});

  await mine.getByRole('button', {name: 'Delete'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Delete'}).click();
  await expect.poll(() => writes.some(w => w.path === '/api/group/posts/p2/delete')).toBe(true);
});

test('the feed fits a phone and passes an accessibility scan', async ({page}) => {
  await page.setViewportSize({width: 375, height: 812});
  await open(page);
  await expect(page.getByLabel('Message to your group')).toBeVisible();
  await expectNoSidewaysScroll(page);
  const results = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(results.violations.map(v => v.id)).toEqual([]);
});

test('a quiet dot on the Group tab shows new posts, and opening Activity clears it', async ({page}) => {
  let unread = 2;
  const writes: Write[] = [];
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}, onWrite: (path, body) => {
    writes.push({path, body});
    if (path === '/api/group/s/posts/seen') unread = 0;
    return {status: 'SAVED'};
  }});
  await page.route('**/api/group/s/posts/unread', (r) => r.fulfill({json: {unread}}));
  await page.goto('/progress');

  const mobile = test.info().project.name === 'mobile';
  const nav = mobile ? page.locator('.tabbar') : page.getByRole('navigation', {name: 'Main navigation'});
  const groupLink = nav.getByRole('link', {name: /My Group, 2 new posts/});
  await expect(groupLink).toBeVisible();
  await expect(groupLink.locator(mobile ? '.tab-dot' : '.nav-dot')).toBeVisible();

  // Inside the group, the Activity section carries the count.
  await groupLink.click();
  await expect(page.getByRole('navigation', {name: 'Group sections'}).getByRole('link', {name: /Activity/})).toContainText('2');

  await page.getByRole('navigation', {name: 'Group sections'}).getByRole('link', {name: /Activity/}).click();
  await expect.poll(() => writes.some((w) => w.path === '/api/group/s/posts/seen')).toBe(true);
  await page.getByRole('navigation', {name: 'Group sections'}).getByRole('link', {name: 'Goals'}).click();
  await expect(nav.getByRole('link', {name: 'My Group', exact: true})).toBeVisible();
  await expect(page.locator('.tab-dot, .nav-dot')).toHaveCount(0);
});
