import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** docs/decisions.md D10: members get a People tab; officers keep Officer and find People at the top of Me. */
test('on a phone, members get a People tab', async ({page, isMobile}) => {
  test.skip(!isMobile, 'phone tab bar');
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const tabs = page.locator('.tabbar');
  await expect(tabs.getByRole('link')).toHaveText(['Progress', 'Events', 'Group', 'People', 'Me']);
  await tabs.getByRole('link', {name: 'People'}).click();
  await expect(page.getByRole('heading', {name: 'People', level: 1})).toBeVisible();
  await expect(tabs.getByRole('link', {name: 'People'})).toHaveAttribute('aria-current', 'page');
});

test('on a phone, officers keep five tabs and reach People from Me', async ({page, isMobile}) => {
  test.skip(!isMobile, 'phone tab bar');
  await mockApi(page, {role: 'officer'});
  await page.goto('/me');
  await expect(page.locator('.tabbar').getByRole('link')).toHaveText(['Progress', 'Events', 'Group', 'Officer', 'Me']);
  const links = page.getByRole('navigation', {name: 'My records'}).getByRole('link');
  await expect(links.filter({hasText: 'Resources'})).toBeVisible();
  await links.filter({hasText: 'People'}).click();
  await expect(page.getByRole('heading', {name: 'People', level: 1})).toBeVisible();
});

test('Resources puts documents first', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/more');
  await expect(page.getByRole('heading', {name: 'Resources', level: 1})).toBeVisible();
  await expect(page.getByRole('navigation', {name: 'Resources'}).getByRole('link').first()).toContainText('Documents');
});
