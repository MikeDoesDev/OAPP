import {test, expect, type Page, type Request} from '@playwright/test';

const event = (id: string, title: string, opens: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, title, category: 'Service', points: 2, opens_at: opens, closes_at: opens.replace('T23', 'T23').replace(/T(\d\d)/, (_, h) => `T${String(Math.min(23, +h + 2)).padStart(2, '0')}`),
  mandatory: false, location: null, status, awarded_points: null, absence_status: null, absence_note: null, can_request_absence: false, ...extra,
});

const response = {
  summary: {mandatoryHeld: 2, mandatoryAttended: 1, excused: 0, unexcused: 1, streak: 0, ratePercent: 50, lastTen: ['ATTENDED', 'MISSED']},
  events: [
    event('p1', 'Fall Kickoff', '2026-09-03T00:30:00Z', 'ATTENDED', {mandatory: true, awarded_points: 2}),
    event('p2', 'Chapter Meeting', '2026-10-15T00:30:00Z', 'MISSED', {mandatory: true}),
    event('p3', 'Pancake Social', '2026-10-20T14:00:00Z', 'NOT_ATTENDED'),
    event('p4', 'Rained-out Mixer', '2026-11-12T01:00:00Z', 'CANCELLED'),
    event('n1', 'Ring Dunk Service', '2026-11-11T18:00:00Z', 'OPEN', {location: 'Rudder Plaza'}),
    event('u1', 'Football Bro Bowl', '2026-11-15T18:00:00Z', 'UPCOMING', {category: 'Brotherhood'}),
    event('u2', 'Firesides', '2026-11-16T01:30:00Z', 'UPCOMING', {mandatory: true, location: 'MSC 2400'}),
  ],
};

async function mock(page: Page, opts: {role?: string; posts?: Request[]} = {}) {
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST') {
      opts.posts?.push(request);
      return route.fulfill({json: path === '/api/officer/events' ? {id: 'new', token: 'tok'} : {status: 'OK'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex Member', role: opts.role ?? 'member'} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'}] :
      path === '/api/me/events' ? response :
      path === '/api/me/progress' ? {categories: {}} :
      path === '/api/officer/events' ? [{id: 'e1', semester_id: 's', title: 'Firesides', category: 'Service', points: 2, opens_at: '2026-11-16T01:30:00Z', closes_at: '2026-11-16T03:30:00Z', closed: false, password_required: false, mandatory: false, location: null}] :
      path === '/api/officer/events/e1/attendance' ? {event: {id: 'e1', semester_id: 's', title: 'Firesides', category: 'Service', points: 2, opens_at: '2026-11-16T01:30:00Z', closes_at: '2026-11-16T03:30:00Z', closed: false, password_required: false, mandatory: false, location: null}, attendance: [], validCount: 0} :
      [];
    return route.fulfill({json});
  });
}

test('members see happening now, upcoming and past events with their status', async ({page}) => {
  await mock(page);
  // The Events tab opens the week grid now; the list (with Happening now) is the List view at /events.
  await page.goto('/events');
  await expect(page.getByRole('heading', {name: 'Events', level: 1})).toBeVisible();
  await expect(page.getByText(/Attended 1 of 2 mandatory events/)).toBeVisible();

  const now = page.getByRole('region', {name: 'Happening now'});
  await expect(now.getByRole('listitem')).toHaveCount(1);
  await expect(now).toContainText('Ring Dunk Service');
  await expect(now).toContainText('Check-in open');
  await expect(now).toContainText('Rudder Plaza');

  const upcoming = page.getByRole('region', {name: 'Upcoming'});
  await expect(upcoming.getByRole('listitem')).toHaveCount(2);
  await expect(upcoming.getByRole('heading', {name: 'Sunday, November 15'})).toBeVisible();
  await expect(upcoming.getByRole('listitem').filter({hasText: 'Firesides'})).toContainText('Mandatory');
  await expect(upcoming.getByRole('listitem').filter({hasText: 'Firesides'})).toContainText('7:30 PM');

  const past = page.getByRole('region', {name: 'Past'});
  await expect(past.getByRole('listitem')).toHaveCount(4);
  await expect(past.getByRole('listitem').first()).toContainText('Rained-out Mixer'); // newest first
  await expect(past.getByRole('listitem').filter({hasText: 'Fall Kickoff'})).toContainText('Attended');
  await expect(past.getByRole('listitem').filter({hasText: 'Fall Kickoff'})).toContainText('+2 points');
  await expect(past.getByRole('listitem').filter({hasText: 'Chapter Meeting'})).toContainText('Missed');
  await expect(past.getByRole('listitem').filter({hasText: 'Pancake Social'})).toContainText("Didn't attend");
  await expect(past.getByRole('listitem').filter({hasText: 'Rained-out Mixer'})).toContainText('Cancelled');

  await past.getByRole('button', {name: 'Missed'}).click();
  await expect(past.getByRole('listitem')).toHaveCount(1);
  await past.getByRole('button', {name: 'Mandatory'}).click();
  await expect(past.getByRole('listitem')).toHaveCount(2);
  await past.getByRole('button', {name: 'All'}).click();

  await page.screenshot({path: `test-results/events-${test.info().project.name}.png`, fullPage: true});
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);

  await page.getByRole('link',{name:'My attendance'}).last().click();
  await expect(page.getByRole('heading', {name: 'My attendance', level: 1})).toBeVisible();
  if (test.info().project.name === 'mobile') {
    await expect(page.getByRole('navigation', {name: 'App sections'}).getByRole('link',{name:'Events'})).toHaveAttribute('aria-current', 'page');
  }
});

test('officers create mandatory events with a location and edit them later', async ({page}) => {
  const posts: Request[] = [];
  await mock(page, {role: 'officer', posts});
  await page.goto('/');
  await page.getByRole('link',{name:'Officer Portal', exact: true}).click();
  await page.getByRole('navigation',{name:'Officer sections'}).getByRole('link',{name:'Events'}).click();
  await page.getByRole('button', {name: 'Create event', exact: true}).click();
  await page.getByLabel('Event name').fill('Firesides');
  await page.getByLabel('Check-in opens').fill('2026-11-15T19:30');
  await page.getByLabel('Check-in closes').fill('2026-11-15T21:30');
  await page.getByLabel('Location (optional)').fill('  MSC 2400 ');
  await page.getByLabel('Mandatory event').check();
  await page.getByRole('button', {name: 'Create event and QR'}).click();
  await expect.poll(() => posts.find(p => p.url().endsWith('/api/officer/events'))?.postDataJSON())
    .toMatchObject({title: 'Firesides', mandatory: true, location: 'MSC 2400'});

  await page.getByRole('link',{name:'View attendance'}).first().click();
  await expect(page.getByText('Optional', {exact: true})).toBeVisible();
  await page.getByRole('button', {name: 'Edit event'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit event'});
  await expect(sheet.getByLabel('Event name')).toHaveValue('Firesides');
  await sheet.getByLabel('Mandatory event').check();
  await sheet.getByLabel('Place (optional)').fill('Rudder Plaza');
  await sheet.getByLabel('Points', {exact: true}).fill('3');
  await sheet.getByRole('button', {name: 'Save event'}).click();
  await expect.poll(() => posts.find(p => p.url().endsWith('/api/officer/events/e1/edit'))?.postDataJSON())
    .toMatchObject({title: 'Firesides', earnsPoints: true, category: 'Service', points: 3, mandatory: true, location: 'Rudder Plaza', allDay: false});
});
