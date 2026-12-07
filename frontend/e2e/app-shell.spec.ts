import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';

const progress = {categories: {
  Service: {earned: 4, required: 6, remaining: 2},
  Brotherhood: {earned: 3, required: 3, remaining: 0},
  Leadership: {earned: 2, required: 4, remaining: 2},
}};

async function signedIn(page: Page, role = 'member') {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex', role} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall 2026'}] :
      path.endsWith('/progress') ? progress :
      path.endsWith('/access') ? {manager: false} :
      path.endsWith('/my-group') || path === '/api/group/s' ? {assigned: false, memberId: 'm'} :
      [];
    return route.fulfill({json});
  });
}

test('phones get a bottom tab bar; desktop keeps the sidebar', async ({page}) => {
  const mobile = test.info().project.name === 'mobile';
  await signedIn(page, 'officer');
  await page.goto('/');
  const tabbar = page.getByRole('navigation', {name: 'App sections'});
  const sidebarNav = page.getByRole('navigation', {name: 'Main navigation'});

  if (!mobile) {
    await expect(tabbar).toBeHidden();
    await expect(sidebarNav).toBeVisible();
    return;
  }
  await expect(sidebarNav).toBeHidden();
  await expect(tabbar).toBeVisible();
  await expect(tabbar.getByRole('link')).toHaveCount(5); // Progress, Attendance, Group, Officer, Me
  await expect(tabbar.getByRole('link',{name:'My progress'})).toHaveAttribute('aria-current', 'page');

  // Pinned to the bottom edge of the screen.
  const box = (await tabbar.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(Math.round(box.y + box.height)).toBe(viewport.height);

  await tabbar.getByRole('link',{name:'My Group'}).click();
  await expect(page.getByRole('heading', {name: 'My Group', level: 1})).toBeVisible();
  await expect(tabbar.getByRole('link',{name:'My Group'})).toHaveAttribute('aria-current', 'page');

  // The last content can scroll clear of the tab bar.
  const padding = await page.locator('.main').evaluate(el => parseFloat(getComputedStyle(el).paddingBottom));
  expect(padding).toBeGreaterThanOrEqual(box.height);
  await page.screenshot({path: `test-results/tabbar-${test.info().project.name}.png`});
});

test('iPhone shows Add to Home Screen steps and remembers dismissal', async ({page}) => {
  test.skip(test.info().project.name !== 'mobile', 'iPhone user agent only');
  await signedIn(page);
  await page.addInitScript(() => { try { localStorage.setItem('first-opened', '2026-01-01'); } catch { /* ignore */ } }); // a later visit
  await page.goto('/');
  const hint = page.getByRole('region', {name: 'Install the app'});
  await expect(hint).toContainText('Add to Home Screen');
  await expect(hint.getByRole('button', {name: 'Install', exact: true})).toHaveCount(0);
  await page.screenshot({path: 'test-results/install-hint-mobile.png'});

  await hint.getByRole('button', {name: 'Dismiss install suggestion'}).click();
  await expect(hint).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Install the app'})).toHaveCount(0);
});

test('installed app never shows the suggestion', async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', {value: true}));
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Install the app'})).toHaveCount(0);
});

test('Chrome install prompt becomes a one-tap Install button', async ({page}) => {
  test.skip(test.info().project.name !== 'desktop', 'non-iOS browser');
  await signedIn(page);
  await page.addInitScript(() => { try { localStorage.setItem('first-opened', '2026-01-01'); } catch { /* ignore */ } }); // a later visit
  await page.goto('/');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Install the app'})).toHaveCount(0);

  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', {cancelable: true}) as Event & Record<string, unknown>;
    e.prompt = async () => { (window as unknown as {prompted: boolean}).prompted = true; };
    e.userChoice = Promise.resolve({outcome: 'accepted'});
    window.dispatchEvent(e);
  });
  const hint = page.getByRole('region', {name: 'Install the app'});
  await hint.getByRole('button', {name: 'Install', exact: true}).click();
  expect(await page.evaluate(() => (window as unknown as {prompted: boolean}).prompted)).toBe(true);
  await expect(hint).toHaveCount(0);
});

test('web app manifest and icons are served', async ({page}) => {
  const manifest = await (await page.request.get('/manifest.json')).json();
  expect(manifest).toMatchObject({name: 'One Army Points', display: 'standalone', start_url: '/', theme_color: '#070552'});
  for (const icon of manifest.icons) {
    const res = await page.request.get(icon.src);
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()['content-type']).toContain('image/png');
  }
  await page.goto('/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.json');
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
});

test('a slow server shows the app outline, then says why it is slow', async ({page}) => {
  // docs/mobile-ux-plan.md item 12: on the free host the first request after a quiet stretch can take a minute.
  await mockApi(page, {role: 'member'});
  await page.route('**/api/me', async (route) => { await new Promise((r) => setTimeout(r, 6000)); await route.fallback(); });
  await page.goto('/progress');
  await expect(page.locator('.starting-outline')).toBeVisible();
  await expect(page.getByText('Waking up the server.')).toBeVisible({timeout: 8000});
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible({timeout: 10000});
});

test('the install suggestion waits until a later visit', async ({page}) => {
  // docs/mobile-ux-plan.md item 14: show value first; ask only once someone has come back.
  test.skip(test.info().project.name !== 'mobile', 'iPhone user agent only');
  await signedIn(page);
  await page.goto('/');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Install the app'})).toHaveCount(0);
  await page.reload(); // the same day is still the first visit
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Install the app'})).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('first-opened', '2026-01-01'));
  await page.reload();
  await expect(page.getByRole('region', {name: 'Install the app'})).toContainText('Add to Home Screen');
});
