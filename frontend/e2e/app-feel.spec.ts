import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';

// T24a: screens change with a short transition, tabs remember where you were, the other tabs load while the app is
// idle, pull to refresh, and quick actions show at once.

const tabBar = (page: Page) => page.locator('.tabbar');
const tall = (page: Page) => page.addStyleTag({content: '.screen-view{min-height:4000px}'});

/** Counts View Transitions the app starts, from before the page loads. */
const countTransitions = (page: Page) =>
  page.addInitScript(() => {
    const start = document.startViewTransition?.bind(document);
    (window as unknown as {transitions: number}).transitions = 0;
    if (start) {
      document.startViewTransition = ((update: ViewTransitionUpdateCallback) => {
        (window as unknown as {transitions: number}).transitions++;
        return start(update);
      }) as typeof document.startViewTransition;
    }
  });
const transitions = (page: Page) => page.evaluate(() => (window as unknown as {transitions: number}).transitions);

/** Drags one finger down from `y` by `distance` px, as real touch events. */
async function pullDown(page: Page, y: number, distance: number) {
  const cdp = await page.context().newCDPSession(page);
  const steps = 10;
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: 190, y}]});
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: 190, y: y + (distance * i) / steps}]});
  }
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}

test.describe('on a phone', () => {
  test.skip(({isMobile}) => !isMobile, 'the tab bar and pull to refresh are phone-only');

  test('a tab returns to the screen and scroll you left, and tapping it again goes to its first screen', async ({page}) => {
    await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s/posts': []}});
    await page.goto('/group/activity');
    await tall(page);
    await expect(page.getByRole('region', {name: 'Group activity'}).getByRole('listitem')).toHaveCount(2);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900);

    await tabBar(page).getByRole('link', {name: /progress/i}).click();
    await expect(page).toHaveURL(/\/progress$/);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await tabBar(page).getByRole('link', {name: /group/i}).click();
    await expect(page).toHaveURL(/\/group\/activity$/);
    // Back where you were (the browser may nudge it to keep the same post in view as the feed refreshes).
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(600);

    // Tapping the tab you are in: first to its first screen, then to the top.
    await tabBar(page).getByRole('link', {name: /group/i}).click();
    await expect(page).toHaveURL(/\/group$/);
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
    await tabBar(page).getByRole('link', {name: /group/i}).click();
    await expect(page).toHaveURL(/\/group$/);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  });

  test('pulling down from the top loads the screen again', async ({page}) => {
    await mockApi(page, {role: 'member'});
    await page.goto('/progress');
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await page.waitForLoadState('networkidle');

    const again = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/me/progress');
    await pullDown(page, 200, 220);
    await again;
    await expect(page.locator('.pull-refresh')).toHaveClass(/refreshing/);
    await expect(page.locator('.pull-refresh')).not.toHaveClass(/refreshing/);
  });

  test('a short pull, or one in a sheet, does nothing', async ({page}) => {
    await mockApi(page, {role: 'member'});
    await page.goto('/progress');
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await page.waitForLoadState('networkidle');
    let asked = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/me/progress') asked++;
    });
    await pullDown(page, 200, 60);
    await page.getByRole('button', {name: /^Gladiator Dash: /}).click();
    const sheet = page.getByRole('dialog', {name: 'Gladiator Dash'});
    await expect(sheet).toBeVisible();
    await pullDown(page, 600, 220);
    await page.waitForTimeout(500);
    expect(asked).toBe(0);
    await expect(page.locator('.pull-refresh')).not.toHaveClass(/refreshing/);
  });
});

test('screens change with a short transition, and not at all with reduced motion', async ({page}) => {
  await countTransitions(page);
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  const nav = page.locator('.tabbar:visible, nav[aria-label="Main navigation"]:visible');

  await nav.getByRole('link', {name: /events/i}).click();
  await expect(page.getByRole('heading', {name: 'Events', level: 1})).toBeVisible();
  const supported = await page.evaluate(() => typeof document.startViewTransition === 'function');
  expect(await transitions(page)).toBe(supported ? 1 : 0);

  await page.emulateMedia({reducedMotion: 'reduce'});
  await nav.getByRole('link', {name: /progress/i}).click();
  await expect(page).toHaveURL(/\/progress$/);
  expect(await transitions(page)).toBe(supported ? 1 : 0);
});

test('the other tabs load while the app is idle, so Events opens without waiting', async ({page}) => {
  const loads: string[] = [];
  page.on('request', (request) => loads.push(new URL(request.url()).pathname));
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  await expect.poll(() => loads.includes('/api/me/absences'), {timeout: 10_000}).toBe(true);
  await page.waitForLoadState('networkidle');

  const before = loads.length;
  const nav = page.locator('.tabbar:visible, nav[aria-label="Main navigation"]:visible');
  const start = Date.now();
  await nav.getByRole('link', {name: /events/i}).click();
  await expect(page.getByRole('heading', {name: 'Events', level: 1})).toBeVisible();
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  expect(Date.now() - start).toBeLessThan(1_000);
  // Your absence requests came from the idle load: opening Events didn't ask for them again. (The events list is also
  // on Progress, so it shows at once and refreshes, like any screen opened again.)
  expect(loads.slice(before).filter((path) => path === '/api/me/absences')).toEqual([]);
});

test('a cheer shows at once, and goes back if it could not be saved', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s/posts': []}});
  let release: () => void = () => undefined;
  const answered = new Promise<void>((done) => (release = done));
  await page.route('**/api/group/updates/*/cheer', async (route) => {
    await answered;
    await route.fulfill({status: 500, json: {message: 'Could not save your cheer.'}});
  });
  await page.goto('/group/activity');
  const feed = page.getByRole('region', {name: 'Group activity'});
  const cheer = feed.getByRole('button', {name: /^Cheer for Alex Member/});
  await expect(cheer).toHaveAttribute('aria-pressed', 'false');
  await cheer.click();

  const cheered = feed.getByRole('button', {name: /^Remove your cheer for Alex Member, 3 so far/});
  await expect(cheered).toHaveAttribute('aria-pressed', 'true'); // before the server answered
  release();
  await expect(page.getByText('Could not save your cheer.')).toBeVisible();
  await expect(feed.getByRole('button', {name: /^Cheer for Alex Member, 2 so far/})).toHaveAttribute('aria-pressed', 'false');
});
