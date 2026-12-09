import {test, expect} from '@playwright/test';

/**
 * docs/mobile-ux-plan.md item 12: once the app has been opened, reopening it never shows a blank screen or a browser
 * error page, even when the server can't answer (asleep on the free host, or no signal). And the service worker never
 * keeps member data.
 */
test('a reopened app draws itself without the server, and nothing from /api is kept', async ({page, context}) => {
  await page.goto('/progress');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // the worker now controls the page and has saved the shell and its files
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.goto('/events');
  await expect(page).toHaveTitle('One Army Points');
  // The app itself is running: its own sign-in or offline screens, never the browser's "no internet" page.
  await expect(page.locator('#root > *').first()).toBeVisible();
  await context.setOffline(false);

  const kept = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
    return urls;
  });
  expect(kept).toContain('/');
  expect(kept.some((p) => p.startsWith('/assets/'))).toBe(true);
  expect(kept.filter((p) => /^\/(api|oauth2|login|logout|sign-in)/.test(p))).toEqual([]);
});

test('a reopened app answers from its saved page at once while a sleeping server wakes', async ({page, context}) => {
  await page.goto('/progress');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  // The server takes 10 seconds to answer a page (asleep on the free host); the API never answers.
  await context.route(/\/(events|progress)$/, async (route) => { await new Promise((r) => setTimeout(r, 10_000)); await route.continue().catch(() => {}); });
  await context.route('**/api/**', () => { /* asleep */ });
  const started = Date.now();
  await page.goto('/events', {waitUntil: 'domcontentloaded'});
  expect(Date.now() - started).toBeLessThan(2_000);
  // The launch screen is up and still explains a slow start.
  await expect(page.locator('#launch')).toBeVisible();
  await expect(page.locator('#launch .launch-note')).toContainText('Waking up the server', {timeout: 8_000});
});
