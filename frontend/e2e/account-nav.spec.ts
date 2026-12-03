import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const profile = {id: 'm', display_name: 'Alex', preferred_name: 'Alex', email: 'alex@example.com', role: 'member', self: true, bio: null,
  status_kind: null, status_text: null, personal_email: null, school_work_email: null, major: 'Kinesiology', cc_year: 26, grad_month: 5,
  grad_year: 2028, birthday_month: null, birthday_day: null, phone: null, phone_visible: false, has_photo: false, photo_revision: null, socials: {}};

async function open(page: Page, overrides: Record<string, unknown> = {}) {
  await mockApi(page, {role: 'member', overrides: {'/api/me/profile': profile, '/api/leadership/s/access': {manager: false}, ...overrides}});
}

const desktop = (name: string) => test.info().project.name === 'desktop' || test.skip(true, name);
const phone = (name: string) => test.info().project.name === 'mobile' || test.skip(true, name);

test('desktop: the account control opens Me, and sign out is its own button', async ({page}) => {
  desktop('desktop sidebar');
  await page.setViewportSize({width: 1440, height: 900});
  await open(page);
  await page.goto('/progress');
  const sidebar = page.locator('aside.sidebar');
  await expect(sidebar.getByRole('navigation', {name: 'Main navigation'}).getByRole('link', {name: 'Me', exact: true})).toHaveCount(0);
  const account = sidebar.getByRole('link', {name: /Alex.*Member account · Me/});
  await expect(account).toBeVisible();
  await expect(sidebar.getByRole('button', {name: 'Sign out'})).toBeVisible();
  await account.click();
  await expect(page).toHaveURL(/\/me$/);
  await expect(account).toHaveAttribute('aria-current', 'page');
  await page.screenshot({path: 'test-results/nav-desktop-1440.png'});
});

test('desktop: the sidebar closes and reopens, keeps focus, remembers, and Me stays one click away', async ({page}) => {
  desktop('desktop sidebar');
  await page.setViewportSize({width: 1440, height: 900});
  await open(page);
  await page.goto('/progress');
  await page.getByRole('button', {name: 'Close sidebar'}).click();
  await expect(page.locator('aside.sidebar')).toBeHidden();
  await expect(page.getByRole('button', {name: 'Open navigation'})).toBeFocused();
  await expect(page.getByRole('link', {name: 'Me: Alex'})).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.screenshot({path: 'test-results/nav-desktop-closed.png'});

  await page.reload();
  await expect(page.locator('aside.sidebar')).toBeHidden();
  await page.getByRole('link', {name: 'Me: Alex'}).click();
  await expect(page).toHaveURL(/\/me$/);

  await page.getByRole('button', {name: 'Open navigation'}).click();
  await expect(page.locator('aside.sidebar')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Close sidebar'})).toBeFocused();
  await expect(page.getByRole('button', {name: 'Open navigation'})).toHaveCount(0);
});

test('tablet width keeps the desktop sidebar with the account control', async ({page}) => {
  desktop('tablet layout');
  await page.setViewportSize({width: 768, height: 1024});
  await open(page);
  await page.goto('/progress');
  await expect(page.locator('aside.sidebar').getByRole('link', {name: /Member account · Me/})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Me: Alex'})).toBeHidden();
  await expectNoSidewaysScroll(page);
});

for (const width of [390, 320]) {
  test(`phone ${width} px: the picture in the sticky header opens Me from anywhere, in one tap`, async ({page}) => {
    phone('phone header');
    await page.setViewportSize({width, height: 760});
    await open(page);
    await page.goto('/progress');
    await page.getByRole('heading', {name: /Keep showing up/}).waitFor();
    // Content keeps arriving after the heading, so scroll until the page is long enough.
    await expect.poll(() => page.evaluate(() => (window.scrollTo(0, 2500), window.scrollY))).toBeGreaterThan(300);
    const me = page.getByRole('link', {name: 'Me: Alex'});
    await expect(me).toBeInViewport();
    const box = (await me.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeLessThan(40);
    await expect(page.getByRole('button', {name: /Notifications/})).toBeInViewport();
    // Scrolling down fades the bar to the photo and the logo (Phase 1); the semester picker is hidden, not just
    // transparent, so focus can't land on it (Phase 2). Scrolling up brings it back.
    // Layout shifts while content loads can read as a small scroll up, so keep scrolling down until it fades.
    await expect.poll(async () => {
      await page.evaluate(() => window.scrollTo(0, 150));
      await page.waitForTimeout(50);
      await page.evaluate(() => window.scrollBy(0, 200));
      await page.waitForTimeout(100);
      return page.evaluate(() => document.documentElement.dataset.topbar);
    }).toBe('faded');
    await expect(page.getByRole('combobox', {name: 'Semester'})).toBeHidden();
    await page.evaluate(() => window.scrollBy(0, -100));
    await expect(page.getByRole('combobox', {name: 'Semester'})).toBeInViewport();
    await expectNoSidewaysScroll(page);
    await page.screenshot({path: `test-results/nav-phone-${width}.png`});
    await me.click();
    await expect(page).toHaveURL(/\/me$/);
  });
}

test('phone: the header never covers the field you are typing in', async ({page}) => {
  phone('phone header');
  await page.setViewportSize({width: 390, height: 700});
  await open(page);
  await page.goto('/me?edit=1');
  const header = await page.locator('aside.sidebar').boundingBox();
  for (const label of ['Major', 'Personal email', 'Instagram']) {
    const field = page.getByRole('form', {name: 'Edit profile'}).getByLabel(label);
    await field.focus();
    await page.keyboard.type('a');
    const box = (await field.boundingBox())!;
    expect(box.y, label).toBeGreaterThanOrEqual(header!.y + header!.height - 1);
  }
});

test('a long name is shortened in the chrome but whole on Me, and initials show until there is a photo', async ({page}) => {
  const long = 'Alexander Maximilian Montgomery-Fitzgerald the Third';
  await page.setViewportSize({width: test.info().project.name === 'mobile' ? 320 : 1280, height: 800});
  await open(page, {'/api/me/profile': {...profile, display_name: long, preferred_name: long}});
  await page.goto('/me');
  await expect(page.getByRole('heading', {name: long})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Me: ' + long}).or(page.locator('.account-link')).first()).toContainText('AT');
  await expectNoSidewaysScroll(page);
});

test('a new photo shows in the header as soon as it is saved', async ({page}) => {
  let current = {...profile, has_photo: true, photo_revision: 'one'};
  await open(page);
  await page.route('**/api/me/profile', (route) => route.fulfill({json: current}));
  await page.route('**/api/me/profile/photo', (route) => {
    current = {...current, photo_revision: 'two'};
    return route.fulfill({json: {status: 'SAVED'}});
  });
  await page.goto('/me');
  const chrome = page.locator('.account-avatar:visible img, .account-link:visible img').first();
  await expect(chrome).toHaveAttribute('src', /v=one/);
  await page.getByRole('button', {name: 'Edit profile'}).click();
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 200;
    c.height = 200;
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByText('Change photo').setInputFiles({name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')});
  await page.getByRole('dialog', {name: 'Crop your photo'}).getByRole('button', {name: 'Save photo'}).click();
  await expect(chrome).toHaveAttribute('src', /v=two/);
});
