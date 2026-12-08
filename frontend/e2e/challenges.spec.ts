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
    unit: 'rounds', target: 20, starts_on: day(-2), ends_on: day(4), status: 'active', participating: true, my_progress: 12},
  {id: 'c-daily', title: 'No phone mornings', instructions: 'No phone for 30 minutes.', format: 'daily',
    unit: 'days', target: 5, starts_on: day(-14), ends_on: day(-8), status: 'past', participating: true, my_progress: 4},
];

// 1x1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function mockApi(page: Page, opts: {manager?: boolean; role?: string; posts?: Request[]; photoFails?: boolean} = {}) {
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.includes('/challenge-photos/') && request.method() === 'GET') {
      return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    }
    if (opts.photoFails && path.endsWith('/photo')) {
      opts.posts?.push(request);
      return route.fulfill({status: 400, json: {code: 'PHOTO', message: 'Use a JPEG or PNG image.'}});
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
      path.endsWith('/standings') ? [{name: 'Group A', participants: 2, completed: 0, score: 30}, {name: 'Group B', participants: 1, completed: 0, score: 10}] :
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

  await card.getByRole('button', {name: 'Log an entry'}).click();
  await card.getByLabel('Rounds completed').fill('8');
  await card.getByRole('button', {name: 'Add entry'}).click();
  await expect(page.getByText('Entry saved.')).toBeVisible();
  const body = posts.find(p => p.url().endsWith('/challenges/c-rounds/logs'))?.postDataJSON();
  expect(body).toMatchObject({amount: 8, entryDate: day(0)});

  await card.getByText(/Your group's entries/).click();
  await expect(card.getByText('Removed by Leader: Duplicate entry')).toBeVisible();
  await expect(card.getByRole('button', {name: 'Remove', exact: true})).toHaveCount(1);

  // Past challenges are collapsed and do not offer logging.
  await page.getByText('Past challenges (1)').click();
  const past = page.getByRole('article', {name: 'No phone mornings'});
  await expect(past.getByText('4 / 5 days')).toBeVisible();
  await expect(past.getByRole('button', {name: 'Log this day'})).toHaveCount(0);

  await card.screenshot({path: `test-results/challenge-card-${test.info().project.name}.png`});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('leadership officer publishes from the nickels and dimes preset', async ({page}) => {
  const posts: Request[] = [];
  await mockApi(page, {manager: true, posts});
  await page.goto('/');
  await page.getByRole('link',{name:'My Group', exact: true}).click();
  await page.getByRole('link',{name:'Leadership Portal', exact: true}).click();

  await page.getByRole('button', {name: 'Publish a challenge'}).click();
  await page.getByRole('button', {name: 'Nickels and dimes', exact: true}).click();
  await expect(page.getByLabel('Format')).toHaveValue('rounds');
  await expect(page.getByLabel('Target per member')).toHaveValue('20');
  await page.getByLabel('Ends').fill(day(6));
  await page.getByRole('button', {name: 'Publish challenge'}).click();
  await expect(page.getByText('Challenge published to every group.')).toBeVisible();
  const body = posts.find(p => p.url().endsWith('/s/challenges'))?.postDataJSON();
  expect(body).toMatchObject({format: 'rounds', unit: 'rounds', target: 20, title: 'Nickels and dimes'});

  await page.screenshot({path: `test-results/publish-challenge-${test.info().project.name}.png`, fullPage: true});
  await page.getByRole('button', {name: 'Publish a challenge'}).click();
  await page.getByLabel('Format').selectOption('daily');
  await expect(page.getByLabel('Days required')).toBeVisible();
  await expect(page.getByLabel('What is counted')).toHaveCount(0);
});

test('weekly challenges: one tap sets this week or next Monday to Sunday', async ({page}) => {
  const posts: Request[] = [];
  await mockApi(page, {manager: true, posts});
  await page.goto('/group/portal');
  await page.getByRole('button', {name: 'Publish a challenge'}).click();
  const sheet = page.getByRole('dialog', {name: 'Publish a challenge'});
  const today = day(0);
  const weekday = new Date(today + 'T12:00:00Z').getUTCDay();
  const toSunday = (7 - weekday) % 7;
  // Opens on this week: today through Sunday.
  await expect(sheet.getByLabel('Starts')).toHaveValue(today);
  await expect(sheet.getByLabel('Ends')).toHaveValue(day(toSunday));
  await expect(sheet.getByRole('button', {name: 'This week'})).toHaveAttribute('aria-pressed', 'true');
  await sheet.getByRole('button', {name: 'Next week'}).click();
  await expect(sheet.getByLabel('Starts')).toHaveValue(day(toSunday + 1));
  await expect(sheet.getByLabel('Ends')).toHaveValue(day(toSunday + 7));
  await sheet.getByRole('button', {name: 'Kind acts', exact: true}).click();
  await sheet.getByRole('button', {name: 'Publish challenge'}).click();
  await expect(page.getByText('Challenge published to every group.')).toBeVisible();
  expect(posts.find(p => p.url().endsWith('/s/challenges'))?.postDataJSON()).toMatchObject({startsOn: day(toSunday + 1), endsOn: day(toSunday + 7)});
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

  await card.getByRole('button', {name: 'Log an entry'}).click();
  await card.getByLabel('Rounds completed').fill('5');
  await card.getByLabel('Photo (optional)').setInputFiles({name: 'set.png', mimeType: 'image/png', buffer: PNG});
  await card.getByRole('button', {name: 'Add entry'}).click();
  await expect(page.getByText('Entry saved.')).toBeVisible();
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
  await card.getByRole('button', {name: 'Log an entry'}).click();
  await card.getByLabel('Rounds completed').fill('5');
  await card.getByLabel('Photo (optional)').setInputFiles({name: 'set.gif', mimeType: 'image/png', buffer: PNG});
  await card.getByRole('button', {name: 'Add entry'}).click();
  await expect(page.getByText('Entry saved.')).toBeVisible();
  await expect(card.getByRole('alert')).toContainText("The photo wasn't added: Use a JPEG or PNG image.");
});
