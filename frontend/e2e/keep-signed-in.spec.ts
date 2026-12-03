import {test, expect} from '@playwright/test';

/** docs/mobile-ux-plan.md item 1: "Keep me signed in on this device" is on by default and travels to the server. */
test('keep me signed in is on by default, and unticking it is passed to sign-in', async ({page}) => {
  await page.route('**/api/**', (r) => r.fulfill({status: 401, json: {message: 'Sign in'}}));
  await page.goto('/officer/requests');
  const keep = page.getByLabel('Keep me signed in on this device');
  await expect(keep).toBeChecked();
  const link = page.getByRole('link', {name: /Continue with Google/});
  await expect(link).toHaveAttribute('href', '/sign-in?next=%2Fofficer%2Frequests');
  await keep.uncheck();
  await expect(link).toHaveAttribute('href', '/sign-in?next=%2Fofficer%2Frequests&keep=0');
});
