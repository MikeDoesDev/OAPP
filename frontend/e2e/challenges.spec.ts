import {test, expect, type Page, type Request} from '@playwright/test';
import {openOfficerPortal} from './support/nav';

// Synthetic fixtures only. Dates are relative so the "active" challenge stays valid.
const day = (offset: number) => {
  const d = new Date(Date.now() + offset * 86400000);
  return new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Chicago'}).format(d);
};

const progress = {categories: {
  Service: {earned: 0, required: 6, remaining: 6},
  Brotherhood: {earned: 0, required: 3, remaining: 3},
  Leadership: {earned: 0, required: 4, remaining: 4},
}};

const challenges = [
  {id: 'c-rounds', title: 'Nickels and dimes', instructions: '10 pushups and 5 pullups each minute.', format: 'rounds',
    unit: 'rounds', target: 20, starts_on: day(-2), ends_on: day(4), scoring: 'TOTAL', status: 'active', participating: true, my_progress: 12},
  {id: 'c-daily', title: 'No phone mornings', instructions: 'No phone for 30 minutes.', format: 'daily',
    unit: 'days', target: 5, starts_on: day(-14), ends_on: day(-8), status: 'past', participating: true, my_progress: 4},
  {id: 'c-old', title: 'October miles', instructions: 'Run.', format: 'distance', unit: 'miles', target: 20, scoring: 'PER_MEMBER',
    starts_on: day(-27), ends_on: day(-20), status: 'past', participating: true, my_progress: 25.2},
];

// 1x1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/**
 * Group A (yours: Alex 12 of its 18) trails Group B (20). The standings follow what was logged, as the server's would;
 * `logDelay` holds the log request so the test can see the bar move before the server answers.
 */
function standings(logged: number) {
  return [
    {name: 'Group B', participants: 1, completed: 1, score: 100, total: 20, per_member: 20, mine: false, you: null},
    {name: 'Group A', participants: 2, completed: 0, score: 30, total: 18 + logged, per_member: (18 + logged) / 2, mine: true, you: 12 + logged},
  ];
}

async function mockApi(page: Page, opts: {manager?: boolean; role?: string; posts?: Request[]; photoFails?: boolean; logFails?: boolean; logDelay?: number} = {}) {
  let logged = 0;
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.includes('/challenge-photos/') && request.method() === 'GET') {
      return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    }
    if (opts.photoFails && path.endsWith('/photo')) {
      opts.posts?.push(request);
      return route.fulfill({status: 400, json: {code: 'PHOTO', message: 'Use a JPEG or PNG image.'}});
    }
    if (request.method() === 'POST' && path.endsWith('/c-rounds/logs')) {
      opts.posts?.push(request);
      if (opts.logDelay) await new Promise(resolve => setTimeout(resolve, opts.logDelay));
      if (opts.logFails) return route.fulfill({status: 409, json: {code: 'CHALLENGE', message: 'This challenge has ended.'}});
      logged += Number(request.postDataJSON().amount);
      return route.fulfill({json: {id: 'new'}});
    }
    if (request.method() === 'POST') {
      opts.posts?.push(request);
      return route.fulfill({json: {status: 'SAVED', id: 'new'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex', role: opts.role ?? 'member'} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall'}] :
      path.endsWith('/access') ? {manager: !!opts.manager} :
      path === '/api/group/s' ? {assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members: [{id: 'm', display_name: 'Alex', has_photo: false}], goals: [], feed: []} :
      path.endsWith('/my-group') ? {assigned: true, memberId: 'm', group: {name: 'Group A'}, members: [{display_name: 'Alex'}], goals: [], updates: []} :
      path.endsWith('/s/challenges') ? challenges :
      path.endsWith('/c-rounds/standings') ? standings(logged) :
      path.endsWith('/c-old/standings') ? [{name: 'Group B', participants: 1, completed: 1, score: 100, total: 31.5, per_member: 31.5},
        {name: 'Group A', participants: 2, completed: 1, score: 80, total: 40.2, per_member: 20.1, mine: true, you: 25.2}] :
      path.endsWith('/standings') ? [{name: 'Group A', participants: 2, completed: 0, score: 30, mine: true, you: 4}, {name: 'Group B', participants: 1, completed: 0, score: 10}] :
      path.endsWith('/c-rounds/logs') ? [
        {id: 'l1', member_id: 'm', display_name: 'Alex', entry_date: day(0), amount: 12, note: 'Felt good', created_at: new Date().toISOString(), voided_at: null, void_reason: null, voided_by_name: null, photo_id: 'p1'},
        {id: 'l2', member_id: 'b', display_name: 'Blake', entry_date: day(-1), amount: 30, note: null, created_at: new Date().toISOString(), voided_at: new Date().toISOString(), void_reason: 'Duplicate entry', voided_by_name: 'Leader'},
      ] :
      path.endsWith('/review') ? [] :
      path.endsWith('/groups') ? [{id: 'g', name: 'Group A', display_name: 'Alex'}] :
      path.endsWith('/s/officers') ? [{member_id: 'L', display_name: 'Lee Leader', email: 'lee@example.com', appointed_at: new Date().toISOString(), appointed_by_name: 'Alex'}] :
      path.endsWith('/roster') ? [{id: 'm', display_name: 'Alex', active: true}, {id: 'L', display_name: 'Lee Leader', active: true}] :
      path.endsWith('/progress') ? progress :
      [];
    return route.fulfill({json});
  });
}

