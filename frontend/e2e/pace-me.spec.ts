import {test, expect, type Page, type Request} from '@playwright/test';

const pace = (status: string, extra: Record<string, unknown> = {}) =>
  ({status, expectedByToday: 4.2, perWeekToCatchUp: 0.8, daysLeft: 33, dueOn: '2026-12-13', ...extra});

const progressWithPace = {
  semester: {startsOn: '2026-08-24', endsOn: '2026-12-13'},
  categories: {
    Service: {earned: 2, required: 6, remaining: 4, pace: pace('AT_RISK')},
    Brotherhood: {earned: 3, required: 3, remaining: 0, pace: pace('COMPLETE')},
    Leadership: {earned: 3, required: 4, remaining: 1, pace: pace('ON_TRACK', {expectedByToday: 2.8})},
  },
};

const progressNoDates = {
  semester: {startsOn: null, endsOn: null},
  categories: {
    Service: {earned: 4, required: 6, remaining: 2, pace: {status: 'NO_DATES', expectedByToday: 0, perWeekToCatchUp: 0, daysLeft: 0, dueOn: null}},
    Brotherhood: {earned: 3, required: 3, remaining: 0, pace: {status: 'NO_DATES', expectedByToday: 0, perWeekToCatchUp: 0, daysLeft: 0, dueOn: null}},
    Leadership: {earned: 2, required: 4, remaining: 2, pace: {status: 'NO_DATES', expectedByToday: 0, perWeekToCatchUp: 0, daysLeft: 0, dueOn: null}},
  },
};

async function mock(page: Page, opts: {role?: string; progress?: unknown; semesterDates?: boolean; posts?: Request[]} = {}) {
  await page.route('**/logout', route => { opts.posts?.push(route.request()); return route.fulfill({json: {}}); });
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST') {
      opts.posts?.push(request);
      return route.fulfill({json: {status: 'OK'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex Member', role: opts.role ?? 'member'} :
      path === '/api/me/profile' ? {id: 'm', display_name: 'Alex Member', displayName: 'Alex Member', email: 'alex@example.com', role: opts.role ?? 'member', major: null, cc_year: null, grad_month: null, grad_year: null, birthday_month: null, birthday_day: null, phone: null, phone_visible: false, has_photo: false, socials: {}, self: true} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall 2026', starts_on: opts.semesterDates ? '2026-08-24' : null, ends_on: opts.semesterDates ? '2026-12-13' : null}] :
      path === '/api/me/progress' ? (opts.progress ?? progressWithPace) :
      path === '/api/me/attendance' ? [{revoked: false}, {revoked: false}, {revoked: true}] :
      path.endsWith('/access') ? {manager: true} :
      path === '/api/officer/members' ? [
        {id: 'a', display_name: 'Ahead Andy', email: 'a@example.com', active: true, service: 6, brotherhood: 3, leadership: 4, service_pace: 'COMPLETE', brotherhood_pace: 'COMPLETE', leadership_pace: 'COMPLETE'},
        {id: 'b', display_name: 'Behind Ben', email: 'b@example.com', active: true, service: 3, brotherhood: 2, leadership: 3, service_pace: 'BEHIND', brotherhood_pace: 'ON_TRACK', leadership_pace: 'ON_TRACK'},
        {id: 'c', display_name: 'Risky Ray', email: 'c@example.com', active: true, service: 1, brotherhood: 0, leadership: 1, service_pace: 'AT_RISK', brotherhood_pace: 'AT_RISK', leadership_pace: 'BEHIND'},
      ] :
      [];
    return route.fulfill({json});
  });
}

test('progress cards show pace, a due date and how to catch up', async ({page}) => {
  await mock(page);
  await page.goto('/');
  await expect(page.getByText('Semester ends Dec 13 · 33 days left')).toBeVisible();

  const service = page.locator('.progress-card', {has: page.getByRole('heading', {name: 'Service'})});
  await expect(service.locator('.status.danger')).toHaveText('At risk');
  await expect(service).toContainText('about 4.2 points expected by today');
  await expect(service).toContainText('About 0.8 points a week catches you up (33 days left)');
  await expect(service.locator('.pace-tick')).toHaveCount(1);

  const leadership = page.locator('.progress-card', {has: page.getByRole('heading', {name: 'Leadership'})});
  await expect(leadership.locator('.status.success')).toHaveText('On track');
  await expect(leadership).toContainText('Due Dec 13, 33 days left');

  const brotherhood = page.locator('.progress-card', {has: page.getByRole('heading', {name: 'Brotherhood'})});
  await expect(brotherhood.locator('.status.success')).toContainText('Complete');
  await expect(brotherhood.locator('.pace-tick')).toHaveCount(0);
  await page.screenshot({path: `test-results/pace-progress-${test.info().project.name}.png`, fullPage: true});
});

test('without semester dates the cards keep plain totals', async ({page}) => {
  await mock(page, {progress: progressNoDates});
  await page.goto('/');
  await expect(page.getByText('2 more points needed')).toHaveCount(2);
  await expect(page.locator('.progress-card .status.danger, .progress-card .status.warning')).toHaveCount(0);
  await expect(page.getByText(/Semester ends/)).toHaveCount(0);
});

test('officers filter by pace and set missing semester dates', async ({page}) => {
  const posts: Request[] = [];
  await mock(page, {role: 'officer', posts});
  page.on('dialog', d => d.accept());
  await page.goto('/');
  await page.getByRole('link',{name:'Officer Portal', exact: true}).click();

  const dates = page.getByRole('region', {name: 'Semester dates'});
  await expect(dates).toContainText('Fall 2026 has no start and end dates');
  await dates.getByLabel('Starts').fill('2026-08-24');
  await dates.getByLabel('Ends').fill('2026-12-13');
  await dates.getByRole('button', {name: 'Save semester dates'}).click();
  await expect.poll(() => posts.find(p => p.url().endsWith('/api/officer/semesters/s/dates'))?.postDataJSON())
    .toEqual({startsOn: '2026-08-24', endsOn: '2026-12-13'});

  await page.getByRole('link',{name:'Member points'}).click();
  await expect(page.getByRole('row')).toHaveCount(4);
  await page.getByLabel('Missing requirement').selectOption('at-risk');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('row', {name: /Risky Ray/})).toContainText('At risk');
  await page.getByLabel('Missing requirement').selectOption('behind');
  await expect(page.getByRole('row')).toHaveCount(3);
});

