import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function fixture(page: Page, role = 'officer') {
  let granted = false;
  const writes: unknown[] = [];
  const auditQueries: URLSearchParams[] = [];
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    let data: unknown = [];
    if (url.pathname === '/api/me') data = {id: 'o', displayName: 'Alex Officer', role};
    if (url.pathname === '/api/semesters') data = [{id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'}];
    if (url.pathname === '/api/csrf') data = {headerName: 'X-CSRF-TOKEN', token: 't'};
    if (url.pathname === '/api/officer/roles') data = [
      {id: 'o', display_name: 'Alex Officer', role: 'officer', active: true, leadership: false},
      {id: 'm', display_name: 'Ben Member', role: granted ? 'officer' : 'member', active: true, leadership: false},
    ];
    if (url.pathname === '/api/officer/positions') data = [{key: 'admin', title: 'Admin'}, {key: 'president', title: 'President'}, {key: 'service', title: 'Service'}];
    if (url.pathname === '/api/officer/positions/m') {
      writes.push(route.request().postDataJSON()); granted = true; data = {changed: true};
    }
    if (url.pathname === '/api/officer/audit') {
      auditQueries.push(url.searchParams);
      const second = url.searchParams.get('page') === '1';
      data = {rows: [{id: second ? 'a2' : 'a1', source: 'general', action: 'OFFICER_GRANTED',
        detail: second ? 'Earlier appointment' : 'Ben granted officer access.', created_at: '2026-11-10T18:00:00Z',
        officer_name: 'Alex Officer', member_name: 'Ben Member'}], total: 26, size: 25,
        page: second ? 1 : 0, actions: ['OFFICER_GRANTED']};
    }
    if (url.pathname === '/api/officer/dashboard') data = {
      atRisk: [{id: 'm', display_name: 'Ben Member', unexcused: 2}], pendingAbsences: 3, pendingRequests: 2, pendingJoins: 1,
      upcoming: [{id: 'e', title: 'Chapter meeting', opens_at: '2026-11-17T18:00:00Z', location: 'MSC'}],
      lastEvent: {id: 'last', title: 'Service day', attended: 83},
    };
    if (url.pathname === '/api/officer/storage') data = {databaseBytes: 104857600, limitBytes: 1073741824, percentUsed: 10,
      photoBytes: 52428800, retentionDays: 0, photos: {Proof: {count: 10, bytes: 52428800}}};
    await route.fulfill({json: data});
  });
  return {writes, auditQueries};
}

test('positions make officers: the only officer keeps theirs, and a member gets one', async ({page}) => {
  const {writes} = await fixture(page);
  await page.goto('/officer/roles');
  await expect(page.getByRole('button', {name: /Grant officer|Revoke officer|Grant leadership|Revoke leadership/})).toHaveCount(0);

  // Alex is the only officer and has no position (from before positions): no way to remove them.
  await page.getByRole('row').or(page.getByRole('listitem')).filter({hasText: 'Alex Officer'}).getByRole('button', {name: 'Edit positions'}).click();
  const own = page.getByRole('dialog', {name: 'Positions for Alex Officer'});
  await expect(own).toContainText('from before positions existed');
  await expect(own).toContainText('They are the only officer');
  await expect(own.getByRole('button', {name: 'Remove officer access'})).toHaveCount(0);
  await own.getByRole('button', {name: 'Cancel'}).click();
  expect(writes).toHaveLength(0);

  await page.getByRole('row').or(page.getByRole('listitem')).filter({hasText: 'Ben Member'}).getByRole('button', {name: 'Edit positions'}).click();
  const sheet = page.getByRole('dialog', {name: 'Positions for Ben Member'});
  await expect(sheet).toContainText('Giving any position makes them an officer.');
  await sheet.getByLabel('Service').check();
  await sheet.getByRole('button', {name: 'Save positions'}).click();
  await expect(page.getByText('Positions saved', {exact: true})).toBeVisible();
  expect(writes).toEqual([{position: 'service', hold: true}]);
});

