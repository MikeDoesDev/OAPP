import type {Page} from '@playwright/test';

// Demo data for browser tests. Synthetic people and events only; nothing here ships in the app.
const shift = (from: Date, days: number) => new Date(from.getTime() + days * 86400000).toISOString();
export const daysAgo = (d: number) => shift(new Date(), -d);
export const daysAhead = (d: number) => shift(new Date(), d);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const pace = (status: string, expected = 4.2) => ({status, expectedByToday: expected, perWeekToCatchUp: 0.8, daysLeft: 30, dueOn: '2026-12-13'});
export const ev = (id: string, title: string, at: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, title, category: 'Service', points: 2, opens_at: at, closes_at: at, mandatory: false, location: 'MSC 2400', status,
  awarded_points: status === 'ATTENDED' ? 2 : null, absence_status: null, absence_note: null, can_request_absence: false, ...extra,
});
const profile = {id: 'm', display_name: 'Alex Member', displayName: 'Alex Member', email: 'alex@example.com', role: 'officer', major: 'Kinesiology',
  cc_year: 26, grad_month: 5, grad_year: 2028, birthday_month: 2, birthday_day: 14, phone: '9795550100', has_photo: false,
  socials: {instagram: 'alex.member', linkedin: 'alexmember'}, self: true};
const names = ['Ben Hardy', 'Carlos Reyes', 'Daniel Okafor', 'Ethan Brooks', 'Frank Liu', 'Grant Walker', 'Henry Patel', 'Isaac Moore'];
const members = names.map((n, i) => ({id: `x${i}`, display_name: n, role: i === 1 ? 'officer' : 'member', major: ['ISEN', 'Finance', 'Biology', 'CSCE'][i % 4],
  cc_year: 24 + (i % 4), grad_month: 5, grad_year: 2027 + (i % 3), has_photo: false}));
const paces = ['ON_TRACK', 'BEHIND', 'AT_RISK', 'COMPLETE'];
const gd = {calls: 3, callsRequired: 5, blitz: false, activitiesDone: 1, activitiesRequired: 3, complete: false,
  activities: [{key: 'gd1', name: 'Tabling at the MSC', on: '2026-11-03', source: 'EVENT'}], legacyActivities: []};
const setting = (key: string, group: string, label: string, kind: string, value: string, extra: Record<string, unknown> = {}) => ({
  key, group, label, help: 'What changes for members when this setting changes.', kind, value, defaultValue: value, options: [], min: 0, max: 100,
  updatedAt: null, updatedByName: null, ...extra});

/** A calendar day in Central Time, and the days around it, as the server counts weeks (T42). */
export const centralDay = (at: Date) => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Chicago'}).format(at);
export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const mondayOf = (day: string) => addDays(day, -((new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7));

/** One weekly goal (T42) as GET /api/group/{semester} answers it: yours, shared, "4 times this week" unless told otherwise. */
export const weeklyGoal = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id, member_id: 'm', display_name: 'Alex Member', title, kind: 'HABIT', visibility: 'GROUP', color: null as string | null, emoji: null as string | null,
  target: 4, boxes: [] as number[], due_on: null as string | null, completed_at: null as string | null, mine: true, photo_count: 0, ...extra,
});

