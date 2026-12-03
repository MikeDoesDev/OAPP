import {test, expect, type Page, type Request} from '@playwright/test';
import {openOfficerPortal} from './support/nav';

// Dates relative to now so the "last 14 days" rule holds whenever the tests run.
const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const ev = (id: string, title: string, at: string, status: string) => ({
  id, title, category: 'Service', points: 2, opens_at: at, closes_at: at, mandatory: false, location: null, status,
  awarded_points: null, absence_status: null, absence_note: null, can_request_absence: false,
});

const memberEvents = {
  summary: {mandatoryHeld: 0, mandatoryAttended: 0, excused: 0, unexcused: 0, streak: 0, ratePercent: null, recent: []},
  events: [
    ev('old', 'Old Workday', daysAgo(30), 'NOT_ATTENDED'),
    ev('w1', 'Ring Dunk Service', daysAgo(3), 'NOT_ATTENDED'),
    ev('w2', 'Pancake Social', daysAgo(1), 'ATTENDED'),
  ],
};

const req = (id: string, kind: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, kind, event_id: null, event_title: null, event_opens_at: null, category: 'Service', points: 3, activity_date: '2026-11-08',
  description: 'Food bank shift', status, submitted_at: daysAgo(1), decision_note: null, approved_points: null,
  witness_name: null, decided_by_name: null, has_photo: false, ...extra,
});

const myRequests = [
  req('r1', 'OTHER', 'PENDING', {witness_name: 'Pres Officer', has_photo: true}),
  req('r2', 'OTHER', 'APPROVED', {category: 'Leadership', approved_points: 2, decided_by_name: 'Pres Officer', decision_note: 'Two points per policy'}),
  req('r3', 'EVENT', 'DENIED', {event_id: 'x', event_title: 'Chapter Meeting', event_opens_at: daysAgo(5), points: 1, decision_note: 'You signed in late', decided_by_name: 'VP'}),
];

const queue = [
  {...req('q1', 'EVENT', 'PENDING', {event_id: 'w1', event_title: 'Ring Dunk Service', event_opens_at: daysAgo(3), points: 2, description: 'Phone died at the event', witness_name: 'Pres Officer', has_photo: true}), member_name: 'Ben Hardy', member_email: 'ben@example.com'},
  {...req('q2', 'OTHER', 'PENDING', {points: 4, description: 'Volunteered 4 hours at the food bank'}), member_name: 'Cole Acker', member_email: 'cole@example.com'},
  {...req('q3', 'OTHER', 'APPROVED', {approved_points: 2, decided_by_name: 'Pres Officer'}), member_name: 'Alex Member', member_email: 'alex@example.com'},
];

async function mock(page: Page, opts: {role?: string; posts?: Request[]} = {}) {
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/photo') && request.method() === 'GET') return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    if (request.method() === 'POST') {
      opts.posts?.push(request);
      return route.fulfill({json: {status: 'OK', id: 'new'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex Member', role: opts.role ?? 'member'} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall 2026', starts_on: null, ends_on: null}] :
      path === '/api/me/progress' ? {categories: {
        Service: {earned: 2, required: 6, remaining: 4}, Brotherhood: {earned: 3, required: 3, remaining: 0}, Leadership: {earned: 1, required: 4, remaining: 3}}} :
      path === '/api/me/events' ? memberEvents :
      path === '/api/me/point-requests' ? myRequests :
      path === '/api/me/point-requests/officers' ? [{id: 'o1', display_name: 'Pres Officer'}, {id: 'o2', display_name: 'VP'}] :
      path === '/api/officer/point-requests' ? queue :
      [];
    return route.fulfill({json});
  });
}