test('audit pagination and filters request the selected officer member type and dates', async ({page}) => {
  const {auditQueries} = await fixture(page);
  await page.goto('/officer/audit');
  await expect(page.getByText('Ben granted officer access.')).toBeVisible();
  await page.getByRole('button', {name: 'Next page'}).click();
  await expect(page.getByText('Earlier appointment')).toBeVisible();
  await page.getByLabel('Member', {exact: true}).selectOption('m');
  await expect(page.getByText('Page 1 · 26 records')).toBeVisible();
  await page.getByLabel('Acting officer', {exact: true}).selectOption('o');
  await page.getByLabel('Action type').selectOption('OFFICER_GRANTED');
  await page.getByLabel('From', {exact: true}).fill('2026-11-01');
  await page.getByLabel('Through', {exact: true}).fill('2026-11-10');
  await expect.poll(() => auditQueries.at(-1)?.get('to')).toBe('2026-11-10');
  expect(Object.fromEntries(auditQueries.at(-1)!)).toMatchObject({memberId: 'm', officerId: 'o', action: 'OFFICER_GRANTED', from: '2026-11-01', to: '2026-11-10', page: '0'});
});

test('position errors remain visible and do not report success', async ({page}) => {
  await fixture(page);
  await page.route('**/api/officer/positions/m', r => r.fulfill({status: 409, json: {message: 'Keep at least one officer. Give someone else a position first.'}}));
  await page.goto('/officer/roles');
  await page.getByRole('row').or(page.getByRole('listitem')).filter({hasText: 'Ben Member'}).getByRole('button', {name: 'Edit positions'}).click();
  const sheet = page.getByRole('dialog', {name: 'Positions for Ben Member'});
  await sheet.getByLabel('Service').check();
  await sheet.getByRole('button', {name: 'Save positions'}).click();
  await expect(sheet.getByRole('alert')).toContainText('Keep at least one officer.');
  await expect(page.getByText('Positions saved', {exact: true})).toHaveCount(0);
});

for (const theme of ['light', 'dark']) {
  test(`officer tools fit the screen and pass accessibility (${theme})`, async ({page}, info) => {
    await page.addInitScript(value => localStorage.setItem('theme', value), theme);
    await fixture(page);
    for (const [path, heading] of [['dashboard', 'Decisions waiting'], ['roles', 'Positions and access'], ['audit', 'Audit history']]) {
      await page.goto(`/officer/${path}`);
      await expect(page.getByRole('heading', {name: heading, exact: true})).toBeVisible();
      if (path === 'dashboard') await expect(page.getByText('83 valid attendees', {exact: false})).toBeVisible();
      if (path === 'roles') await expect(page.getByRole('button', {name: 'Edit positions'}).first()).toBeVisible();
      if (path === 'audit') await expect(page.getByText('Ben granted officer access.')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect((await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
      await page.screenshot({path: info.outputPath(`${path}-${theme}.png`), fullPage: true});
    }
  });
}

test('member deep links never fetch officer tools', async ({page}) => {
  await fixture(page, 'member');
  const requests: string[] = [];
  page.on('request', r => { if (r.url().includes('/api/officer/')) requests.push(r.url()); });
  await page.goto('/officer/roles');
  await expect(page.getByRole('heading', {name: 'Positions and access', exact: true})).toHaveCount(0);
  expect(requests).toEqual([]);
});

test('unavailable storage data does not take down the officer dashboard', async ({page}) => {
  await fixture(page);
  await page.route('**/api/officer/storage', route => route.fulfill({json: []}));
  await page.goto('/officer/dashboard');
  await expect(page.getByRole('heading', {name: 'Decisions waiting'})).toBeVisible();
  await expect(page.getByText('Storage information is unavailable. Refresh to try again.')).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Something went wrong'})).toHaveCount(0);
});
