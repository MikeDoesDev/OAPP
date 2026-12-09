import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

// T24: the service worker answers with the saved page at once, which can be one release old. If a screen's code is
// gone from the server, the app reloads once to pick up the new release, then says so if the screen still can't open.
test('a screen whose code is gone reloads the app once, then explains', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.route(/\/src\/features\/me\/MorePage\.tsx/, (route) => route.fulfill({status: 404, body: ''}));
  await page.goto('/progress');
  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto('/more');
  await expect(page.getByRole('heading', {name: "This screen didn't open"})).toBeVisible();
  expect(loads).toBe(2); // the visit, and one reload
});
