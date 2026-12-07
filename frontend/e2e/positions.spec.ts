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

  // Positions are the only way to change officer access here.
  await expect(page.getByRole('button', {name: /Grant officer|Revoke officer|Grant leadership|Revoke leadership/})).toHaveCount(0);

  const ben = table.getByRole('row').or(table.getByRole('listitem')).filter({hasText: 'Ben Hardy'});
  await ben.getByRole('button', {name: 'Edit positions'}).click();
  const sheet = page.getByRole('dialog', {name: 'Positions for Ben Hardy'});
  await expect(sheet).toContainText('Giving any position makes them an officer.');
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
  await mockApi(page, {overrides: {'/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer', positions: ['service'], canAdmin: false, adminExists: true,
    permissions: ['events_service', 'requests_service']}}});
  await page.goto('/officer/roles');
  await expect(page.getByText('Only an Admin or the President can assign positions.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Edit positions'})).toHaveCount(0);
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

const asPosition = (positions: string[], permissions: string[]) => ({
  '/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer', positions, canAdmin: false, adminExists: true, permissions},
});

test('the Brotherhood chair runs Brotherhood events and decides Brotherhood requests only', async ({page}) => {
  const serviceEvent = {id: 'e2', semester_id: 's', title: 'Chapter Meeting', category: 'Service', points: 1, opens_at: new Date().toISOString(),
    closes_at: new Date(Date.now() + 3600000).toISOString(), closed: false, password_required: false, mandatory: true, location: 'Rudder 301', attendee_count: 0};
  await mockApi(page, {
    overrides: {
      ...asPosition(['brotherhood'], ['events_brotherhood', 'requests_brotherhood']),
      '/api/officer/events/e2/attendance': {validCount: 0, attendance: [], event: serviceEvent},
      '/api/officer/events/e2/requirement': {set: false},
    },
  });
  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Create event', exact: true}).click();
  const create = page.getByRole('dialog', {name: 'Create an event'});
  await expect(create.getByLabel('Type').locator('option')).toHaveText(['Brotherhood']);
  await create.getByRole('button', {name: 'Cancel'}).click();

  await page.goto('/officer/events/e2');
  await expect(page.getByText("Your position doesn't include running Service events")).toBeVisible();
  await expect(page.getByRole('button', {name: 'Show link and QR'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Add missed attendance'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Set a requirement'})).toHaveCount(0);

  // Requests by area (Phase 3): only Brotherhood's tabs, and the Service request isn't shown at all.
  await page.goto('/officer/requests');
  await expect(page.getByRole('navigation', {name: 'Request areas'}).getByRole('link')).toHaveText([/^All/, /^Brotherhood/, /^Absences/]);
  await expect(page.getByText('Food bank shift')).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Approve'})).toHaveCount(0);
});

test('the Treasurer sees points but can’t change them', async ({page}) => {
  await mockApi(page, {overrides: asPosition(['treasurer'], [])});
  await page.goto('/officer/events');
  await expect(page.getByRole('heading', {name: 'Events', exact: true})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Create event', exact: true})).toHaveCount(0);
  await page.goto('/officer/members/x0');
  await expect(page.getByRole('heading', {name: 'Ben Hardy'})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Adjust category points'})).toHaveCount(0);
  await page.goto('/officer/roster');
  await expect(page.getByText("Your position doesn't include managing the roster.")).toBeVisible();
  await expect(page.getByRole('button', {name: 'Add member'})).toBeDisabled();
});

test('the Admin turns a position’s switches on and off in Settings', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    onWrite: (path, body) => {
      writes.push({path, body});
      return {changed: true};
    },
  });
  await page.goto('/officer/settings');
  const section = page.getByRole('region', {name: 'What each position can do'});
  await expect(section.locator('summary').filter({hasText: 'Admin'})).toContainText('Everything, always');
  await expect(section.locator('summary').filter({hasText: 'Treasurer'})).toContainText('1 of 16'); // finance (V40)
  await expect(section.locator('summary').filter({hasText: 'Brotherhood'})).toContainText('2 of 16');
  await section.locator('summary').filter({hasText: 'Treasurer'}).click();
  await section.locator('details').filter({hasText: 'Treasurer'}).getByLabel(/Correct points/).check();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/positions/treasurer/permissions')?.body).toEqual({permission: 'points_correct', on: true});
  await expectNoSidewaysScroll(page);
});

test('the Leadership position runs Leadership events and reaches challenges from the Officer Portal', async ({page}) => {
  await mockApi(page, {
    overrides: {
      ...asPosition(['leadership'], ['events_leadership', 'requests_leadership', 'challenges']),
      '/api/leadership/s/access': {manager: true},
    },
  });
  await page.goto('/officer/dashboard');
  const shortcut = page.getByRole('region', {name: 'Groups and challenges'});
  await expect(shortcut).toContainText("publish this week's challenge");
  await expect(shortcut.getByRole('link', {name: 'Open the Leadership Portal'})).toHaveAttribute('href', '/group/portal');

  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Create event', exact: true}).click();
  await expect(page.getByRole('dialog', {name: 'Create an event'}).getByLabel('Type').locator('option')).toHaveText(['Leadership']);
});

test('the Leadership card in Settings has the groups and challenges switch', async ({page}) => {
  await mockApi(page);
  await page.goto('/officer/settings');
  const card = page.getByRole('region', {name: 'What each position can do'}).locator('details').filter({has: page.locator('summary strong', {hasText: /^Leadership$/})});
  await card.locator('summary').click();
  await expect(card.getByLabel(/Groups and challenges/)).toBeChecked();
  await expect(card.getByLabel(/Run Leadership events/)).toBeChecked();
  await expect(card.getByLabel(/Run Service events/)).not.toBeChecked();
});
