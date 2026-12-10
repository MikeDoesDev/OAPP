import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';
import {openMe} from './support/nav';
import {expectNoSidewaysScroll} from './support/layout';

// The public privacy notice (delivery plan T4): readable signed out, static, and linked from sign-in and Me.

const SECTIONS = ['What the app stores', 'Who can see what', 'How long it is kept', 'What we never do', 'Where it is hosted', 'Corrections and deletion'];

/** Every request the page makes: API calls (there should be none) and anything outside the app (never allowed). */
function watchRequests(page: Page, origin: string) {
  const api: string[] = [];
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol === 'data:' || url.protocol === 'blob:') return;
    if (url.origin !== origin) external.push(request.url());
    else if (url.pathname.startsWith('/api/')) api.push(url.pathname);
  });
  return {api, external};
}

async function expectNotice(page: Page) {
  await expect(page.getByRole('heading', {name: 'Privacy notice', level: 1})).toBeVisible();
  await expect(page.getByText(/^Last updated/)).toBeVisible();
  for (const name of SECTIONS) await expect(page.getByRole('heading', {name, level: 2})).toBeVisible();
}

test('/privacy opens signed out, with every section, and calls no API and nothing outside the app', async ({page, baseURL}) => {
  await mockApi(page, {signedIn: false});
  const seen = watchRequests(page, new URL(baseURL!).origin);
  await page.goto('/privacy');
  await expectNotice(page);
  await expect(page.getByRole('navigation', {name: 'On this page'}).getByRole('link')).toHaveCount(SECTIONS.length);
  // The facts that matter most to a member are on the page.
  await expect(page.getByText(/location \(GPS\).*removed/)).toBeVisible();
  await expect(page.getByText(/no third-party analytics/)).toBeVisible();
  await expect(page.getByText(/never see points/)).toBeVisible();
  await expect(page.getByRole('main').getByText('Render', {exact: true})).toBeVisible();
  await expect(page.getByRole('main').getByText('Supabase', {exact: true})).toBeVisible();
  await expect(page.getByText(/posted to the organization's Slack channel/)).toBeVisible();
  await expect(page.getByRole('link', {name: 'onearmy.president@gmail.com'})).toHaveAttribute(
    'href',
    'mailto:onearmy.president@gmail.com',
  );
  await page.waitForLoadState('networkidle');
  expect(seen.api, 'the privacy notice must not call the API').toEqual([]);
  expect(seen.external, 'no external fonts, scripts or trackers').toEqual([]);
});

test('the contents links jump to their section', async ({page}) => {
  await mockApi(page, {signedIn: false});
  await page.goto('/privacy');
  await page.getByRole('navigation', {name: 'On this page'}).getByRole('link', {name: 'Corrections and deletion'}).click();
  await expect(page).toHaveURL(/\/privacy#corrections$/);
  await expect(page.getByRole('heading', {name: 'Corrections and deletion'})).toBeInViewport();
  // A shared link to a section opens at that section.
  await page.goto('/privacy#how-long');
  await expect(page.getByRole('heading', {name: 'How long it is kept'})).toBeInViewport();
});

test('the sign-in screen links to the privacy notice, and it links back', async ({page}) => {
  await mockApi(page, {signedIn: false});
  await page.goto('/');
  await expect(page.getByRole('heading', {name: /Your attendance/})).toBeVisible();
  await page.getByRole('link', {name: 'Privacy', exact: true}).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expectNotice(page);
  await page.getByRole('link', {name: 'One Army Points'}).click();
  await expect(page.getByRole('heading', {name: /Your attendance/})).toBeVisible();
});

test('Me → Account links to the privacy notice', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await openMe(page);
  const account = page.getByRole('region', {name: 'Account'});
  await account.getByRole('link', {name: 'Privacy', exact: true}).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expectNotice(page);
});

test('the privacy notice reads in dark mode and fits at 200% text on a phone', async ({page}) => {
  await page.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); } catch { /* ignore */ } });
  await page.setViewportSize({width: 188, height: 406});
  await mockApi(page, {signedIn: false});
  await page.goto('/privacy');
  await expectNotice(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expectNoSidewaysScroll(page);
});
