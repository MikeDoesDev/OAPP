import type {Page} from '@playwright/test';

// Demo data for browser tests. Synthetic people and events only; nothing here ships in the app.
export const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
export const daysAhead = (d: number) => new Date(Date.now() + d * 86400000).toISOString();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const pace = (status: string, expected = 4.2) => ({status, expectedByToday: expected, perWeekToCatchUp: 0.8, daysLeft: 30, dueOn: '2026-12-13'});
export const ev = (id: string, title: string, at: string, status: string, extra: Record<string, unknown> = {}) => ({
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

export function demoData(path: string, role: 'member' | 'officer' = 'officer'): unknown {
  const map: Record<string, unknown> = {
    '/api/me': {id: 'm', displayName: 'Alex Member', role},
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
      closed: false, password_required: false, mandatory: true, location: 'MSC', attendee_count: 0},
      {id: 'e2', semester_id: 's', title: 'Chapter Meeting', category: 'Service', points: 1, opens_at: daysAgo(5), closes_at: daysAgo(5),
        closed: true, password_required: true, mandatory: true, location: 'Rudder 301', attendee_count: 84}],
    '/api/officer/members': [{id: 'm', display_name: 'Alex Member', email: 'alex@example.com', active: true, service: 2, brotherhood: 3, leadership: 3,
      service_pace: 'AT_RISK', brotherhood_pace: 'COMPLETE', leadership_pace: 'ON_TRACK', unexcused: 0},
      ...members.map((m, i) => ({id: m.id, display_name: m.display_name, email: `${m.id}@example.com`, active: true, service: i % 7, brotherhood: i % 4, leadership: i % 5,
        service_pace: paces[i % 4], brotherhood_pace: paces[(i + 1) % 4], leadership_pace: paces[(i + 2) % 4], unexcused: i % 3}))],
    '/api/officer/absences': [{id: 'x1', title: 'Chapter Meeting', opens_at: daysAgo(5), reason: 'Sick with the flu', status: 'PENDING', submitted_at: daysAgo(4), decided_at: null,
      decision_note: null, decided_by_name: null, member_name: 'Ben Hardy', member_email: 'ben@example.com', attended: false}],
    '/api/officer/point-requests': [{id: 'q2', kind: 'OTHER', event_id: null, event_title: null, event_opens_at: null, category: 'Service', points: 2, activity_date: '2026-11-08',
      description: 'Food bank shift', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, approved_points: null, witness_name: null, decided_by_name: null,
      has_photo: false, member_name: 'Ben Hardy', member_email: 'ben@example.com'}],
    '/api/check-ins/demo': {id: 'n1', title: 'Ring Dunk Support', category: 'Brotherhood', points: 2, opens_at: daysAgo(0.02), closes_at: daysAhead(0.08),
      closed: false, password_required: true, mandatory: true, location: 'MSC 2400'},
    '/api/officer/events/e2/attendance': {validCount: 3, event: {id: 'e2', semester_id: 's', title: 'Chapter Meeting', category: 'Service', points: 1, opens_at: daysAgo(5), closes_at: daysAgo(4.9),
      closed: true, password_required: true, mandatory: true, location: 'Rudder 301', attendee_count: 84},
      attendance: names.slice(0, 4).map((n, i) => ({id: `at${i}`, member_id: `x${i}`, display_name: n, email: `x${i}@example.com`, category: 'Service', awarded_points: 1,
        recorded_at: daysAgo(5), source: i === 2 ? 'officer' : 'member', revoked: i === 3, reason: i === 2 ? 'Phone died at the door' : undefined}))},
    '/api/officer/members/x0': {member: {id: 'x0', display_name: 'Ben Hardy', email: 'x0@example.com', active: true, service: 0, brotherhood: 0, leadership: 0},
      progress: {categories: {Service: {earned: 2, required: 6, remaining: 4}, Brotherhood: {earned: 1, required: 3, remaining: 2}, Leadership: {earned: 0, required: 4, remaining: 4}}},
      attendance: [{id: 'h1', title: 'Fall Kickoff', category: 'Service', awarded_points: 2, recorded_at: daysAgo(40), revoked: false, source: 'member'}],
      changes: [{id: 'c1', action: 'ADJUSTMENT', category: 'Brotherhood', delta: 1, reason: 'Helped set up the tailgate', created_at: daysAgo(20), officer_name: 'Alex Member'}]},
    '/api/officer/invitations': [{id: 'i1', email: null, expires_at: daysAhead(5), uses: 3, max_uses: 50, revoked: false}],
    '/api/officer/join-requests': [{id: 'j1', email: 'newguy@example.com', display_name: 'Noah Newguy'}],
  };
  return map[path] ?? [];
}

export type MockOptions = {
  signedIn?: boolean;
  role?: 'member' | 'officer';
  /** Extra or replacement GET responses by path, e.g. {'/api/me/events': {...}}. */
  overrides?: Record<string, unknown>;
  /** Called for every non-GET request; return a JSON body, or undefined for the default {status: 'OK'}. */
  onWrite?: (path: string, body: unknown, method: string) => unknown;
};

/** Mocks the whole API with realistic demo data. Shared by the visual tour and feature specs. */
export async function mockApi(page: Page, options: MockOptions = {}) {
  const {signedIn = true, role = 'officer', overrides = {}, onWrite} = options;
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (!signedIn && path !== '/api/csrf') return route.fulfill({status: 401, json: {message: 'Sign in to continue.'}});
    if (request.method() !== 'GET') {
      let body: unknown = null;
      try { body = request.postDataJSON(); } catch { /* multipart */ }
      return route.fulfill({json: onWrite?.(path, body, request.method()) ?? (path.startsWith('/api/check-ins/') ? {status: 'ACCEPTED'} : {status: 'OK'})});
    }
    if (path in overrides) return route.fulfill({json: overrides[path]});
    if (path.includes('photo')) return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    return route.fulfill({json: demoData(path, role)});
  });
}