test('members request credit for a missed check-in or other activity', async ({page}) => {
  const posts: Request[] = [];
  await mock(page, {posts});
  page.on('dialog', d => d.accept());
  await page.goto('/attendance');

  const panel = page.getByRole('region', {name: 'Missing points?'});
  const list = panel.getByRole('listitem');
  await expect(list).toHaveCount(3);
  await expect(list.filter({hasText: 'Food bank shift'}).first()).toContainText('Pending review');
  await expect(list.filter({hasText: 'Pending review'})).toContainText('confirm with Pres Officer · photo attached');
  await expect(list.filter({hasText: 'Approved'})).toContainText('+2 Leadership');
  await expect(list.filter({hasText: 'Pres Officer: Two points per policy'})).toHaveCount(1);
  await expect(list.filter({hasText: 'Missed check-in: Chapter Meeting'})).toContainText('VP: You signed in late');

  await panel.getByRole('button', {name: 'Request points'}).click();
  const form = panel.getByRole('form', {name: 'Request points'});
  // Only recent events without credit are offered.
  const options = form.getByLabel('Which event did you attend?').locator('option');
  await expect(options).toHaveCount(2); // placeholder + Ring Dunk Service
  await form.getByLabel('Which event did you attend?').selectOption('w1');
  await form.getByLabel('What did you do?').fill('Phone died, so I could not scan');
  await form.getByLabel('Officer who can confirm (optional)').selectOption('o1');
  await form.getByLabel('Proof photo (optional)').setInputFiles({name: 'proof.png', mimeType: 'image/png', buffer: PNG});
  await form.getByRole('button', {name: 'Send for review'}).click();
  await expect(page.getByText('Request sent. An officer will review it.')).toBeVisible();
  await expect(form).toHaveCount(0); // the sheet closes after sending
  expect(posts.find(p => p.url().endsWith('/api/me/point-requests'))?.postDataJSON())
    .toEqual({semesterId: 's', kind: 'EVENT', eventId: 'w1', description: 'Phone died, so I could not scan', witnessId: 'o1'});
  const upload = posts.find(p => p.url().endsWith('/api/me/point-requests/new/photo'));
  expect(upload?.headers()['content-type']).toContain('multipart/form-data');

  await panel.getByRole('button', {name: 'Request points'}).click();
  await form.getByRole('radio', {name: 'Other activity'}).click();
  await form.getByLabel('Category').selectOption('Leadership');
  await form.getByLabel('Points requested').fill('2');
  await form.getByLabel('Date of the activity').fill('2026-11-08');
  await form.getByLabel('What did you do?').fill('Led a study group for new members');
  await page.screenshot({path: `test-results/point-request-form-${test.info().project.name}.png`, fullPage: true});
  await form.getByRole('button', {name: 'Send for review'}).click();
  await expect.poll(() => posts.filter(p => p.url().endsWith('/api/me/point-requests')).length).toBe(2);
  expect(posts.filter(p => p.url().endsWith('/api/me/point-requests'))[1].postDataJSON())
    .toEqual({semesterId: 's', kind: 'OTHER', category: 'Leadership', points: 2, activityDate: '2026-11-08', description: 'Led a study group for new members', witnessId: null});

  await list.filter({hasText: 'Pending review'}).getByRole('button', {name: 'Withdraw'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Withdraw'}).click();
  await expect.poll(() => posts.some(p => p.url().endsWith('/api/me/point-requests/r1/withdraw'))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
});

test('officers review requests, adjust points and deny with a reason', async ({page}) => {
  const posts: Request[] = [];
  await mock(page, {role: 'officer', posts});
  await page.goto('/');
  await openOfficerPortal(page);
  await page.getByRole('navigation',{name:'Officer sections'}).getByRole('link',{name:/^Requests/}).click();
  await expect(page.getByRole('navigation', {name: 'Request areas'}).getByRole('link', {name: /^All/})).toHaveAttribute('aria-current', 'page');

  const region = page.getByRole('region', {name: 'Point requests'});
  const items = region.getByRole('listitem');
  await expect(items).toHaveCount(2);
  const ben = items.filter({hasText: 'Ben Hardy'});
  await expect(ben).toContainText('Missed check-in: Ring Dunk Service');
  await expect(ben).toContainText('Says Pres Officer can confirm.');
  await expect(ben).toContainText("Awards the event's 2 Service points.");
  await expect(ben.getByRole('img', {name: 'Proof from Ben Hardy'})).toBeVisible();

  const cole = items.filter({hasText: 'Cole Acker'});
  await cole.getByLabel('Points to award').fill('2');
  await cole.getByRole('button', {name: 'Approve'}).click();
  await expect.poll(() => posts.find(p => p.url().endsWith('/api/officer/point-requests/q2/decide'))?.postDataJSON())
    .toEqual({approve: true, points: 2, note: null});
  await expect(page.getByText('Approved: +2 Service for Cole Acker.')).toBeVisible();

  await ben.getByRole('button', {name: 'Deny'}).click();
  await ben.getByLabel('Reason for denying (shown to the member)').fill('No one saw you there');
  await ben.getByRole('button', {name: 'Deny request'}).click();
  await expect.poll(() => posts.find(p => p.url().endsWith('/api/officer/point-requests/q1/decide'))?.postDataJSON())
    .toEqual({approve: false, points: null, note: 'No one saw you there'});

  await region.getByText('Recent decisions (1)').click();
  await expect(region).toContainText('+2 approved');
  await page.screenshot({path: `test-results/point-requests-officer-${test.info().project.name}.png`, fullPage: true});
});
