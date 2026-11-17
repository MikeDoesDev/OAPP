import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

test('the Admin gives a member positions, which come with officer access', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    onWrite: (path, body) => {
      writes.push({path, body});
      return {changed: true};
    },
  });
  await page.goto('/officer/roles');
  const table = page.getByRole('table', {name: 'Positions and access'}).or(page.getByRole('list', {name: 'Positions and access'}));
  const carlos = table.getByRole('row').or(table.getByRole('listitem')).filter({hasText: 'Carlos Reyes'});
  await expect(carlos).toContainText('President');
  await expectNoSidewaysScroll(page);

  // Admins keep officer access; nobody can revoke it from here.
  const alex = table.getByRole('row').or(table.getByRole('listitem')).filter({hasText: 'Alex Member'});
  await expect(alex.getByRole('button', {name: 'Revoke officer'})).toBeDisabled();

  const ben = table.getByRole('row').or(table.getByRole('listitem')).filter({hasText: 'Ben Hardy'});
  await ben.getByRole('button', {name: 'Edit positions'}).click();
  const sheet = page.getByRole('dialog', {name: 'Positions for Ben Hardy'});
  await expect(sheet).toContainText('Giving any position also gives officer access.');
  await sheet.getByLabel('Treasurer').check();
  await sheet.getByLabel('Service', {exact: true}).check();
  await sheet.getByRole('button', {name: 'Save positions'}).click();
  await expect.poll(() => writes.filter((w) => w.path === '/api/officer/positions/x0').map((w) => w.body)).toEqual([
    {position: 'treasurer', hold: true},
    {position: 'service', hold: true},
  ]);
  await expect(sheet).toBeHidden();
});

test('another Admin can’t be removed from the positions form', async ({page}) => {
  await mockApi(page, {
    overrides: {
      '/api/officer/roles': [
        {id: 'm', display_name: 'Alex Member', role: 'officer', active: true, leadership: false, positions: ['admin']},
        {id: 'x1', display_name: 'Carlos Reyes', role: 'officer', active: true, leadership: false, positions: ['admin', 'president']},
      ],
    },
  });
  await page.goto('/officer/roles');
  await page.getByRole('row').or(page.getByRole('listitem')).filter({hasText: 'Carlos Reyes'}).getByRole('button', {name: 'Edit positions'}).click();
  const sheet = page.getByRole('dialog', {name: 'Positions for Carlos Reyes'});
  await expect(sheet.getByLabel(/^Admin/)).toBeDisabled();
  await expect(sheet).toContainText('Only they can step down from Admin.');
  await expect(sheet.getByLabel('President', {exact: true})).toBeEnabled();
});

test('while nobody is Admin, an officer can make themselves Admin', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {
      '/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer', positions: [], canAdmin: true, adminExists: false},
      '/api/officer/roles': [{id: 'm', display_name: 'Alex Member', role: 'officer', active: true, leadership: false, positions: []}],
    },
    onWrite: (path, body) => {
      writes.push({path, body});
      return {changed: true};
    },
  });
  await page.goto('/officer/roles');
  await expect(page.getByRole('note')).toContainText('Nobody is Admin yet.');
  await page.getByRole('button', {name: 'Make me Admin'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Make me Admin'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/positions/m')?.body).toEqual({position: 'admin', hold: true});
});

test('officers who aren’t Admin don’t get the Admin-only tools', async ({page}) => {
  await mockApi(page, {overrides: {'/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer', positions: ['service'], canAdmin: false, adminExists: true}}});
  await page.goto('/officer/roles');
  await expect(page.getByText('Only an Admin can assign positions or change officer access.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Edit positions'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: /Grant officer|Revoke officer/})).toHaveCount(0);
  await expect(page.getByRole('button', {name: /Grant leadership|Revoke leadership/}).first()).toBeVisible();
  const admin = page.getByRole('navigation', {name: /Admin/}).or(page.locator('nav').filter({hasText: 'Roster'}));
  await expect(admin.getByRole('link', {name: 'Settings'})).toHaveCount(0);
  await expect(admin.getByRole('link', {name: 'Audit history'})).toHaveCount(0);

  // A typed URL to an Admin-only screen falls back to the overview.
  await page.goto('/officer/settings');
  await expect(page.getByRole('heading', {name: 'Settings'})).toHaveCount(0);

  await page.goto('/officer/semester');
  await expect(page.getByText('Only an Admin can close or reopen a semester.')).toBeVisible();
  await expect(page.getByRole('button', {name: /Close semester|Reopen semester/})).toHaveCount(0);
});

test('positions show in the member directory and on profiles', async ({page}) => {
  await mockApi(page, {
    role: 'member',
    overrides: {'/api/members/x1': {id: 'x1', display_name: 'Carlos Reyes', role: 'officer', positions: 'President, Treasurer', major: 'Finance', cc_year: 25,
      grad_month: 5, grad_year: 2028, birthday_month: null, birthday_day: null, phone: null, phone_visible: false, has_photo: false, socials: {}, self: false}},
  });
  await page.goto('/members');
  await expect(page.getByRole('listitem').filter({hasText: 'Carlos Reyes'})).toContainText('President');
  await page.goto('/members/x1');
  const profile = page.getByRole('region', {name: 'Carlos Reyes'});
  await expect(profile.getByText('President', {exact: true})).toBeVisible();
  await expect(profile.getByText('Treasurer', {exact: true})).toBeVisible();
});