export function demoData(path: string, role: 'member' | 'officer' = 'officer', now = new Date()): unknown {
  // Dates here count from `now`, so a spec that pins the page's clock gets data that agrees with it.
  const daysAgo = (d: number) => shift(now, -d);
  const daysAhead = (d: number) => shift(now, d);
  const today = centralDay(now);
  const weekOf = mondayOf(today);
  const map: Record<string, unknown> = {
    '/api/me': {id: 'm', displayName: 'Alex Member', role, positions: role === 'officer' ? ['admin'] : [], canAdmin: role === 'officer', adminExists: true},
    '/api/officer/positions/permissions': [
      {key: 'admin', title: 'Admin', locked: true, permissions: ['events_all', 'events_brotherhood', 'events_service', 'events_leadership', 'requests_all', 'requests_brotherhood', 'requests_service', 'requests_leadership', 'points_correct', 'gd', 'posts', 'challenges', 'roster', 'semesters', 'positions', 'finance']},
      {key: 'leadership', title: 'Leadership', locked: false, permissions: ['events_leadership', 'requests_leadership', 'challenges']},
      {key: 'president', title: 'President', locked: false, permissions: ['events_all', 'requests_all', 'points_correct', 'gd', 'posts', 'roster', 'semesters', 'positions', 'finance']},
      {key: 'treasurer', title: 'Treasurer', locked: false, permissions: ['finance']},
      {key: 'brotherhood', title: 'Brotherhood', locked: false, permissions: ['events_brotherhood', 'requests_brotherhood']}],
    '/api/officer/positions': [['admin', 'Admin'], ['president', 'President'], ['vice_president', 'Vice President'], ['treasurer', 'Treasurer'],
      ['brotherhood', 'Brotherhood'], ['service', 'Service'], ['social', 'Social'], ['fundraising', 'Fundraising']].map(([key, title]) => ({key, title})),
    '/api/csrf': {headerName: 'X-CSRF-TOKEN', token: 't'},
    '/api/semesters': [{id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'}],
    '/api/me/progress': {semester: {startsOn: '2026-08-24', endsOn: '2026-12-13'}, categories: {
      Service: {earned: 2, required: 6, remaining: 4, pace: pace('AT_RISK')},
      Brotherhood: {earned: 3, required: 3, remaining: 0, pace: pace('COMPLETE')},
      Leadership: {earned: 3, required: 4, remaining: 1, pace: pace('ON_TRACK', 2.8)}},
      gd, eligibility: 'POLICY_NOT_CONFIGURED', eligibilityRequiresGd: false},
    '/api/me/attendance': [
      {id: 'a1', title: 'Fall Kickoff', category: 'Service', awarded_points: 2, recorded_at: daysAgo(40), revoked: false, source: 'member'},
      {id: 'a2', title: 'Brotherhood Night', category: 'Brotherhood', awarded_points: 3, recorded_at: daysAgo(25), revoked: false, source: 'member'},
      {id: 'a3', title: 'Leadership Workshop', category: 'Leadership', awarded_points: 3, recorded_at: daysAgo(12), revoked: false, source: 'officer'}],
    '/api/me/changes': [],
    '/api/me/gd-requests': [
      {id: 'g1', kind: 'CALL', happened_on: '2026-11-05', contact_name: 'Jane Doe', company: 'Acme', event_id: null, event_title: null,
        other_name: null, details: 'Talked for ten minutes about a table.', status: 'PENDING', submitted_at: daysAgo(2), decided_at: null,
        decision_note: null, decided_by_name: null},
      {id: 'g2', kind: 'CALL', happened_on: '2026-11-01', contact_name: 'John Roe', company: null, event_id: null, event_title: null,
        other_name: null, details: 'He said to call back in spring.', status: 'DENIED', submitted_at: daysAgo(6), decided_at: daysAgo(5),
        decision_note: 'Please add who you spoke to.', decided_by_name: 'Pres Officer'}],
    '/api/gd/requests': [
      {id: 'g3', kind: 'BLITZ', happened_on: '2026-11-04', contact_name: null, company: null, event_id: null, event_title: null,
        other_name: 'Northgate shops', details: 'We visited six shops on Northgate and two agreed to sponsor a water station. '.repeat(3),
        status: 'PENDING', submitted_at: daysAgo(1), decided_at: null, decision_note: null, decided_by_name: null, member_name: 'Alex Member'}],
    '/api/me/payout': {method: 'VENMO', handle: 'alex-member'},
    '/api/me/reimbursements': [
      {id: 'f1', purpose: 'Snacks for MSC tabling', amount_cents: 2350, spent_on: '2026-12-01', payout_method: 'VENMO', payout_handle: 'alex-member',
        status: 'PENDING', submitted_at: daysAgo(1), decided_at: null, decision_note: null, decided_by_name: null, paid_at: null, paid_note: null, paid_by_name: null},
      {id: 'f2', purpose: 'Gas for Blitz run', amount_cents: 1800, spent_on: '2026-11-20', payout_method: 'VENMO', payout_handle: 'alex-member',
        status: 'PAID', submitted_at: daysAgo(10), decided_at: daysAgo(8), decision_note: null, decided_by_name: 'Tess Treasurer', paid_at: daysAgo(3), paid_note: 'Venmo sent', paid_by_name: 'Tess Treasurer'}],
    '/api/finance/reimbursements': [
      {id: 'f3', purpose: 'Water for Kyle Field cleanup', amount_cents: 4199, spent_on: '2026-11-30', payout_method: 'ZELLE', payout_handle: '9795550101',
        status: 'PENDING', submitted_at: daysAgo(2), decided_at: null, decision_note: null, decided_by_name: null, paid_at: null, paid_note: null, paid_by_name: null,
        member_name: 'Ben Hardy', member_id: 'x0', has_receipt: true},
      {id: 'f4', purpose: 'Banner printing', amount_cents: 6500, spent_on: '2026-11-25', payout_method: 'VENMO', payout_handle: 'carlos-r',
        status: 'APPROVED', submitted_at: daysAgo(5), decided_at: daysAgo(4), decision_note: null, decided_by_name: 'Alex Member', paid_at: null, paid_note: null, paid_by_name: null,
        member_name: 'Carlos Reyes', member_id: 'x1'}],
    '/api/me/events': {summary: {mandatoryHeld: 6, mandatoryAttended: 5, excused: 1, unexcused: 0, streak: 4, ratePercent: 83,
      recent: ['ATTENDED', 'ATTENDED', 'WAITING', 'EXCUSED', 'MISSED', 'ATTENDED', 'ATTENDED', 'ATTENDED'],
      semesterCounted: 7, semesterAttended: 6, semesterPercent: 86, highAttendance: true, highPercent: 80},
      events: [ev('p1', 'Chapter Meeting', daysAgo(5), 'ATTENDED', {mandatory: true}), ev('p2', 'Service at the Food Bank', daysAgo(9), 'MISSED', {can_request_absence: true}),
        ev('n1', 'Ring Dunk Support', daysAgo(0), 'OPEN', {category: 'Brotherhood'}),
        ev('u1', 'Firesides', daysAhead(4), 'UPCOMING', {mandatory: true, absence_status: 'PENDING', category: 'Brotherhood'}),
        ev('u2', 'Leadership Workshop II', daysAhead(9), 'UPCOMING', {category: 'Leadership', location: 'Zachry 102'}),
        ev('u3', 'Semi Formal', daysAhead(19), 'UPCOMING', {category: 'Brotherhood', points: 0, location: 'Hilton', restricted: true})]},
    '/api/me/absences': [{id: 'r1', title: 'Firesides', opens_at: daysAhead(4), reason: 'Exam', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, decided_by_name: null}],
    '/api/me/point-requests': [{id: 'q1', kind: 'OTHER', event_id: null, event_title: null, event_opens_at: null, category: 'Service', points: 2, activity_date: '2026-11-08',
      description: 'Food bank shift', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, approved_points: null, witness_name: null, decided_by_name: null, has_photo: false}],
    '/api/me/point-requests/officers': [{id: 'o', display_name: 'Pres Officer'}],
    '/api/me/profile': profile,
    '/api/members': [{id: 'm', display_name: 'Alex Member', role: 'officer', positions: 'Admin', major: 'Kinesiology', cc_year: 26, grad_month: 5, grad_year: 2028, has_photo: false},
      ...members.map(m => (m.id === 'x1' ? {...m, positions: 'President'} : m))],
    '/api/members/x0': {...profile, id: 'x0', display_name: 'Ben Hardy', role: 'member', email: undefined, phone: null, self: false},
    '/api/me/requirements': [{eventId: 'u3', title: 'Semi Formal', opensAt: daysAhead(19), location: 'Hilton', deadline: '2026-12-01', deadlinePassed: false,
      blockCheckIn: false, note: 'Required to buy a Semi ticket', standing: {qualifies: false, gdRequired: false, gdComplete: false, categories: [
        {category: 'Service', required: 6, earned: 2, short: 4}, {category: 'Brotherhood', required: 3, earned: 3, short: 0}, {category: 'Leadership', required: 4, earned: 3, short: 1}]}}],
    '/api/officer/events/e3/requirement': {set: true, requirement: {service_min: 6, brotherhood_min: 3, leadership_min: 4, gd_required: false, deadline: '2026-12-01',
      block_check_in: false, note: 'Required to buy a Semi ticket', updated_at: daysAgo(2), updated_by_name: 'Alex Member'}},
    '/api/officer/events/e3/qualifying': {deadline: '2026-12-01', deadlinePassed: false, qualifyingCount: 2, memberCount: 4, members: [
      {id: 'x5', display_name: 'Grant Walker', email: 'x5@example.com', qualifies: true, totalShort: 0, gdRequired: false, gdComplete: false,
        categories: [{category: 'Service', required: 6, earned: 7, short: 0}, {category: 'Brotherhood', required: 3, earned: 3, short: 0}, {category: 'Leadership', required: 4, earned: 4, short: 0}]},
      {id: 'x6', display_name: 'Henry Patel', email: 'x6@example.com', qualifies: true, totalShort: 0, gdRequired: false, gdComplete: false,
        categories: [{category: 'Service', required: 6, earned: 6, short: 0}, {category: 'Brotherhood', required: 3, earned: 4, short: 0}, {category: 'Leadership', required: 4, earned: 5, short: 0}]},
      {id: 'm', display_name: 'Alex Member', email: 'alex@example.com', qualifies: false, totalShort: 5, gdRequired: false, gdComplete: false,
        categories: [{category: 'Service', required: 6, earned: 2, short: 4}, {category: 'Brotherhood', required: 3, earned: 3, short: 0}, {category: 'Leadership', required: 4, earned: 3, short: 1}]},
      {id: 'x0', display_name: 'Ben Hardy', email: 'x0@example.com', qualifies: false, totalShort: 13, gdRequired: false, gdComplete: false,
        categories: [{category: 'Service', required: 6, earned: 0, short: 6}, {category: 'Brotherhood', required: 3, earned: 0, short: 3}, {category: 'Leadership', required: 4, earned: 0, short: 4}]}]},
    '/api/leadership/s/access': {manager: true},
    '/api/group/s': {assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'},
      members: [{id: 'm', display_name: 'Alex Member', has_photo: false}, {id: 'x0', display_name: 'Ben Hardy', has_photo: false}, {id: 'x1', display_name: 'Carlos Reyes', has_photo: false}],
      weekOf, today, copyable: 0,
      goals: [
        weeklyGoal('g3', 'Work out', {color: 'green', emoji: '💪', target: 4, boxes: [1, 2]}),
        weeklyGoal('g4', 'Pray', {color: 'royal', emoji: '🙏', target: 5, boxes: [1, 2, 3], visibility: 'ONLY_ME'}),
        weeklyGoal('g1', 'Finish studying', {kind: 'DONE', emoji: '📚', target: 1, due_on: addDays(weekOf, 6)}),
        weeklyGoal('g2', 'Run a half marathon', {member_id: 'x0', display_name: 'Ben Hardy', mine: false, kind: 'DONE', color: 'crimson', target: 1, due_on: addDays(weekOf, 6)})],
      feed: [
      {id: 'f1', kind: 'PROGRESS', body: null, delta: 1, ticked: true, created_at: daysAgo(0.1), member_id: 'm', display_name: 'Alex Member', has_photo: false,
        goal_id: 'g3', goal_title: 'Work out', goal_kind: 'HABIT', goal_target: 4, goal_progress: 2, cheers: 2, cheered: false},
      {id: 'f4', kind: 'COMMENT', body: 'Saturday at 7, river trail. Come along!', delta: null, created_at: daysAgo(0.2), member_id: 'x0', display_name: 'Ben Hardy', has_photo: false,
        goal_id: 'g2', goal_title: 'Run a half marathon', goal_kind: 'DONE', goal_target: 1, goal_progress: 0, cheers: 0, cheered: false},
      {id: 'f2', kind: 'COMMENT', body: 'You have got this. Long run Saturday?', delta: null, created_at: daysAgo(0.4), member_id: 'x1', display_name: 'Carlos Reyes', has_photo: false,
        goal_id: 'g2', goal_title: 'Run a half marathon', goal_kind: 'DONE', goal_target: 1, goal_progress: 0, cheers: 1, cheered: true},
      {id: 'f3', kind: 'CREATED', body: null, delta: null, created_at: daysAgo(2), member_id: 'x0', display_name: 'Ben Hardy', has_photo: false,
        goal_id: 'g2', goal_title: 'Run a half marathon', goal_kind: 'DONE', goal_target: 1, goal_progress: 0, cheers: 0, cheered: false}]},
    '/api/group/s/weeks': {weeks: [
      {week_of: addDays(weekOf, -7), done: 8, total: 10}, {week_of: addDays(weekOf, -14), done: 6, total: 9}],
      earlier: [{id: 'old1', title: 'Read 3 books', kind: 'COUNT', unit: 'TIMES', visibility: 'GROUP', emoji: null, target: 3, progress: 1,
        completed_at: null, archived: false, photo_count: 0}]},
    '/api/group/s/posts': [
      {id: 'p1', member_id: 'x0', display_name: 'Ben Hardy', has_photo: false, body: 'Lift at 6 tomorrow? Rec center, back side.', created_at: daysAgo(0.05), edited_at: null, mine: false,
        reactions: [{emoji: '💪', count: 2, mine: false, names: ['Carlos Reyes', 'Ben Hardy']}]},
      {id: 'p2', member_id: 'm', display_name: 'Alex Member', has_photo: false, body: 'Study room 204 is open till 10 if anyone needs it.', created_at: daysAgo(1), edited_at: daysAgo(0.9), mine: true,
        reactions: [{emoji: '👍', count: 1, mine: false, names: ['Ben Hardy']}]}],
    // Everyone does it, open now; and last week's group total.
    '/api/leadership/s/challenges': [
      {id: 'c1', title: 'Murph', instructions: '1 mile run, 100 pull-ups, 200 push-ups, 300 squats, 1 mile run. Scale what you need to.', format: 'completion',
        unit: 'completion', target: 1, starts_on: addDays(today, -1), ends_on: addDays(today, 5), scoring: 'CAPPED_AVERAGE', status: 'active', participating: true, my_progress: 0},
      {id: 'c0', title: 'Pounds lifted', instructions: 'Log the total you lifted each session.', format: 'count',
        unit: 'lb', target: null, starts_on: addDays(today, -8), ends_on: addDays(today, -2), scoring: 'TOTAL', status: 'past', participating: true, my_progress: 12000}],
    '/api/leadership/challenges/c1/standings': [
      {name: 'Group B', participants: 5, completed: 4, score: 80, total: 4, per_member: 0.8, mine: false, you: null},
      {name: 'Group A', participants: 4, completed: 2, score: 50, total: 2, per_member: 0.5, mine: true, you: 0},
      {name: 'Group C', participants: 6, completed: 3, score: 50, total: 3, per_member: 0.5, mine: false, you: null}],
    '/api/leadership/challenges/c1/logs': ['Carlos Reyes', 'Ben Hardy'].map((n, i) => ({id: `l${i}`, member_id: `x${1 - i}`, display_name: n, entry_date: today, amount: 1,
      note: null, created_at: now.toISOString(), voided_at: null, void_reason: null, voided_by_name: null, photo_id: null})),
    '/api/leadership/challenges/c0/standings': [
      {name: 'Group A', participants: 4, completed: 0, score: 0, total: 41000, per_member: 10250, mine: true, you: 12000},
      {name: 'Group B', participants: 5, completed: 0, score: 0, total: 29500, per_member: 5900, mine: false, you: null}],
    '/api/leadership/challenges/c0/logs': [],
    '/api/leadership/goals/g1/photos': [],
    '/api/leadership/goals/g2/photos': [],
    '/api/leadership/goals/g3/photos': [],
    '/api/leadership/goals/g4/photos': [],
    '/api/leadership/s/groups': [{id: 'g', name: 'Group A', member_id: 'm', display_name: 'Alex Member'}, {id: 'g2', name: 'Group B', member_id: 'x1', display_name: 'Ben Hardy'}],
    '/api/leadership/s/roster': [{id: 'm', display_name: 'Alex Member'}],
    '/api/leadership/s/officers': [],
    '/api/officer/roster': [{id: 'm', display_name: 'Alex Member', email: 'alex@example.com', role: 'officer', active: true},
      ...members.map(m => ({id: m.id, display_name: m.display_name, email: `${m.id}@example.com`, role: m.role, active: true}))],
    '/api/officer/events': [{id: 'e1', semester_id: 's', title: 'Firesides', category: 'Brotherhood', points: 2, opens_at: daysAhead(4), closes_at: daysAhead(4),
      closed: false, password_required: false, mandatory: true, location: 'MSC', attendee_count: 0},
      {id: 'e2', semester_id: 's', title: 'Chapter Meeting', category: 'Service', points: 1, opens_at: daysAgo(5), closes_at: daysAgo(5),
        closed: true, password_required: true, mandatory: true, location: 'Rudder 301', attendee_count: 84},
      {id: 'e3', semester_id: 's', title: 'Semi Formal', category: 'Brotherhood', points: 0, opens_at: daysAhead(19), closes_at: daysAhead(19.1),
        closed: false, password_required: false, mandatory: false, location: 'Hilton', attendee_count: 0, restricted: true}],
    '/api/officer/events/e3/attendance': {validCount: 0, attendance: [], event: {id: 'e3', semester_id: 's', title: 'Semi Formal', category: 'Brotherhood', points: 0,
      opens_at: daysAhead(19), closes_at: daysAhead(19.1), closed: false, password_required: false, mandatory: false, location: 'Hilton', attendee_count: 0}},
    '/api/officer/members': [{id: 'm', display_name: 'Alex Member', email: 'alex@example.com', active: true, service: 2, brotherhood: 3, leadership: 3,
      service_pace: 'AT_RISK', brotherhood_pace: 'COMPLETE', leadership_pace: 'ON_TRACK', unexcused: 0},
      ...members.map((m, i) => ({id: m.id, display_name: m.display_name, email: `${m.id}@example.com`, active: true, service: i % 7, brotherhood: i % 4, leadership: i % 5,
        service_pace: paces[i % 4], brotherhood_pace: paces[(i + 1) % 4], leadership_pace: paces[(i + 2) % 4], unexcused: i % 3}))],
    '/api/officer/absences': [{id: 'x1', title: 'Chapter Meeting', opens_at: daysAgo(5), reason: 'Sick with the flu', status: 'PENDING', submitted_at: daysAgo(4), decided_at: null,
      decision_note: null, decided_by_name: null, member_name: 'Ben Hardy', member_email: 'ben@example.com', attended: false}],
    '/api/officer/point-requests': [{id: 'q2', kind: 'OTHER', event_id: null, event_title: null, event_opens_at: null, category: 'Service', points: 2, activity_date: '2026-11-08',
      description: 'Food bank shift', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, approved_points: null, witness_name: null, decided_by_name: null,
      has_photo: false, member_name: 'Ben Hardy', member_email: 'ben@example.com'}],
    // The badge's count of the queues above: 1 point request, 1 absence, 1 GD request, 2 reimbursements (waiting and to pay).
    '/api/officer/waiting': {pointRequests: 1, absences: 1, gd: 1, reimbursements: 2, total: 5},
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
    '/api/officer/members/x0/standing': {semester: {startsOn: '2026-08-24', endsOn: '2026-12-13'}, categories: {
      Service: {earned: 2, required: 6, remaining: 4}, Brotherhood: {earned: 1, required: 3, remaining: 2}, Leadership: {earned: 0, required: 4, remaining: 4}},
      gd, eligibility: 'POLICY_NOT_CONFIGURED', eligibilityRequiresGd: false},
    '/api/officer/settings': [
      setting('eligibility.gd_required', 'Points rules', 'Is Gladiator Dash required for Semi eligibility?', 'CHOICE', 'NOT_CONFIGURED',
        {options: [{value: 'NOT_CONFIGURED', label: 'Not decided yet (members see "Policy not configured")'}, {value: 'REQUIRED', label: 'Yes'}, {value: 'NOT_REQUIRED', label: 'No'}]}),
      setting('gd.calls_required', 'Points rules', 'Gladiator Dash: calls required', 'NUMBER', '5'),
      setting('checkin.late_credit', 'Points rules', 'Credit for late check-ins', 'CHOICE', 'FULL',
        {options: [{value: 'FULL', label: 'Full points, labeled Late'}, {value: 'NONE', label: 'No points, labeled Late'}]}),
      setting('groups.attendance_visible', 'Privacy', "Group members can see each other's category progress", 'TOGGLE', 'false'),
      setting('session.idle_minutes', 'Sign-in', 'Sign out after this long without activity', 'CHOICE', '30',
        {options: [{value: '30', label: '30 minutes'}, {value: '1440', label: '1 day'}], updatedAt: daysAgo(2), updatedByName: 'Alex Member'}),
      setting('slack.channel_id', 'Slack channel posts', 'Slack channel ID', 'TEXT', 'C0123ABCD',
        {status: {message: "The app isn't in that channel: invite it with /invite @One Army Points", at: daysAgo(1)}})],
    '/api/officer/gd/activities': [{id: 'ga1', name: 'Blood drive', active: true, completions: 14}, {id: 'ga2', name: 'Tailgate setup', active: true, completions: 6},
      {id: 'ga0', name: 'Spring cleanup', active: false, completions: 3}],
    '/api/officer/gd/complete': {m: false, x0: true, x1: false, x2: true},
    '/api/officer/storage': {databaseBytes: 104857600, limitBytes: 1073741824, percentUsed: 9.8, photoBytes: 52428800, retentionDays: 0,
      photos: {'Profile photos': {count: 61, bytes: 9437184}, 'Goal photos': {count: 20, bytes: 5242880}, 'Challenge photos': {count: 88, bytes: 26214400}, 'Proof photos': {count: 41, bytes: 11534336}}},
    '/api/officer/dashboard': {atRisk: [{id: 'x2', display_name: 'Daniel Okafor', unexcused: 2}, {id: 'x5', display_name: 'Grant Walker', unexcused: 2}],
      pendingAbsences: 1, pendingRequests: 1, pendingJoins: 1,
      upcoming: [{id: 'e1', title: 'Firesides', opens_at: daysAhead(4), location: 'MSC'}], lastEvent: {id: 'e2', title: 'Chapter Meeting', attended: 84}},
    '/api/officer/roles': [{id: 'm', display_name: 'Alex Member', role: 'officer', active: true, leadership: true, positions: ['admin']},
      ...members.map(m => ({id: m.id, display_name: m.display_name, role: m.role, active: true, leadership: m.id === 'x3', positions: m.id === 'x1' ? ['president'] : []}))],
    '/api/officer/audit': {page: 0, size: 25, total: 4, actions: ['POINT_ADJUSTMENT', 'ABSENCE_APPROVED', 'OFFICER_GRANTED', 'SETTING_CHANGED'], rows: [
      {id: 'au1', source: 'points', action: 'POINT_ADJUSTMENT', detail: 'Brotherhood +1: Helped set up the tailgate', created_at: daysAgo(1), officer_name: 'Alex Member', member_name: 'Ben Hardy'},
      {id: 'au2', source: 'absence', action: 'ABSENCE_APPROVED', detail: 'Chapter Meeting: Sick with the flu', created_at: daysAgo(3), officer_name: 'Carlos Reyes', member_name: 'Ethan Brooks'},
      {id: 'au3', source: 'general', action: 'OFFICER_GRANTED', detail: 'Officer access granted.', created_at: daysAgo(6), officer_name: 'Alex Member', member_name: 'Carlos Reyes'},
      {id: 'au4', source: 'general', action: 'SETTING_CHANGED', detail: 'Sign out after this long without activity: 30 minutes → 1 day', created_at: daysAgo(8), officer_name: 'Alex Member', member_name: null}]},
    '/api/community/summary': {memberId: 'm', officer: role === 'officer', unread: 1, defaultAnonymous: false, defaultThreshold: 67},
    '/api/community/posts': [
      {id: 'bp1', title: 'Semi Formal tickets', body: 'Tickets go on sale Monday at chapter. Bring your student ID.\nDates must be registered by Dec 1.', author: 'Carlos Reyes',
        created_at: daysAgo(0.2), updated_at: daysAgo(0.2), pinned: true, unread: true, replyCount: 1,
        reactions: [{reaction: 'like', count: 12, mine: false}, {reaction: 'celebrate', count: 4, mine: true}],
        replies: [{id: 'br1', body: 'Can we pay with Venmo?', author: 'Ben Hardy', author_id: 'x0', created_at: daysAgo(0.1)}]},
      {id: 'bp2', title: 'Service Saturday recap', body: 'Thank you to the 31 men who showed up at the food bank.', author: 'Alex Member',
        created_at: daysAgo(3), updated_at: daysAgo(3), pinned: false, unread: false, replyCount: 0, reactions: [{reaction: 'thanks', count: 9, mine: false}], replies: []}],
    '/api/community/polls': [
      {id: 'po1', question: 'Which Saturday works for the retreat?', opens_at: daysAgo(1), closes_at: daysAhead(3), anonymous: false, hide_until_close: false,
        threshold: null, status: 'open', voted: false, resultsVisible: true, total: 23,
        options: [{id: 'o1', label: 'January 23', count: 14, voters: [{id: 'x0', name: 'Ben Hardy'}, {id: 'x1', name: 'Carlos Reyes'}]}, {id: 'o2', label: 'January 30', count: 9, voters: [{id: 'x2', name: 'Daniel Okafor'}]}]},
      {id: 'po2', question: 'Amend the bylaws to add a Social chair?', opens_at: daysAgo(9), closes_at: daysAgo(2), anonymous: true, hide_until_close: true,
        threshold: 67, status: 'closed', voted: true, resultsVisible: true, total: 60, outcome: 'passed',
        options: [{id: 'y', label: 'Yes', count: 47}, {id: 'n', label: 'No', count: 13}]}],
    '/api/community/documents': [{id: 'd1', title: 'Constitution', category: 'Organization', url: 'https://example.org/constitution'},
      {id: 'd2', title: 'Fall point tracker (archive)', category: 'Points', url: 'https://example.org/sheet'},
      {id: 'd3', title: 'New member slides', category: 'Onboarding', url: 'https://example.org/slides'}],
    '/api/me/notifications': {unreadCount: 2, items: [
      {key: 'n1', type: 'REQUEST_DECISION', title: 'Your point request was approved: +2 Service', href: '/attendance', occurredAt: daysAgo(0.1), read: false},
      {key: 'n2', type: 'MANDATORY_EVENT', title: 'Firesides is in 4 days (mandatory)', href: '/events/u1', occurredAt: daysAgo(0.3), read: false},
      {key: 'n3', type: 'POST', title: 'New post: Service Saturday recap', href: '/more/bulletin', occurredAt: daysAgo(3), read: true}]},
    '/api/me/notifications/preferences': {REQUEST_DECISION: true, POST: true, POLL: true, MANDATORY_EVENT: true, RECAP: true},
    '/api/me/calendar-feed': {enabled: false, semesterId: null},
    '/api/push/config': {enabled: false, publicKey: null},
    '/api/leadership/s/audit': [
      {id: 'la1', action: 'publish', actor_name: 'Alex Member', subject_name: 'Murph', detail: null, created_at: daysAgo(6)},
      {id: 'la2', action: 'appoint', actor_name: 'Carlos Reyes', subject_name: 'Ethan Brooks', detail: null, created_at: daysAgo(20)}],
    '/api/leadership/s/group-progress': {visible: false, members: []},
    '/api/me/work': {work: null, industries: ['Banking and finance', 'Energy: oil and gas', 'Software and technology'],
      metros: [{id: 'houston', name: 'Houston', state: 'TX'}, {id: 'dallas', name: 'Dallas–Fort Worth', state: 'TX'}, {id: 'austin', name: 'Austin', state: 'TX'}]},
    '/api/alumni/map': [],
    '/api/officer/graduates': [],
    '/api/officer/invitations': [
      {id: 'i1', email: null, kind: 'group', expires_at: daysAhead(5), uses: 3, max_uses: 50, pending: 2, revoked: false, state: 'active', link_kind: 'signed', created_at: daysAgo(9), created_by_name: 'Sam Officer'},
      {id: 'i2', email: null, kind: 'group', expires_at: daysAhead(20), uses: 12, max_uses: 50, pending: 0, revoked: false, state: 'active', link_kind: 'legacy', created_at: daysAgo(40), created_by_name: 'Sam Officer'},
      {id: 'i3', email: 'new.member@tamu.edu', kind: 'personal', expires_at: daysAgo(1), uses: 0, max_uses: 1, pending: 0, revoked: false, state: 'expired', link_kind: 'signed', created_at: daysAgo(15), created_by_name: 'Sam Officer'}],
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
  /** Pins the page's clock to this time and dates the demo data from it. Leave out to use the real clock. */
  now?: Date;
};

/** Mocks the whole API with realistic demo data. Shared by the visual tour and feature specs. */
export async function mockApi(page: Page, options: MockOptions = {}) {
  const {signedIn = true, role = 'officer', overrides = {}, onWrite, now} = options;
  if (now) await page.clock.setFixedTime(now);
  await page.route('**/api/**', route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (!signedIn && path !== '/api/csrf') return route.fulfill({status: 401, json: {message: 'Sign in to continue.'}});
    if (request.method() !== 'GET') {
      let body: unknown = null;
      try { body = request.postDataJSON(); } catch { /* multipart */ }
      return route.fulfill({json: onWrite?.(path, body, request.method()) ?? (path.startsWith('/api/check-ins/') ? {status: 'ACCEPTED'} : {status: 'OK'})});
    }
    // An override can name a query too ('/api/members?semester=s'); it wins over the bare path.
    if (path + url.search in overrides) return route.fulfill({json: overrides[path + url.search]});
    if (path in overrides) return route.fulfill({json: overrides[path]});
    if (path.includes('photo')) return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    return route.fulfill({json: demoData(path, role, now)});
  });
}
