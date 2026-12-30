import {test, expect, type BrowserContext, type Page} from '@playwright/test';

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

// T48: a check-in link opened with no signal, from a cold start.
const REMEMBERED = {key: 'oa-remembered-member', value: JSON.stringify({id: 'm', name: 'Alex Member'})};

/** Opens the app once and waits until the worker has saved the page, as on a phone that opened the app one time. */
async function openedOnce(page: Page) {
  await page.goto('/progress');
  await page.evaluate(({key, value}) => localStorage.setItem(key, value), REMEMBERED);
  await expect.poll(() => page.evaluate(() => caches.match('/').then((saved) => !!saved))).toBe(true);
}

/** Opens a check-in link in a new tab with no network and saves the check-in. */
async function savesOffline(context: BrowserContext) {
  await context.setOffline(true);
  const cold = await context.newPage();
  await cold.goto('/check-in/t?c=ABCD2345');
  await expect(cold.getByText("You're offline.")).toBeVisible();
  await cold.getByRole('button', {name: 'Confirm my attendance'}).click();
  await expect(cold.getByText('Saved on this phone. You are NOT checked in yet.')).toBeVisible();
}

test('a check-in link opens with no signal on a phone that opened the app only once', async ({page, context}) => {
  await openedOnce(page);
  await page.close();
  await savesOffline(context);
});

test('a check-in link opens with no signal right after a new version was found', async ({page, context}) => {
  await openedOnce(page);
  await page.reload();
  // A deploy: the page names a script this phone has never downloaded.
  const script = await page.evaluate(() => new URL(document.querySelector<HTMLScriptElement>('script[src^="/assets/"]')!.src).pathname);
  const next = script.replace('.js', '-next.js');
  const code = await (await context.request.get(script)).text();
  await context.route('**' + next, (route) => route.fulfill({contentType: 'text/javascript', body: code}));
  await context.route('**/progress', async (route) => {
    const answer = await route.fetch();
    await route.fulfill({response: answer, body: (await answer.text()).replace(script, next)});
  });
  await page.reload(); // answers with the old page, and saves the new one behind it
  await expect.poll(() => page.evaluate(() => caches.match('/').then((saved) => saved!.text()))).toContain(next);
  await page.close();
  await context.unrouteAll(); // routed files would answer even offline
  await savesOffline(context);
});
