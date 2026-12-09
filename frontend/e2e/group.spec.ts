import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

type Write = {path: string; body: unknown};

async function open(page: import('@playwright/test').Page, overrides: Record<string, unknown> = {}) {
  const writes: Write[] = [];
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, ...overrides}, onWrite: (path, body) => {
    writes.push({path, body});
    return path.endsWith('/log') ? {progress: 2, completed: false} : {status: 'SAVED', id: 'new'};
  }});
  return writes;
}

test('a goal needs only a title, and an idea can be tapped to start', async ({page}) => {
  const writes = await open(page, {'/api/group/s': {assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members: [], goals: [], feed: []}});
  await page.goto('/group');
  await expect(page.getByRole('heading', {name: 'Set your first goal'})).toBeVisible();

  await page.getByRole('button', {name: 'Add a goal'}).click();
  const sheet = page.getByRole('dialog', {name: 'Add a goal'});
  await sheet.getByLabel("What's the goal?").fill('Call my grandfather');
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/s/goals')?.body).toEqual({title: 'Call my grandfather', kind: 'DONE', target: null, dueOn: null, unit: 'TIMES', visibility: 'GROUP', color: null, emoji: null});
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Goal added')).toBeVisible();

  // A starter idea fills in the kind and number.
  await page.getByRole('button', {name: 'Work out 4× a week'}).click();
  await expect(sheet.getByRole('radio', {name: /Weekly habit/})).toBeChecked();
  await expect(sheet.getByRole('spinbutton', {name: 'Times a week'})).toHaveValue('4');
  await sheet.getByRole('button', {name: 'Add goal'}).click();
  await expect.poll(() => writes.filter(w => w.path === '/api/group/s/goals').length).toBe(2);
  expect(writes.filter(w => w.path === '/api/group/s/goals')[1].body).toEqual({title: 'Work out', kind: 'HABIT', target: 4, dueOn: null, unit: 'TIMES', visibility: 'GROUP', color: null, emoji: null});
});

test('progress is logged in one tap, with a sheet for more or a note', async ({page}) => {
  const writes = await open(page);
  await page.goto('/group');
  const books = page.getByRole('article', {name: 'Read 3 books'});
  await expect(books).toContainText('1 of 3');
  await expect(page.getByRole('article', {name: 'Work out'})).toContainText('2 of 4 this week');

  await books.getByRole('button', {name: 'Log +1 time'}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/goals/g1/log')?.body).toEqual({amount: 1, note: null});
  await expect(page.getByText('Logged +1 time')).toBeVisible();

  await books.getByRole('button', {name: 'Log more'}).click();
  const sheet = page.getByRole('dialog', {name: 'Log progress'});
  await sheet.getByLabel('How many times?').fill('2');
  await sheet.getByLabel('Note (optional)').fill('Finished two this week');
  await sheet.getByRole('button', {name: 'Log progress'}).click();
  await expect.poll(() => writes.filter(w => w.path === '/api/group/goals/g1/log')[1]?.body).toEqual({amount: 2, note: 'Finished two this week'});

  // Edit, complete and archive live under More.
  await books.getByRole('button', {name: 'More', exact: true}).click();
  await books.getByRole('button', {name: 'Mark complete'}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/goals/g1/complete')?.body).toEqual({on: true});
  await books.getByRole('button', {name: 'Archive'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Archive'}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/goals/g1/archive')?.body).toEqual({on: true});
  await expectNoSidewaysScroll(page);
});

test("a teammate's goal can be encouraged but not changed", async ({page}) => {
  const writes = await open(page);
  await page.goto('/group');
  const theirs = page.getByRole('region', {name: 'Group goals'}).getByRole('article', {name: 'Run a half marathon'});
  await expect(theirs).toContainText('Ben Hardy');
  await expect(theirs.getByRole('button', {name: /Log|Mark done|More/})).toHaveCount(0);
  await theirs.getByRole('button', {name: 'Encourage'}).click();
  await theirs.getByLabel('Encourage Ben').fill('You have got this');
  await theirs.getByRole('button', {name: 'Post'}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/goals/g2/comments')?.body).toEqual({body: 'You have got this'});
});

test('the activity feed shows what happened and takes a cheer', async ({page}) => {
  const writes = await open(page, {'/api/group/s/posts': []}); // posts have their own tests (group-feed.spec.ts)
  await page.goto('/group/activity');
  const feed = page.getByRole('region', {name: 'Group activity'});
  await expect(feed.getByRole('listitem')).toHaveCount(3);
  await expect(feed.getByRole('listitem').first()).toContainText('You logged 1 on Read 3 books');
  await expect(feed.getByRole('listitem').first()).toContainText('Finished Dune');
  await expect(feed.getByRole('listitem').first()).toContainText('now 1 of 3');
  await expect(feed.getByRole('listitem').nth(1)).toContainText('Carlos Reyes commented on Run a half marathon');

  await feed.getByRole('button', {name: /^Cheer for Alex Member/}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/updates/f1/cheer')?.body).toEqual({on: true});
  await feed.getByRole('button', {name: /^Remove your cheer for Carlos Reyes/}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/updates/f2/cheer')?.body).toEqual({on: false});
  await expectNoSidewaysScroll(page);
});

test('each group view has its own address and challenges stay one tap away', async ({page}) => {
  await open(page);
  await page.goto('/group/challenges');
  await expect(page.getByRole('heading', {name: 'Weekly challenges'})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Challenges', exact: true})).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', {name: 'Goals', exact: true}).click();
  await expect(page).toHaveURL(/\/group$/);
  await expect(page.getByRole('heading', {name: 'My goals'})).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/group\/challenges$/);
});
