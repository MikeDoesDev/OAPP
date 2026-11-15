import {test, type Page} from '@playwright/test';

// Visual tour: screenshots every screen with realistic demo data, for design review.
// Skipped in normal runs. Run with:  TOUR=1 TOUR_OUT=<folder> npx playwright test e2e/tour.spec.ts
test.skip(!process.env.TOUR, 'visual tour runs only with TOUR=1');

const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
const daysAhead = (d: number) => new Date(Date.now() + d * 86400000).toISOString();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const pace = (status: string, expected = 4.2) => ({status, expectedByToday: expected, perWeekToCatchUp: 0.8, daysLeft: 30, dueOn: '2026-12-13'});
const ev = (id: string, title: string, at: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, title, category: 'Service', points: 2, opens_at: at, closes_at: at, mandatory: false, location: 'MSC 2400', status,
  awarded_points: status === 'ATTENDED' ? 2 : null, absence_status: null, absence_note: null, can_request_absence: false, ...extra,
});
const profile = {id: 'm', display_name: 'Alex Member', displayName: 'Alex Member', email: 'alex@example.com', role: 'officer', major: 'Kinesiology',
  cc_year: 26, grad_month: 5, grad_year: 2028, birthday_month: 2, birthday_day: 14, phone: '9795550100', phone_visible: true, has_photo: false,
  socials: {instagram: 'alex.member', linkedin: 'alexmember'}, self: true};
const names = ['Ben Hardy', 'Carlos Reyes', 'Daniel Okafor', 'Ethan Brooks', 'Frank Liu', 'Grant Walker', 'Henry Patel', 'Isaac Moore'];
const members = names.map((n, i) => ({id: `x${i}`, display_name: n, role: i === 1 ? 'officer' : 'member', major: ['ISEN', 'Finance', 'Biology', 'CSCE'][i % 4],
  cc_year: 24 + (i % 4), grad_month: 5, grad_year: 2027 + (i % 3), has_photo: false}));
const paces = ['ON_TRACK', 'BEHIND', 'AT_RISK', 'COMPLETE'];

