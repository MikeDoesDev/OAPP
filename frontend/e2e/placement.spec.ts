import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

type Placement = {state: string; requestId: string | null; requestedAt: string | null; decidedAt: string | null; note: string | null};
const none: Placement = {state: 'UNASSIGNED', requestId: null, requestedAt: null, decidedAt: null, note: null};
const pending: Placement = {state: 'PENDING', requestId: 'r1', requestedAt: '2026-11-19T15:04:00Z', decidedAt: null, note: null};
const assignedHome = {assigned: true, memberId: 'p1', group: {id: 'g', name: 'Group A'}, members: [], goals: [], feed: [], placement: {...none, state: 'ASSIGNED'}};

/** A member's Group tab backed by a small fake server that remembers the placement. */
async function member(page: Page, start: Placement, options: {conflictOnRequest?: boolean} = {}) {
  const writes: Array<{path: string; body: unknown}> = [];
  let placement = start;
  let assigned = false;
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}});
  await page.route('**/api/group/s**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET' && path === '/api/group/s') {
      return route.fulfill({json: assigned ? assignedHome : {assigned: false, memberId: 'p1', placement}});
    }
    if (request.method() !== 'POST') return route.fallback();
    const body = request.postDataJSON();
    writes.push({path, body});
    if (path === '/api/group/s/placement') {
      if (options.conflictOnRequest) {
        assigned = true;
        return route.fulfill({status: 409, json: {code: 'ALREADY_ASSIGNED', message: 'You already have a group this semester.', state: 'ASSIGNED'}});
      }
      if (placement.state !== 'PENDING') placement = {...pending, requestId: 'r' + (writes.length + 1)};
      return route.fulfill({json: placement});
    }
    if (path === '/api/group/s/placement/withdraw') {
      if (placement.state === 'PENDING' && (body as {requestId: string}).requestId === placement.requestId) placement = none;
      return route.fulfill({json: placement});
    }
    return route.fallback();
  });
  return writes;
}

test('a member asks to join a group, waits for placement and can withdraw', async ({page}) => {
  const writes = await member(page, none);
  await page.goto('/group');
  await expect(page.getByRole('heading', {name: 'Join a leadership group'})).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  await page.getByRole('button', {name: 'Request a group'}).click();
  await expect(page.getByRole('heading', {name: 'Awaiting placement'})).toBeVisible();
  await expect(page.getByText('Request sent')).toBeVisible();
  await expect(page.getByText('Requested Nov 19')).toBeVisible();
  expect(writes.filter((w) => w.path === '/api/group/s/placement')).toHaveLength(1);
  expect(writes[0].body).toEqual({});
  // Pending members still see nothing private from any group.
  await expect(page.getByRole('heading', {name: 'My goals'})).toHaveCount(0);
  await expect(page.getByRole('link', {name: "See this week's challenge"})).toBeVisible();
  await page.screenshot({path: `test-results/placement-pending-${test.info().project.name}.png`, fullPage: true});

  await page.getByRole('button', {name: 'Withdraw request'}).click();
  await page.getByRole('dialog', {name: 'Withdraw your request?'}).getByRole('button', {name: 'Withdraw'}).click();
  await expect(page.getByRole('heading', {name: 'Join a leadership group'})).toBeVisible();
  expect(writes.at(-1)).toEqual({path: '/api/group/s/placement/withdraw', body: {requestId: writes.length > 1 ? 'r2' : 'r1'}});
});

test('a declined member sees the decision and the note, and can ask again', async ({page}) => {
  const writes = await member(page, {state: 'DECLINED', requestId: 'r0', requestedAt: '2026-11-12T15:04:00Z', decidedAt: '2026-11-13T18:20:00Z',
    note: 'Groups are full this semester; ask again in January.'});
  await page.goto('/group');
  await expect(page.getByRole('heading', {name: 'Not placed this time'})).toBeVisible();
  await expect(page.getByText(/request from Nov 12 wasn.t approved on Nov 13/)).toBeVisible();
  await expect(page.getByText('Note from your Leadership Officer')).toBeVisible();
  await expect(page.getByText('Groups are full this semester; ask again in January.')).toBeVisible();
  await page.screenshot({path: `test-results/placement-declined-${test.info().project.name}.png`, fullPage: true});
  await page.getByRole('button', {name: 'Request a group again'}).click();
  await expect(page.getByRole('heading', {name: 'Awaiting placement'})).toBeVisible();
  expect(writes.map((w) => w.path)).toEqual(['/api/group/s/placement']);
});

test('if the member was placed while the screen was open, asking shows their group instead', async ({page}) => {
  await member(page, none, {conflictOnRequest: true});
  await page.goto('/group');
  await page.getByRole('button', {name: 'Request a group'}).click();
  await expect(page.getByText('You already have a group this semester.')).toBeVisible();
  await expect(page.getByRole('heading', {name: /Group A/})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Join a leadership group'})).toHaveCount(0);
});

test('an older server without placement still offers to join', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s': {assigned: false, memberId: 'm'}}});
  await page.goto('/group');
  await expect(page.getByRole('button', {name: 'Request a group'})).toBeVisible();
});