test('member logs rounds and sees group history with removals', async ({page}) => {
  const posts: Request[] = [];
  await mockApi(page, {posts});
  await page.goto('/');
  await page.getByRole('link',{name:'My Group', exact: true}).click();
  await page.getByRole('link', {name: 'Challenges', exact: true}).click();

  const card = page.getByRole('article', {name: 'Nickels and dimes'});
  await expect(card.getByText('12 / 20 rounds')).toBeVisible();
  await expect(card.getByRole('list', {name: /Group standings/}).getByText('Group A')).toBeVisible();

  await card.getByRole('button', {name: 'Log for Nickels and dimes'}).click();
  await card.getByLabel('Amount (rounds)').fill('8');
  await card.getByRole('button', {name: 'Log', exact: true}).click();
  await expect(page.getByText('Logged 8 rounds.')).toBeVisible();
  const body = posts.find(p => p.url().endsWith('/challenges/c-rounds/logs'))?.postDataJSON();
  expect(body).toMatchObject({amount: 8, entryDate: day(0)});

  await card.getByText(/Your group's entries/).click();
  await expect(card.getByText('Removed by Leader: Duplicate entry')).toBeVisible();
  await expect(card.getByRole('button', {name: 'Remove', exact: true})).toHaveCount(1);

  // Past challenges are collapsed and do not offer logging.
  await page.getByRole('heading', {name: 'Past challenges'}).click();
  await page.getByRole('heading', {name: 'No phone mornings'}).click();
  const past = page.getByRole('article', {name: 'No phone mornings'});
  await expect(past.getByText('4 / 5 days')).toBeVisible();
  await expect(past.getByRole('button', {name: /^Log/})).toHaveCount(0);
  // A challenge from before totals keeps its capped-average ranking.
  await expect(past.getByText('Ranked by average progress')).toBeVisible();
  await expect(past.getByText('1 of 1 reached the target').or(past.getByText('0 of 1 reached the target'))).toBeVisible();

  await card.screenshot({path: `test-results/challenge-card-${test.info().project.name}.png`});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('logging moves your group\'s bar at once and shows only your own contribution', async ({page}) => {
  const posts: Request[] = [];
  await mockApi(page, {posts, logDelay: 1500});
  await page.goto('/group/challenges');
  const card = page.getByRole('article', {name: 'Nickels and dimes'});
  const board = card.getByRole('list', {name: 'Group standings for Nickels and dimes'});
  await expect(board.getByRole('listitem')).toHaveText([/Group B.*20 rounds/, /Group A.*Your group.*18 rounds.*You: 12 rounds/]);
  await expect(card.getByText('Ranked by total')).toBeVisible();
  // Groups, never members: nobody else's name or number is on the leaderboard.
  await expect(board).not.toContainText('Blake');
  await expect(board.getByText(/^You:/)).toHaveCount(1);

  await card.getByRole('button', {name: 'Log for Nickels and dimes'}).click();
  const sheet = page.getByRole('dialog', {name: 'Nickels and dimes'});
  await expect(sheet.getByLabel('Date')).toHaveValue(day(0));
  await sheet.getByLabel('Amount (rounds)').fill('6');
  await sheet.getByRole('button', {name: 'Log', exact: true}).click();
  // Before the server answers: the sheet is closed and Group A has overtaken Group B.
  await expect(sheet).toHaveCount(0);
  await expect(board.getByRole('listitem')).toHaveText([/Group A.*24 rounds.*12 rounds per member.*You: 18 rounds/, /Group B.*20 rounds/]);
  await expect(card.getByText('18 / 20 rounds')).toBeVisible();
  expect(posts).toHaveLength(1);
  await expect(page.getByText('Logged 6 rounds.')).toBeVisible();
  await expect(board.getByRole('listitem').first()).toContainText('You: 18 rounds');
  await card.screenshot({path: `test-results/challenge-leaderboard-${test.info().project.name}.png`});
});

test('a log the server refuses puts the bar back and says why', async ({page}) => {
  await mockApi(page, {logFails: true, logDelay: 500});
  await page.goto('/group/challenges');
  const card = page.getByRole('article', {name: 'Nickels and dimes'});
  const board = card.getByRole('list', {name: 'Group standings for Nickels and dimes'});
  await card.getByRole('button', {name: 'Log for Nickels and dimes'}).click();
  await page.getByRole('dialog', {name: 'Nickels and dimes'}).getByLabel('Amount (rounds)').fill('6');
  await page.getByRole('dialog', {name: 'Nickels and dimes'}).getByRole('button', {name: 'Log', exact: true}).click();
  await expect(board.getByRole('listitem').first()).toContainText('Group A');
  await expect(card.getByRole('alert')).toContainText("That wasn't logged: This challenge has ended.");
  await expect(board.getByRole('listitem')).toHaveText([/Group B.*20 rounds/, /Group A.*18 rounds.*You: 12 rounds/]);
});

test('a past challenge opens to the same leaderboard', async ({page}) => {
  await mockApi(page);
  await page.goto('/group/challenges');
  await page.getByRole('heading', {name: 'Past challenges'}).click();
  await page.getByRole('heading', {name: 'October miles'}).click();
  const past = page.getByRole('article', {name: 'October miles'});
  await expect(past.getByText('Ranked per member')).toBeVisible();
  await expect(past.getByRole('list', {name: 'Group standings for October miles'}).getByRole('listitem'))
    .toHaveText([/Group B.*31.5 miles per member.*31.5 miles in total/, /Group A.*Your group.*20.1 miles per member.*40.2 miles in total.*You: 25.2 miles/]);
});

test('officer lists and revokes Leadership Officers', async ({page}) => {
  const posts: Request[] = [];
  await mockApi(page, {role: 'officer', posts});
  page.on('dialog', d => d.accept());
  await page.goto('/');
  await openOfficerPortal(page);

  await page.getByRole('navigation',{name:'Officer sections'}).getByRole('link',{name:'Admin'}).click();
  await page.getByRole('link',{name:'Semester', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'Leadership Officers (1)'})).toBeVisible();
  await expect(page.getByText('Lee Leader')).toBeVisible();
  await page.getByRole('button', {name: 'Revoke'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Revoke'}).click();
  await expect(page.getByText('Leadership access removed.')).toBeVisible();
  expect(posts.some(p => p.url().endsWith('/s/officers/L/revoke'))).toBe(true);
});

test('member attaches a photo when logging and sees group photos', async ({page}) => {
  const posts: Request[] = [];
  await mockApi(page, {posts});
  await page.goto('/');
  await page.getByRole('link',{name:'My Group', exact: true}).click();
  await page.getByRole('link', {name: 'Challenges', exact: true}).click();
  const card = page.getByRole('article', {name: 'Nickels and dimes'});

  await card.getByRole('button', {name: 'Log for Nickels and dimes'}).click();
  await card.getByLabel('Amount (rounds)').fill('5');
  await card.getByLabel('Photo (optional)').setInputFiles({name: 'set.png', mimeType: 'image/png', buffer: PNG});
  await card.getByRole('button', {name: 'Log', exact: true}).click();
  await expect(page.getByText('Logged 5 rounds.')).toBeVisible();
  const upload = posts.find(p => p.url().endsWith('/challenge-logs/new/photo'));
  expect(upload).toBeTruthy();
  expect(upload!.headers()['content-type']).toContain('multipart/form-data');
  expect(upload!.headers()['x-csrf-token']).toBe('t');

  await card.getByText(/Your group's entries/).click();
  const img = card.getByRole('img', {name: /Alex's photo/});
  await expect(img).toBeVisible();
  // The photo is loading="lazy", so it may still be downloading when it first shows: wait for it to decode.
  await expect.poll(() => img.evaluate(i => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth)).toBe(1);
  await expect(card.getByRole('button', {name: 'Delete photo'})).toHaveCount(1);
  await card.screenshot({path: `test-results/challenge-photo-${test.info().project.name}.png`});
  expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('a failed photo upload keeps the entry and explains why', async ({page}) => {
  await mockApi(page, {photoFails: true});
  await page.goto('/');
  await page.getByRole('link',{name:'My Group', exact: true}).click();
  await page.getByRole('link', {name: 'Challenges', exact: true}).click();
  const card = page.getByRole('article', {name: 'Nickels and dimes'});
  await card.getByRole('button', {name: 'Log for Nickels and dimes'}).click();
  await card.getByLabel('Amount (rounds)').fill('5');
  await card.getByLabel('Photo (optional)').setInputFiles({name: 'set.gif', mimeType: 'image/png', buffer: PNG});
  await card.getByRole('button', {name: 'Log', exact: true}).click();
  await expect(page.getByText('Logged 5 rounds.')).toBeVisible();
  await expect(card.getByRole('alert')).toContainText("The photo wasn't added: Use a JPEG or PNG image.");
});
