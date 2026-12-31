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

/** One finger on the screen, as real touch events: put it down, drag it, lift it. */
async function finger(page: Page, x: number, y: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
  return {
    async drag(right: number, down: number) {
      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x + (right * i) / steps, y: y + (down * i) / steps}]});
      }
    },
    lift: () => cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}),
  };
}

/** Drags one finger down from `y` by `distance` px and lets go. */
async function pullDown(page: Page, y: number, distance: number) {
  const touch = await finger(page, 190, y);
  await touch.drag(0, distance);
  await touch.lift();
}

/** Holds back the server's answer for `path` until `answer()` is called (the rest of the mock answers as usual). */
async function holdAnswer(page: Page, path: string) {
  let answer = () => {};
  const answered = new Promise<void>((done) => (answer = done));
  await page.route((url) => url.pathname === path, async (route) => {
    await answered;
    await route.fallback();
  });
  return answer;
}

/** How far the screen has moved down from where it sits at rest. */
const moved = async (page: Page, rest: number) => Math.round((await page.locator('.pull-refresh-page').boundingBox())!.y - rest);
const restingTop = async (page: Page) => (await page.locator('.pull-refresh-page').boundingBox())!.y;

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

  for (const phone of [{name: 'iPhone', width: 390, height: 844}, {name: 'Android', width: 412, height: 915}]) {
    test(`on ${phone.name} width, pulling moves the screen down, letting go holds the space open while it loads, then it slides back`, async ({page}) => {
      await page.setViewportSize(phone);
      await mockApi(page, {role: 'member'});
      await page.goto('/progress');
      await expect(page.getByRole('heading', {level: 1})).toBeVisible();
      await page.waitForLoadState('networkidle');
      const rest = await restingTop(page);
      const answer = await holdAnswer(page, '/api/me/progress');
      const refresh = page.locator('.pull-refresh');

      // The screen follows the finger, resisting: 220 px of finger moves it about 84 px, and the mark shows above it.
      const touch = await finger(page, phone.width / 2, 200);
      await touch.drag(0, 220);
      expect(await moved(page, rest)).toBeGreaterThan(72);
      expect(await moved(page, rest)).toBeLessThan(110);
      await expect(refresh).toHaveClass(/ready/);
      await expect(page.locator('.pull-refresh-badge')).toBeInViewport();

      // Let go: the space stays open (72 px) with the spinner for as long as the screen is loading.
      const asked = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/me/progress');
      await touch.lift();
      await asked;
      await expect(refresh).toHaveClass(/refreshing/);
      await expect.poll(() => moved(page, rest)).toBe(72);
      await page.waitForTimeout(600);
      await expect(refresh).toHaveClass(/refreshing/);
      expect(await moved(page, rest)).toBe(72);

      // The answer arrives: the screen slides back and nothing stays moved.
      answer();
      await expect(refresh).not.toHaveClass(/refreshing/);
      await expect.poll(() => moved(page, rest)).toBe(0);
      await expect(page.locator('.pull-refresh-page')).toHaveCSS('transform', 'none');
    });
  }

  test('Events and Group load again with a pull too', async ({page}) => {
    await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}});
    for (const path of ['/events', '/group']) {
      await page.goto(path);
      await expect(page.getByRole('heading', {level: 1})).toBeVisible();
      await page.waitForLoadState('networkidle');
      await pullDown(page, 200, 220);
      await expect(page.locator('.pull-refresh')).toHaveClass(/refreshing/);
      await expect(page.locator('.pull-refresh')).not.toHaveClass(/refreshing/);
    }
  });

  test('a short pull, a sideways swipe, a pull below the top, or one in a sheet, does nothing', async ({page}) => {
    await mockApi(page, {role: 'member'});
    await page.goto('/progress');
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await page.waitForLoadState('networkidle');
    const rest = await restingTop(page);
    let asked = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/me/progress') asked++;
    });

    // Short: the screen gives a little, then goes back.
    const touch = await finger(page, 190, 200);
    await touch.drag(0, 60);
    expect(await moved(page, rest)).toBeGreaterThan(0);
    await touch.lift();
    await expect.poll(() => moved(page, rest)).toBe(0);

    // Sideways, mostly: not a pull.
    const swipe = await finger(page, 300, 200);
    await swipe.drag(-200, 60);
    expect(await moved(page, rest)).toBe(0);
    await swipe.lift();

    // Below the top of the page: the page scrolls, it isn't pulled.
    await tall(page);
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300);
    await pullDown(page, 200, 220);
    await page.evaluate(() => window.scrollTo(0, 0));

    // In a sheet.
    await page.getByRole('button', {name: /^Gladiator Dash: /}).click();
    const sheet = page.getByRole('dialog', {name: 'Gladiator Dash'});
    await expect(sheet).toBeVisible();
    await pullDown(page, 600, 220);
    await page.waitForTimeout(500);
    expect(asked).toBe(0);
    await expect(page.locator('.pull-refresh')).not.toHaveClass(/refreshing/);
  });

  test('with reduced motion the screen stays still and the mark and spinner show over it', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await mockApi(page, {role: 'member'});
    await page.goto('/progress');
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await page.waitForLoadState('networkidle');
    const rest = await restingTop(page);
    const answer = await holdAnswer(page, '/api/me/progress');

    const touch = await finger(page, 190, 200);
    await touch.drag(0, 220);
    expect(await moved(page, rest)).toBe(0);
    await touch.lift();
    await expect(page.locator('.pull-refresh')).toHaveClass(/refreshing/);
    await expect(page.locator('.pull-refresh-badge')).toBeInViewport();
    expect(await moved(page, rest)).toBe(0);
    answer();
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