function data(path: string): unknown {
  const map: Record<string, unknown> = {
    '/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer'},
    '/api/csrf': {headerName: 'X-CSRF-TOKEN', token: 't'},
    '/api/semesters': [{id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'}],
    '/api/me/progress': {semester: {startsOn: '2026-08-24', endsOn: '2026-12-13'}, categories: {
      Service: {earned: 2, required: 6, remaining: 4, pace: pace('AT_RISK')},
      Brotherhood: {earned: 3, required: 3, remaining: 0, pace: pace('COMPLETE')},
      Leadership: {earned: 3, required: 4, remaining: 1, pace: pace('ON_TRACK', 2.8)}}},
    '/api/me/attendance': [
      {id: 'a1', title: 'Fall Kickoff', category: 'Service', awarded_points: 2, recorded_at: daysAgo(40), revoked: false, source: 'member'},
      {id: 'a2', title: 'Brotherhood Night', category: 'Brotherhood', awarded_points: 3, recorded_at: daysAgo(25), revoked: false, source: 'member'},
      {id: 'a3', title: 'Leadership Workshop', category: 'Leadership', awarded_points: 3, recorded_at: daysAgo(12), revoked: false, source: 'officer'}],
    '/api/me/changes': [],
    '/api/me/events': {summary: {mandatoryHeld: 6, mandatoryAttended: 5, excused: 1, unexcused: 0, streak: 4, ratePercent: 83,
      lastTen: ['ATTENDED', 'ATTENDED', 'EXCUSED', 'ATTENDED', 'MISSED', 'ATTENDED', 'ATTENDED', 'ATTENDED']},
      events: [ev('p1', 'Chapter Meeting', daysAgo(5), 'ATTENDED', {mandatory: true}), ev('p2', 'Service at the Food Bank', daysAgo(9), 'MISSED', {can_request_absence: true}),
        ev('n1', 'Ring Dunk Support', daysAgo(0), 'OPEN', {category: 'Brotherhood'}),
        ev('u1', 'Firesides', daysAhead(4), 'UPCOMING', {mandatory: true, absence_status: 'PENDING', category: 'Brotherhood'}),
        ev('u2', 'Leadership Workshop II', daysAhead(9), 'UPCOMING', {category: 'Leadership', location: 'Zachry 102'})]},
    '/api/me/absences': [{id: 'r1', title: 'Firesides', opens_at: daysAhead(4), reason: 'Exam', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, decided_by_name: null}],
    '/api/me/point-requests': [{id: 'q1', kind: 'OTHER', event_id: null, event_title: null, event_opens_at: null, category: 'Service', points: 2, activity_date: '2026-11-08',
      description: 'Food bank shift', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, approved_points: null, witness_name: null, decided_by_name: null, has_photo: false}],
    '/api/me/point-requests/officers': [{id: 'o', display_name: 'Pres Officer'}],
    '/api/me/profile': profile,
    '/api/members': [{id: 'm', display_name: 'Alex Member', role: 'officer', major: 'Kinesiology', cc_year: 26, grad_month: 5, grad_year: 2028, has_photo: false}, ...members],
    '/api/members/x0': {...profile, id: 'x0', display_name: 'Ben Hardy', role: 'member', email: undefined, phone: null, phone_visible: false, self: false},
    '/api/leadership/s/access': {manager: true},
    '/api/leadership/s/my-group': {assigned: true, memberId: 'm', group: {name: 'Group A'}, members: [{display_name: 'Alex Member'}, {display_name: 'Ben Hardy'}, {display_name: 'Carlos Reyes'}],
      goals: [{id: 'g1', member_id: 'm', display_name: 'Alex Member', title: 'Read 3 books', target: 3, progress: 1, due_on: '2026-12-01'},
        {id: 'g2', member_id: 'x0', display_name: 'Ben Hardy', title: 'Run a half marathon', target: 1, progress: 0, due_on: '2026-12-10'}], updates: []},
    '/api/leadership/s/challenges': [{id: 'c1', title: 'Nickels and dimes', instructions: '10 pushups and 5 pullups each minute.', format: 'rounds', unit: 'rounds',
      target: 20, starts_on: '2026-11-09', ends_on: '2026-11-15', status: 'active', participating: true, my_progress: 12}],
    '/api/leadership/challenges/c1/standings': [{name: 'Group A', participants: 3, completed: 1, score: 30}, {name: 'Group B', participants: 3, completed: 0, score: 22}],
    '/api/leadership/challenges/c1/logs': [],
    '/api/leadership/goals/g1/photos': [],
    '/api/leadership/goals/g2/photos': [],
    '/api/leadership/s/groups': [{id: 'g', name: 'Group A', display_name: 'Alex Member'}],
    '/api/leadership/s/roster': [{id: 'm', display_name: 'Alex Member'}],
    '/api/leadership/s/officers': [],
    '/api/officer/roster': [{id: 'm', display_name: 'Alex Member', email: 'alex@example.com', role: 'officer', active: true},
      ...members.map(m => ({id: m.id, display_name: m.display_name, email: `${m.id}@example.com`, role: m.role, active: true}))],
    '/api/officer/events': [{id: 'e1', semester_id: 's', title: 'Firesides', category: 'Brotherhood', points: 2, opens_at: daysAhead(4), closes_at: daysAhead(4),
      closed: false, password_required: false, mandatory: true, location: 'MSC', attendance_count: 0},
      {id: 'e2', semester_id: 's', title: 'Chapter Meeting', category: 'Service', points: 1, opens_at: daysAgo(5), closes_at: daysAgo(5),
        closed: true, password_required: true, mandatory: true, location: 'Rudder 301', attendance_count: 84}],
    '/api/officer/members': [{id: 'm', display_name: 'Alex Member', email: 'alex@example.com', active: true, service: 2, brotherhood: 3, leadership: 3,
      service_pace: 'AT_RISK', brotherhood_pace: 'COMPLETE', leadership_pace: 'ON_TRACK', unexcused: 0},
      ...members.map((m, i) => ({id: m.id, display_name: m.display_name, email: `${m.id}@example.com`, active: true, service: i % 7, brotherhood: i % 4, leadership: i % 5,
        service_pace: paces[i % 4], brotherhood_pace: paces[(i + 1) % 4], leadership_pace: paces[(i + 2) % 4], unexcused: i % 3}))],
    '/api/officer/absences': [{id: 'x1', title: 'Chapter Meeting', opens_at: daysAgo(5), reason: 'Sick with the flu', status: 'PENDING', submitted_at: daysAgo(4), decided_at: null,
      decision_note: null, decided_by_name: null, member_name: 'Ben Hardy', member_email: 'ben@example.com', attended: false}],
    '/api/officer/point-requests': [{id: 'q2', kind: 'OTHER', event_id: null, event_title: null, event_opens_at: null, category: 'Service', points: 2, activity_date: '2026-11-08',
      description: 'Food bank shift', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, approved_points: null, witness_name: null, decided_by_name: null,
      has_photo: false, member_name: 'Ben Hardy', member_email: 'ben@example.com'}],
    '/api/officer/invitations': [],
    '/api/officer/join-requests': [],
  };
  return map[path] ?? [];
}

async function mock(page: Page, signedIn = true) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.includes('photo') && route.request().method() === 'GET') return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    if (!signedIn && path === '/api/me') return route.fulfill({status: 401, json: {message: 'Sign in to continue.'}});
    return route.fulfill({json: data(path)});
  });
}

const theme = process.env.TOUR_THEME === 'dark' ? 'dark' : 'light';

test('visual tour', async ({page}) => {
  test.setTimeout(120000);
  const out = process.env.TOUR_OUT ?? 'tour';
  const project = test.info().project.name;
  let n = 0;
  const shot = async (name: string) => {
    await page.waitForTimeout(300);
    await page.screenshot({path: `${out}/${project}-${theme}-${String(++n).padStart(2, '0')}-${name}.png`, fullPage: true});
  };
  const nav = (name: string) => page.getByRole('button', {name, exact: true}).first().click();
  await page.addInitScript(t => { try { localStorage.setItem('theme', t); localStorage.setItem('install-hint-dismissed', '1'); } catch { /* ignore */ } }, theme);

  await mock(page, false);
  await page.goto('/');
  await shot('sign-in');
  await page.unroute('**/api/**');
  await mock(page, true);
  await page.goto('/');
  await page.getByRole('heading', {level: 1}).first().waitFor();
  await shot('progress');
  await nav('Events');
  await shot('events');
  await page.getByRole('button', {name: 'My attendance'}).last().click();
  await shot('attendance');
  await nav('My Group');
  await shot('group');
  await page.getByRole('button', {name: 'Leadership Portal'}).click();
  await shot('leadership');
  await nav('Me');
  await shot('me');
  await page.getByRole('button', {name: 'Member directory'}).click();
  await shot('members');
  await page.getByRole('button', {name: /Ben Hardy/}).click();
  await shot('member-profile');
  await nav('Officer Portal');
  await shot('officer-events');
  for (const tab of ['Member points', 'Roster', 'Absences', 'Requests']) {
    await page.getByRole('button', {name: new RegExp(`^${tab}`)}).first().click();
    await shot(`officer-${tab.toLowerCase().replace(' ', '-')}`);
  }
});
