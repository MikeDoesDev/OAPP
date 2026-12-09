import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** docs/mobile-ux-plan.md items 10-11: Progress and Me lead with the main thing; the rest is one line until opened. */
test('Progress leads with the scoreboard; Coming up is a short card; My record closes the page', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();

  // Coming up (T22) replaced the folded Next chances: three rows at most, always open.
  await expect(page.getByRole('region', {name: 'Coming up'}).getByRole('listitem')).toHaveCount(3);

  // Gladiator Dash (Phase 3): three short rows, each with its own request button.
  await expect(page.locator('.gd-card .card-rows > li')).toHaveCount(3);
  await expect(page.locator('.gd-card').getByRole('button', {name: 'Log a call'})).toBeVisible();

  await expect(page.getByRole('region', {name: 'My record'})).toBeVisible(); // My attendance moved here (Phase 1)
});

test('Me is Profile, Work, Settings and Account, with Work and Settings folded', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/me');
  const settings = page.getByRole('region', {name: 'Settings'});
  await expect(settings.locator('summary')).toContainText('Privacy, notifications, calendar sync, install, appearance');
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
