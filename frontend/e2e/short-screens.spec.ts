import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** docs/mobile-ux-plan.md items 10-11: Progress and Me lead with the main thing; the rest is one line until opened. */
test('Progress leads with the scoreboard and folds the rest into one-line summaries', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();

  const chances = page.getByRole('region', {name: 'Next chances to earn points'});
  await expect(chances.locator('summary')).toContainText(/^Next chances to earn points\+\d/);
  await expect(chances.getByRole('list')).toBeHidden();
  await chances.locator('summary').click();
  await expect(chances.getByRole('list')).toBeVisible();

  // Gladiator Dash is one line here; the card opens the details.
  await expect(page.locator('.gd-summary')).toContainText(/Calls \d+ of \d+ · Blitz .* · Activities \d+ of \d+/);
  await expect(page.locator('.gd-card .check-list')).toHaveCount(0);

  await expect(page.getByRole('navigation', {name: 'More about your points'}).getByRole('link', {name: /My attendance/})).toHaveAttribute('href', '/attendance');
});

test('Me is Profile, Work, Settings and Account, with Work and Settings folded', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/me');
  const settings = page.getByRole('region', {name: 'Settings'});
  await expect(settings.locator('summary')).toContainText('Notifications, calendar sync, install, appearance');
  await expect(page.getByRole('radio', {name: 'Dark'})).toBeHidden();
  await settings.locator('summary').click();
  await page.getByRole('radio', {name: 'Dark'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  const work = page.getByRole('region', {name: 'Work and how to reach you'});
  await expect(work.getByRole('button', {name: 'Save work details'})).toBeHidden();
  await work.locator('summary').click();
  await expect(work.getByRole('button', {name: 'Save work details'})).toBeVisible();

  await expect(page.getByRole('region', {name: 'Account'}).getByRole('button', {name: 'Sign out'})).toBeVisible();
});
