import {expectNoSidewaysScroll} from './support/layout';
import {test, expect, type Page, type Request} from '@playwright/test';

const ev = (id: string, title: string, opens: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, title, category: 'Service', points: 1, opens_at: opens, closes_at: opens, mandatory: true, location: null,
  status, awarded_points: null, absence_status: null, absence_note: null, can_request_absence: false, ...extra,
});

const events = {
  summary: {mandatoryHeld: 5, mandatoryAttended: 3, excused: 1, unexcused: 1, streak: 2, ratePercent: 75,
    lastTen: ['ATTENDED', 'MISSED', 'ATTENDED', 'EXCUSED', 'ATTENDED']},
  events: [
    ev('m1', 'Chapter Meeting', '2026-11-04T00:30:00Z', 'MISSED', {can_request_absence: true}),
    ev('e1', 'Firesides', '2026-10-28T00:30:00Z', 'EXCUSED', {absence_status: 'APPROVED'}),
    ev('u1', 'General Meeting', '2026-11-18T00:30:00Z', 'UPCOMING', {absence_status: 'PENDING'}),
    ev('u2', 'Service Saturday', '2026-11-21T15:00:00Z', 'UPCOMING', {absence_status: 'DENIED', absence_note: 'This one is required for everyone', can_request_absence: true}),
  ],
};

const myRequests = [
  {id: 'r1', title: 'General Meeting', opens_at: '2026-11-18T00:30:00Z', reason: 'Exam that night', status: 'PENDING', submitted_at: '2026-11-10T12:00:00Z', decision_note: null, decided_by_name: null},
  {id: 'r2', title: 'Service Saturday', opens_at: '2026-11-21T15:00:00Z', reason: 'Travel', status: 'DENIED', submitted_at: '2026-11-09T12:00:00Z', decision_note: 'This one is required for everyone', decided_by_name: 'Pres Officer'},
];

const queue = [
  {id: 'q1', title: 'Chapter Meeting', opens_at: '2026-11-04T00:30:00Z', reason: 'Sick with the flu', status: 'PENDING', submitted_at: '2026-11-04T15:00:00Z', decided_at: null, decision_note: null, decided_by_name: null, member_name: 'Ben Hardy', member_email: 'ben@example.com', attended: false},
  {id: 'q2', title: 'Chapter Meeting', opens_at: '2026-11-04T00:30:00Z', reason: 'Work shift', status: 'PENDING', submitted_at: '2026-11-04T16:00:00Z', decided_at: null, decision_note: null, decided_by_name: null, member_name: 'Cole Acker', member_email: 'cole@example.com', attended: true},
  {id: 'q3', title: 'Firesides', opens_at: '2026-10-28T00:30:00Z', reason: 'Exam', status: 'APPROVED', submitted_at: '2026-10-27T15:00:00Z', decided_at: '2026-10-27T18:00:00Z', decision_note: null, decided_by_name: 'Pres Officer', member_name: 'Alex Member', member_email: 'alex@example.com', attended: false},
];

async function mock(page: Page, opts: {role?: string; posts?: Request[]; failDeny?: boolean} = {}) {
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST') {
      opts.posts?.push(request);
      return route.fulfill({json: {status: 'OK', id: 'new'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex Member', role: opts.role ?? 'member'} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'}] :
      path === '/api/me/events' ? events :
      path === '/api/me/absences' ? myRequests :
      path === '/api/officer/absences' ? queue :
      path === '/api/me/progress' ? {categories: {}} :
      [];
    return route.fulfill({json});
  });
}

