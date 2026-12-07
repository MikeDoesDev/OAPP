import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** Phase 1 navigation (spec decision 23): the same five tabs for everyone; Officer Portal first in More. */
test('on a phone, members get Progress, Events, Group, People and More', async ({page, isMobile}) => {
  test.skip(!isMobile, 'phone tab bar');
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const tabs = page.locator('.tabbar');
  await expect(tabs.locator('.tab-label')).toHaveText(['Progress', 'Events', 'Group', 'People', 'More']);
  await tabs.getByRole('link', {name: 'People'}).click();
  await expect(page.getByRole('heading', {name: 'People', level: 1})).toBeVisible();
  await expect(tabs.getByRole('link', {name: 'People'})).toHaveAttribute('aria-current', 'page');
});

test('on a phone, officers keep People in the tab bar and find the portal first in More', async ({page, isMobile}) => {
  test.skip(!isMobile, 'phone tab bar');
  await mockApi(page, {role: 'officer'});
  await page.goto('/more');
  await expect(page.locator('.tabbar').getByRole('link', {name: 'People'})).toBeVisible();
  const links = page.getByRole('navigation', {name: 'More'}).getByRole('link');
  await expect(links.first()).toContainText('Officer Portal');
  await expect(links.first()).toContainText('decisions waiting');
});

test('More lists documents before the bulletin and polls', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/more');
  await expect(page.getByRole('heading', {name: 'More', level: 1})).toBeVisible();
  const links = page.getByRole('navigation', {name: 'More'}).getByRole('link');
  await expect(links.first()).toContainText('Documents');
  await expect(links.nth(1)).toContainText('Reimbursements');
  await expect(links).toHaveCount(5);
});
