import {test, expect, type Page, type Request} from '@playwright/test';

type Handler = (path: string, method: string) => {status?: number; json: unknown} | undefined;

async function mock(page: Page, opts: {role?: string; posts?: Request[]; override?: Handler} = {}) {
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const special = opts.override?.(path, request.method());
    if (special) return route.fulfill({status: special.status ?? 200, json: special.json});
    if (request.method() === 'POST') {
      opts.posts?.push(request);
      return route.fulfill({json: {status: 'OK'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex Member', role: opts.role ?? 'officer'} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'}] :
      path === '/api/me/progress' ? {categories: {Service: {earned: 1, required: 6, remaining: 5}, Brotherhood: {earned: 0, required: 3, remaining: 3}, Leadership: {earned: 0, required: 4, remaining: 4}}} :
      path === '/api/officer/members' ? [
        {id: 'a', display_name: 'Andy', email: 'a@example.com', active: true, service: 6, brotherhood: 3, leadership: 4, unexcused: 0},
        {id: 'b', display_name: 'Ben', email: 'b@example.com', active: true, service: 2, brotherhood: 1, leadership: 1, unexcused: 2},
      ] :
      path === '/api/officer/roster' ? [{id: 'm', email: 'alex@example.com', display_name: 'Alex Member', role: 'officer', active: true}] :
      [];
    return route.fulfill({json});
  });
}

test('officers import a roster from a pasted spreadsheet after previewing it', async ({page}) => {
  const posts: Request[] = [];
  const pasted = 'Name\tEmail\nBen Hardy\tben@tamu.edu\nCole Acker\tcole@tamu.edu\nBad Line\tnope@tamu';
  await mock(page, {posts, override: (path, method) => {
    if (path !== '/api/officer/roster/import' || method !== 'POST') return undefined;
    return {json: {dryRun: true, added: 0,
      toAdd: [{line: 2, name: 'Ben Hardy', email: 'ben@tamu.edu'}, {line: 3, name: 'Cole Acker', email: 'cole@tamu.edu'}],
      alreadyOnRoster: [], problems: [{line: 4, name: 'Bad Line', email: 'nope@tamu', note: 'Not a valid email address'}]}};
  }});
  await page.goto('/');
  await page.getByRole('link',{name:'Officer Portal', exact: true}).click();
  await page.getByRole('navigation',{name:'Officer sections'}).getByRole('link',{name:'Admin'}).click();
  await page.getByRole('link',{name:'Roster', exact: true}).click();
  const panel = page.getByRole('region', {name: 'Import members'});
  await panel.getByRole('button', {name: 'Import from a spreadsheet'}).click();
  await panel.getByLabel(/Paste rows/).fill(pasted);
  await panel.getByRole('button', {name: 'Preview'}).click();
  await expect(panel).toContainText('2 to add · 0 already on the roster · 1 with problems');
  await expect(panel.getByRole('region', {name: 'Fix these lines and preview again'})).toContainText('Not a valid email address');

  await page.unroute('**/api/**');
  await mock(page, {posts, override: (path, method) => (path === '/api/officer/roster/import' && method === 'POST'
    ? {json: {dryRun: false, added: 2, toAdd: [], alreadyOnRoster: [], problems: []}} : undefined)});
  await panel.getByRole('button', {name: 'Add 2 members'}).click();
  await expect(panel.getByRole('status')).toHaveText('Added 2 members to the roster.');
});

test('officers see unexcused absences and can filter by them', async ({page}) => {
  await mock(page);
  await page.goto('/');
  await page.getByRole('link',{name:'Officer Portal', exact: true}).click();
  await page.getByRole('link',{name:'Member points'}).click();
  await expect(page.getByRole('columnheader', {name: 'Unexcused'})).toBeVisible();
  await expect(page.getByRole('row', {name: /Ben/})).toContainText('2');
  await page.getByLabel('Missing requirement').selectOption('unexcused');
  await expect(page.getByRole('row')).toHaveCount(2); // header + Ben
  await expect(page.getByRole('row', {name: /Andy/})).toHaveCount(0);
});

test('a rate-limited action shows a friendly wait message', async ({page}) => {
  await mock(page, {role: 'member', override: (path, method) => (path === '/api/me/point-requests' && method === 'POST'
    ? {status: 429, json: {code: 'RATE_LIMITED', message: 'Too many requests. Wait a minute and try again.'}} : undefined)});
  await page.goto('/attendance');
  const panel = page.getByRole('region', {name: 'Missing points?'});
  await panel.getByRole('button', {name: 'Request points'}).click();
  await panel.getByRole('radio', {name: 'Other activity'}).click();
  await panel.getByLabel('Date of the activity').fill('2026-11-08');
  await panel.getByLabel('What did you do?').fill('Food bank');
  await panel.getByRole('button', {name: 'Send for review'}).click();
  await expect(panel.getByRole('alert')).toHaveText('Too many requests. Wait a minute and try again.');
});

test('a screen that crashes shows a recovery message instead of a blank page', async ({page}) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await mock(page, {role: 'member', override: path => (path === '/api/me/progress' ? {json: {categories: null}} : undefined)});
  await page.goto('/');
  await expect(page.getByRole('heading', {name: 'Something went wrong'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Reload'})).toBeVisible();
  await expect(page.getByText('Your points and records are safe.')).toBeVisible();
});
