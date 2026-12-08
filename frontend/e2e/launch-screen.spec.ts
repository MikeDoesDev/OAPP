import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';

// T21: the One Army launch screen in index.html, from the first paint until the first screen is ready.

const launch = (page: Page) => page.locator('#launch');

/** Holds every request to `path` until release() is called; `asked` resolves when the first one arrives. */
async function hold(page: Page, path: string) {
  let release = () => {};
  let ask = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  const asked = new Promise<void>((resolve) => (ask = resolve));
  await page.route(`**${path}*`, async (route) => {
    ask();
    await released;
    await route.fallback();
  });
  return {release, asked};
}

test('the launch screen shows at once, then hands over to Home when the session and its data answer', async ({page}) => {
  await mockApi(page, {role: 'member'});
  const progress = await hold(page, '/api/me/progress');
  await page.goto('/');
  await expect(launch(page).getByRole('img', {name: 'One Army: Texas Aggie Men United'})).toBeVisible();
  // The session has answered and Home is drawn behind it, but its points haven't arrived: the launch screen stays.
  await progress.asked;
  await expect(page.locator('#root')).toHaveAttribute('inert', '');
  await expect(launch(page)).toBeVisible();
  progress.release();
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(launch(page)).toHaveCount(0);
  await expect(page.locator('#root')).not.toHaveAttribute('inert');
});

test('signed out, the launch screen hands over to sign-in as soon as the session check answers', async ({page}) => {
  await mockApi(page, {signedIn: false});
  await page.goto('/');
  await expect(page.getByRole('link', {name: 'Continue with Google'})).toBeVisible();
  await expect(launch(page)).toHaveCount(0);
});

test('when the first data fails, the launch screen goes and the screen shows its normal error', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.route('**/api/me/progress*', (route) => route.fulfill({status: 500, json: {message: 'The server had a problem.'}}));
  await page.goto('/progress');
  await expect(launch(page)).toHaveCount(0);
  await expect(page.getByText('The server had a problem.').first()).toBeVisible();
});

test('the privacy notice does not wait for the server', async ({page}) => {
  await mockApi(page);
  await hold(page, '/api/me');
  await page.goto('/privacy');
  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  await expect(launch(page)).toHaveCount(0);
});

test('a sleeping server: the screen says why after 4 seconds, and offers Try again after a minute', async ({page}) => {
  await page.clock.install();
  await mockApi(page, {role: 'member'});
  await hold(page, '/api/me');
  await page.goto('/');
  const note = launch(page).getByRole('status');
  const retry = launch(page).getByRole('button', {name: 'Try again'});
  await expect(note).toBeEmpty();
  await expect(retry).toBeHidden();

  await page.clock.fastForward(4_000);
  await expect(note).toHaveText('Waking up the server. This can take up to a minute after a quiet stretch.');
  await expect(retry).toBeHidden();

  await page.clock.fastForward(56_000);
  await expect(note).toHaveText('Still waking up…');
  await expect(retry).toBeVisible();
  const reloaded = page.waitForEvent('framenavigated');
  await retry.click();
  await reloaded;
  await expect(launch(page).getByRole('status')).toBeEmpty();
});

test('a slow start still ends on Home, with no message left behind', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.route('**/api/me', async (route) => {
    await new Promise((r) => setTimeout(r, 5000));
    await route.fallback();
  });
  await page.goto('/progress');
  await expect(launch(page).getByText('Waking up the server.')).toBeVisible({timeout: 8000});
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible({timeout: 10000});
  await expect(launch(page)).toHaveCount(0);
});

test('the gold fill loops; with reduced motion there is no fill, only the fade', async ({page}) => {
  await mockApi(page, {role: 'member'});
  const me = await hold(page, '/api/me');
  await page.goto('/');
  const gold = launch(page).locator('.launch-gold');
  await expect(gold).toBeVisible();
  expect(await gold.evaluate((el) => el.getAnimations().map((a) => a.playState))).toEqual(['running']);
  me.release();
  await expect(launch(page)).toHaveCount(0);

  await page.emulateMedia({reducedMotion: 'reduce'});
  const again = await hold(page, '/api/me');
  await page.reload();
  await expect(launch(page).getByRole('img', {name: /One Army/})).toBeVisible();
  await expect(launch(page).locator('.launch-gold')).toBeHidden();
  again.release();
  await expect(launch(page)).toHaveCount(0);
});

test('the launch screen is only for a launch, never for moving around the app', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(launch(page)).toHaveCount(0);
  await page.getByRole('link', {name: 'Events'}).first().click();
  await expect(page).toHaveURL(/\/events/);
  await expect(launch(page)).toHaveCount(0);
});
