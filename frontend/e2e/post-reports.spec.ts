import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

type Write = {path: string; body: unknown};
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

/** T38: members report a group post from its "…"; officers with the posts switch review only reported posts. */
async function feed(page: Page, posts?: unknown) {
  const writes: Write[] = [];
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, ...(posts ? {'/api/group/s/posts': posts} : {})},
    onWrite: (path, body) => { writes.push({path, body}); return {status: 'REPORTED'}; }});
  await page.goto('/group/activity');
  return writes;
}

test('a member reports someone else\'s post from its "…", with an optional reason', async ({page}) => {
  const writes = await feed(page);
  const items = page.locator('ol.activity > li');
  await expect(items.filter({hasText: 'Study room 204'}).getByRole('button', {name: /More actions/})).toHaveCount(0); // not your own
  const more = items.filter({hasText: 'Lift at 6'}).getByRole('button', {name: "More actions for Ben Hardy's post"});
  const box = await more.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(44);
  expect(box!.height).toBeGreaterThanOrEqual(44);

  await more.click();
  const sheet = page.getByRole('dialog', {name: 'Report this post'});
  await expect(sheet).toContainText('Nobody in your group sees who reported it.');
  await expect(sheet.getByLabel(/What's wrong/)).toHaveAttribute('maxlength', '280');
  expect((await new AxeBuilder({page}).include('dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map(v => v.id)).toEqual([]);
  await sheet.getByLabel(/What's wrong/).fill('Not kind to Carlos');
  await sheet.getByRole('button', {name: 'Report', exact: true}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/posts/p1/report')?.body).toEqual({reason: 'Not kind to Carlos'});
  await expect(page.getByText('Reported. Officers will take a look.')).toBeVisible();
  await expect(sheet).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('a removed post shows "Removed by an officer" in its place, with nothing to act on', async ({page}) => {
  await feed(page, [{id: 'p9', member_id: 'x0', display_name: 'Ben Hardy', has_photo: false, body: null, created_at: daysAgo(0.1), edited_at: null,
    mine: false, removed: true, reactions: []}]);
  const item = page.locator('ol.activity > li.activity-post');
  await expect(item).toHaveCount(1);
  await expect(item.getByText('Removed by an officer')).toBeVisible();
  await expect(item.getByRole('group', {name: 'Reactions'})).toHaveCount(0);
  await expect(item.getByRole('button')).toHaveCount(0);
});

const REPORTED = [
  {id: 'p1', body: 'Lift at 6 tomorrow? Losers stay home.', created_at: daysAgo(1), edited_at: null, member_id: 'x0', author: 'Ben Hardy',
    group_name: 'Group A', semester_name: 'Fall 2026', reports: [
      {reason: 'Calls people losers', reporter: 'Carlos Reyes', created_at: daysAgo(0.5)},
      {reason: null, reporter: 'Dana Diaz', created_at: daysAgo(0.4)}]},
  {id: 'p2', body: 'My own post someone reported', created_at: daysAgo(2), edited_at: daysAgo(1.5), member_id: 'm', author: 'Alex Member',
    group_name: 'Group B', semester_name: 'Fall 2026', reports: [{reason: 'Spam', reporter: 'Eve Evans', created_at: daysAgo(1)}]},
];

async function officerList(page: Page, rows: unknown = REPORTED) {
  const writes: Write[] = [];
  await mockApi(page, {role: 'officer', overrides: {'/api/officer/post-reports': rows}, onWrite: (path, body) => { writes.push({path, body}); return {status: 'OK'}; }});
  await page.goto('/officer/requests/posts');
  return writes;
}

test('officers see only reported posts, with who reported them and why', async ({page}) => {
  await officerList(page);
  await expect(page.getByRole('navigation', {name: 'Request areas'}).getByRole('link', {name: /Reported posts/})).toContainText('2');
  const list = page.getByRole('region', {name: 'Reported posts'});
  const ben = list.locator('li').filter({hasText: 'Lift at 6'}).first();
  await expect(ben).toContainText('Ben Hardy');
  await expect(ben).toContainText('Group A · Fall 2026');
  await expect(ben).toContainText('Carlos Reyes: Calls people losers');
  await expect(ben).toContainText('Dana Diaz: No reason given');
  const own = list.locator('li').filter({hasText: 'My own post'}).first();
  await expect(own.getByRole('button')).toHaveCount(0);
  await expect(own).toContainText('Another officer reviews reports on your own post.');
  await expectNoSidewaysScroll(page);
  expect((await new AxeBuilder({page}).include('section[aria-labelledby="reported-posts"]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.map(v => v.id)).toEqual([]);
});

test('an officer removes a reported post after confirming, or dismisses its reports', async ({page}) => {
  const writes = await officerList(page);
  const ben = page.getByRole('region', {name: 'Reported posts'}).locator('li').filter({hasText: 'Lift at 6'}).first();
  await ben.getByRole('button', {name: "Remove Ben Hardy's post"}).click();
  const confirm = page.getByRole('dialog', {name: 'Remove this post?'});
  await expect(confirm).toContainText('Removed by an officer');
  await confirm.getByRole('button', {name: 'Remove'}).click();
  await expect.poll(() => writes.map(w => w.path)).toContain('/api/officer/post-reports/p1/remove');
  await expect(page.getByText('Post removed')).toBeVisible();

  await ben.getByRole('button', {name: "Dismiss reports on Ben Hardy's post"}).click();
  await expect.poll(() => writes.map(w => w.path)).toContain('/api/officer/post-reports/p1/dismiss');
  await expect(page.getByText('Reports dismissed')).toBeVisible();
});

test('with nothing reported, the list says so', async ({page}) => {
  await officerList(page, []);
  await expect(page.getByText('Nothing reported')).toBeVisible();
});