/** The Leadership Portal with a queue the fake server updates as officers decide. */
async function portal(page: Page, options: {conflictOn?: string} = {}) {
  const writes: Array<{path: string; body: unknown}> = [];
  let queue = [
    {id: 'r1', member_id: 'c1', name: 'Chris', display_name: 'Christopher Hale', cc_year: 25, requested_at: '2026-11-17T15:00:00Z'},
    {id: 'r2', member_id: 'c2', name: 'Chris', display_name: 'Chris Nguyen', cc_year: 27, requested_at: '2026-11-18T15:00:00Z'},
    {id: 'r3', member_id: 'p1', name: 'Sam', display_name: 'Samuel Ortiz', cc_year: 26, requested_at: '2026-11-19T15:00:00Z'},
  ];
  await mockApi(page, {
    role: 'officer',
    overrides: {
      '/api/leadership/s/access': {manager: true},
      '/api/leadership/s/groups': [
        {id: 'g', name: 'Group A', display_name: 'Alex Member'},
        {id: 'h', name: 'Group B', display_name: null},
      ],
    },
  });
  await page.route('**/api/leadership/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET' && path === '/api/leadership/s/placements') return route.fulfill({json: queue});
    const decision = path.match(/^\/api\/leadership\/placements\/(\w+)\/(approve|decline)$/);
    if (request.method() !== 'POST' || !decision) return route.fallback();
    writes.push({path, body: request.postDataJSON()});
    queue = queue.filter((q) => q.id !== decision[1]);
    if (options.conflictOn === decision[1]) {
      return route.fulfill({status: 409, json: {code: 'ALREADY_DECIDED', message: 'This request is closed. Refresh to see the current placement.', state: 'ASSIGNED'}});
    }
    return route.fulfill({json: {status: decision[2] === 'approve' ? 'ASSIGNED' : 'DECLINED'}});
  });
  return writes;
}

test('the Leadership Portal lists waiting members first and places or declines them in place', async ({page}) => {
  const writes = await portal(page);
  await page.goto('/group/portal');
  const queue = page.getByRole('region', {name: /Waiting for a group/});
  await expect(queue.getByRole('listitem')).toHaveCount(3);
  // Waiting members come before the group tools.
  const order = await page.locator('h2').allTextContents();
  expect(order.findIndex((t) => t.startsWith('Waiting for a group'))).toBeLessThan(order.indexOf('Groups'));
  // Two members called Chris are told apart by roster name and class.
  await expect(queue.getByRole('listitem').nth(0)).toContainText('Christopher Hale · CC 25 · asked Nov 17');
  await expect(queue.getByRole('listitem').nth(1)).toContainText('Chris Nguyen · CC 27');
  await expectNoSidewaysScroll(page);
  await page.screenshot({path: `test-results/placement-portal-${test.info().project.name}.png`, fullPage: true});

  const second = queue.getByRole('listitem').nth(1);
  await second.getByLabel('Group for Chris').selectOption({label: 'Group B'});
  await second.getByRole('button', {name: 'Place Chris'}).click();
  await expect(page.getByText('Chris placed in Group B')).toBeVisible();
  expect(writes[0]).toEqual({path: '/api/leadership/placements/r2/approve', body: {groupId: 'h'}});
  await expect(queue.getByRole('listitem')).toHaveCount(2);

  await queue.getByRole('listitem').filter({hasText: 'Samuel Ortiz'}).getByRole('button', {name: 'Decline Sam'}).click();
  const sheet = page.getByRole('dialog', {name: "Decline Sam's request?"});
  await sheet.getByLabel(/Note to the member/).fill('Groups are full; ask again in January.');
  await sheet.getByRole('button', {name: 'Decline request'}).click();
  await expect(sheet).toHaveCount(0);
  expect(writes[1]).toEqual({path: '/api/leadership/placements/r3/decline', body: {note: 'Groups are full; ask again in January.'}});
  await expect(queue.getByRole('listitem')).toHaveCount(1);
});

test('when another officer decided first, the portal says so and refreshes the queue', async ({page}) => {
  await portal(page, {conflictOn: 'r1'});
  await page.goto('/group/portal');
  const queue = page.getByRole('region', {name: /Waiting for a group/});
  await queue.getByRole('listitem').nth(0).getByRole('button', {name: 'Place Chris'}).click();
  await expect(page.getByText('This request is closed. Refresh to see the current placement.')).toBeVisible();
  await expect(queue.getByRole('listitem')).toHaveCount(2);
  await expect(queue).not.toContainText('Christopher Hale');
});

test('with an open goal, logging is the main action; with none, adding a goal is', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}});
  await page.goto('/group');
  await expect(page.getByRole('button', {name: 'Add a goal'})).toHaveClass(/button-secondary/);
  await expect(page.locator('.goal-list').first().getByRole('button', {name: /Log \+|Mark done/}).first()).toHaveClass(/button-primary/);

  await page.unrouteAll({behavior: 'ignoreErrors'});
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}, '/api/group/s': {...assignedHome, memberId: 'm'}}});
  await page.goto('/group');
  await expect(page.getByRole('button', {name: 'Add a goal'})).toHaveClass(/button-primary/);
});
