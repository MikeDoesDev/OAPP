import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

type Write = {path: string; body: unknown};

/** docs/mobile-ux-plan.md item 4: anyone in the group can post, and others react. */
async function open(page: import('@playwright/test').Page) {
  const writes: Write[] = [];
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}, onWrite: (path, body) => {
    writes.push({path, body});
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
  await expect(page.getByText('Finished Dune')).toBeVisible();
  await expect(page.getByText('· edited')).toBeVisible();

  const post = page.getByRole('button', {name: 'Post', exact: true});
  await expect(post).toBeDisabled();
  await page.getByLabel('Message to your group').fill('Pizza after the meeting?');
  await post.click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/s/posts')?.body).toEqual({body: 'Pizza after the meeting?'});
  await expect(page.getByText('Posted to your group')).toBeVisible();
  await expect(page.getByLabel('Message to your group')).toHaveValue('');
});

test('a reaction toggles yours, says who reacted, and more can be added', async ({page}) => {
  const writes = await open(page);
  const first = page.locator('ol.activity > li').first();
  const flex = first.getByRole('button', {name: /reacted 💪: Carlos Reyes, Ben Hardy/});
  await expect(flex).toHaveAttribute('aria-pressed', 'false');
  await expect(first.locator('.reaction-names')).toHaveText('💪 Carlos, Ben'); // visible on a phone, where there's no hover
  await flex.click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/posts/p1/react')?.body).toEqual({emoji: '💪', on: true});

  await first.getByRole('button', {name: 'Add a reaction'}).click();
  await first.getByRole('button', {name: 'React 🔥'}).click();
  await expect.poll(() => writes.filter(w => w.path === '/api/group/posts/p1/react').length).toBe(2);
  expect(writes.filter(w => w.path === '/api/group/posts/p1/react')[1].body).toEqual({emoji: '🔥', on: true});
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