test('members see their streak and can request an excused absence', async ({page}) => {
  const posts: Request[] = [];
  await mock(page, {posts});
  page.on('dialog', d => d.accept());
  await page.goto('/');
  await page.getByRole('link',{name:'Events', exact: true}).click();
  await page.getByRole('radio', {name: 'List'}).click(); // Events opens on Week (mobile-ux-plan U1)

  const card = page.getByRole('region', {name: 'Mandatory attendance'});
  await expect(card).toContainText('2');
  await expect(card).toContainText('events in a row');
  await expect(card).toContainText('75%');
  await expect(card).toContainText('1unexcused absence');
  await expect(card.getByRole('img')).toHaveAttribute('aria-label', /attended, missed, attended, excused, attended/);
  await expect(card.locator('.seg')).toHaveCount(5);

  const upcoming = page.getByRole('region', {name: 'Upcoming'});
  await expect(upcoming.getByRole('listitem').filter({hasText: 'General Meeting'})).toContainText('Excuse pending');
  const saturday = upcoming.getByRole('listitem').filter({hasText: 'Service Saturday'});
  await expect(saturday).toContainText('Excuse denied');
  await expect(saturday).toContainText("Officer's note: This one is required for everyone");

  const past = page.getByRole('region', {name: 'Past'});
  await expect(past.getByRole('listitem').filter({hasText: 'Firesides'})).toContainText('Excused');
  const missed = past.getByRole('listitem').filter({hasText: 'Chapter Meeting'});
  await missed.getByRole('button', {name: 'Request excused absence'}).click();
  await missed.getByLabel('Why will you miss Chapter Meeting?').fill('Sick with the flu');
  await missed.getByRole('button', {name: 'Submit request'}).click();
  await expect.poll(() => posts.find(p => p.url().endsWith('/api/me/absences'))?.postDataJSON())
    .toEqual({eventId: 'm1', reason: 'Sick with the flu'});
  await expect(missed.getByRole('button', {name: 'Submit request'})).toHaveCount(0);

  const mine = page.getByRole('region', {name: 'My absence requests'});
  await expect(mine.getByRole('listitem')).toHaveCount(2);
  await expect(mine.getByRole('listitem').filter({hasText: 'Service Saturday'})).toContainText('Pres Officer: This one is required for everyone');
  await mine.getByRole('listitem').filter({hasText: 'General Meeting'}).getByRole('button', {name: 'Withdraw'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Withdraw'}).click();
  await expect.poll(() => posts.some(p => p.url().endsWith('/api/me/absences/r1/withdraw'))).toBe(true);
  await expect(mine.getByRole('listitem').filter({hasText: 'Service Saturday'}).getByRole('button', {name: 'Withdraw'})).toHaveCount(0);

  await page.screenshot({path: `test-results/absences-member-${test.info().project.name}.png`, fullPage: true});
  await expectNoSidewaysScroll(page);
});

test('officers approve or deny with a reason from the Absences tab', async ({page}) => {
  const posts: Request[] = [];
  await mock(page, {role: 'officer', posts});
  await page.goto('/');
  await page.getByRole('link',{name:'Officer Portal', exact: true}).click();
  await page.getByRole('navigation',{name:'Officer sections'}).getByRole('link',{name:/^Requests/}).click();
  await page.getByRole('link', {name: 'Absences 2'}).click();

  const region = page.getByRole('region', {name: 'Excused absence requests'});
  const items = region.getByRole('listitem');
  await expect(items).toHaveCount(2);
  await expect(items.filter({hasText: 'Cole Acker'})).toContainText('already counts as attended');

  await items.filter({hasText: 'Ben Hardy'}).getByRole('button', {name: 'Approve'}).click();
  await expect.poll(() => posts.find(p => p.url().endsWith('/api/officer/absences/q1/decide'))?.postDataJSON())
    .toEqual({approve: true, note: null});
  await expect(page.getByText('Approved: Ben Hardy, Chapter Meeting.')).toBeVisible();

  const cole = items.filter({hasText: 'Cole Acker'});
  await cole.getByRole('button', {name: 'Deny'}).click();
  await cole.getByLabel('Reason for denying (shown to the member)').fill('You checked in, so no excuse is needed');
  await cole.getByRole('button', {name: 'Deny request'}).click();
  await expect.poll(() => posts.find(p => p.url().endsWith('/api/officer/absences/q2/decide'))?.postDataJSON())
    .toEqual({approve: false, note: 'You checked in, so no excuse is needed'});

  await region.getByText('Recent decisions (1)').click();
  await expect(region).toContainText('Alex Member');
  await page.screenshot({path: `test-results/absences-officer-${test.info().project.name}.png`, fullPage: true});
});
