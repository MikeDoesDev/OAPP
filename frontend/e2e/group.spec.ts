import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

type Write = {path: string; body: unknown};

async function open(page: import('@playwright/test').Page, overrides: Record<string, unknown> = {}) {
  const writes: Write[] = [];
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, ...overrides}, onWrite: (path, body) => {
    writes.push({path, body});
    return {status: 'SAVED', id: 'new'};
  }});
  return writes;
}

test("a teammate's goal can be encouraged but not changed", async ({page}) => {
  const writes = await open(page);
  await page.goto('/group');
  const theirs = page.getByRole('region', {name: 'Group goals'}).getByRole('article', {name: 'Run a half marathon'});
  await expect(theirs).toContainText('Ben Hardy');
  await expect(theirs.getByRole('checkbox')).toHaveCount(0);
  await expect(theirs.getByRole('button', {name: /^Edit/})).toHaveCount(0);
  await theirs.getByRole('button', {name: 'Encourage'}).click();
  await theirs.getByLabel('Encourage Ben').fill('You have got this');
  await theirs.getByRole('button', {name: 'Post'}).click();
  await expect.poll(() => writes.find(w => w.path === '/api/group/goals/g2/comments')?.body).toEqual({body: 'You have got this'});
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