test('Me tab shows profile, semester, install status and appearance', async ({page}) => {
  const posts: Request[] = [];
  await mock(page, {posts});
  await page.goto('/');
  const mobile = test.info().project.name === 'mobile';
  if (mobile) {
    // Header controls moved into Me on phones.
    await expect(page.getByRole('button', {name: 'Dark mode', exact: true})).toBeHidden();
    await expect(page.getByRole('button', {name: 'Sign out'})).toBeHidden();
  }
  await page.locator('.tabbar a[href="/me"]:visible, .account-link:visible').first().click();

  await expect(page.getByRole('heading', {name: 'Alex Member'})).toBeVisible();
  await expect(page.getByText('alex@example.com')).toBeVisible();
  await expect(page.getByRole('region', {name: 'Profile'}).locator('.avatar')).toHaveText('AM');
  await expect(page.locator('.role-chips')).toContainText('Leadership Officer');

  const semester = page.getByRole('region', {name: 'Fall 2026'});
  await expect(semester.getByRole('listitem').filter({hasText: 'Service'})).toContainText('At risk');
  await expect(semester.getByRole('listitem').filter({hasText: 'Events attended'})).toContainText('2');

  // App and Appearance live under Settings, folded (mobile-ux-plan item 11).
  await page.getByRole('region', {name: 'Settings'}).locator('summary').click();
  const app = page.getByRole('group', {name: 'App'});
  await expect(app).toContainText(mobile ? 'Add to Home Screen' : 'Open this site on your phone');

  await app.getByRole('radio', {name: 'Dark'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(app.getByRole('radio', {name: 'Dark'})).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(400); // let the theme color transition settle for the screenshot
  await page.screenshot({path: `test-results/me-dark-${test.info().project.name}.png`, fullPage: true});
  await page.emulateMedia({colorScheme: 'light'});
  await app.getByRole('radio', {name: 'System'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({colorScheme: 'dark'});
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.getByRole('region', {name: 'Account'}).getByRole('button', {name: 'Sign out'}).click();
  await expect.poll(() => posts.some(p => p.url().endsWith('/logout'))).toBe(true);
});
