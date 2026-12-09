import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {openGdSheet} from './support/nav';

/** docs/mobile-ux-plan.md item 5: anything that looks tappable opens something. */
test('a group in the Leadership Portal opens to its members', async ({page}) => {
  await mockApi(page, {role: 'officer'});
  await page.goto('/group/portal');
  const groups = page.getByRole('region', {name: 'Groups'}).or(page.locator('section[aria-labelledby="groups-heading"]'));
  const first = groups.locator('.group-roster-open').first();
  await expect(first).toBeVisible();
  const name = (await first.locator('strong').textContent())!;
  await first.click();
  const sheet = page.getByRole('dialog', {name});
  await expect(sheet).toBeVisible();
  const memberLink = sheet.getByRole('link').first();
  await expect(memberLink).toHaveAttribute('href', /^\/members\//);
});

test('each Gladiator Dash row opens its own request form', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const card = await openGdSheet(page);
  await card.getByRole('button', {name: 'Request Sponsorship Blitz credit'}).click();
  await expect(page.getByRole('dialog', {name: 'Sponsorship Blitz'})).toBeVisible();
});

test('names in group activity open profiles', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/group/activity');
  const name = page.locator('.activity-name').first();
  await expect(name).toHaveAttribute('href', /^\/members\//);
});
