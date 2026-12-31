import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {addDays, centralDay, mondayOf, weeklyGoal} from './support/demo';
import {openMe, openOfficerPortal} from './support/nav';

// Accessibility scan of every screen against WCAG 2.1 A/AA, in light and dark themes.
// Synthetic data only. Fails on any violation and prints a readable summary.

const daysAgo = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
const daysAhead = (d: number) => new Date(Date.now() + d * 86400000).toISOString();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const pace = (status: string) => ({status, expectedByToday: 4.2, perWeekToCatchUp: 0.8, daysLeft: 30, dueOn: '2026-12-13'});
const ev = (id: string, title: string, at: string, status: string, extra: Record<string, unknown> = {}) => ({
  id, title, category: 'Service', points: 2, opens_at: at, closes_at: at, mandatory: false, location: 'MSC 2400', status,
  awarded_points: status === 'ATTENDED' ? 2 : null, absence_status: null, absence_note: null, can_request_absence: false, ...extra,
});
const profile = {id: 'm', display_name: 'Alex Member', displayName: 'Alex Member', email: 'alex@example.com', role: 'officer', major: 'Kinesiology',
  cc_year: 26, grad_month: 5, grad_year: 2028, birthday_month: 2, birthday_day: 14, phone: '9795550100', has_photo: false,
  socials: {instagram: 'alex.member'}, self: true,
  // Partly shared (T25), so the Privacy switch is scanned in its mixed state.
  sharing: {email: true, phone: false, payout: false}, payout: {method: 'VENMO', handle: 'alex-member'},
  contact: {emails: ['alex@example.com'], phone: null, payout: null}};

function data(path: string): unknown {
  const map: Record<string, unknown> = {
    '/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer'},
    '/api/csrf': {headerName: 'X-CSRF-TOKEN', token: 't'},
    '/api/semesters': [{id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'}],
    '/api/me/progress': {semester: {startsOn: '2026-08-24', endsOn: '2026-12-13'}, categories: {
      Service: {earned: 2, required: 6, remaining: 4, pace: pace('AT_RISK')},
      Brotherhood: {earned: 3, required: 3, remaining: 0, pace: pace('COMPLETE')},
      Leadership: {earned: 3, required: 4, remaining: 1, pace: pace('BEHIND')}}},
    '/api/me/attendance': [{id: 'a1', title: 'Fall Kickoff', category: 'Service', awarded_points: 2, recorded_at: daysAgo(20), revoked: false, source: 'member'}],
    '/api/me/changes': [],
    '/api/me/events': {summary: {mandatoryHeld: 3, mandatoryAttended: 2, excused: 0, unexcused: 1, streak: 1, ratePercent: 67, recent: ['ATTENDED', 'MISSED', 'ATTENDED']},
      events: [ev('p1', 'Chapter Meeting', daysAgo(5), 'MISSED', {mandatory: true, can_request_absence: true}), ev('n1', 'Ring Dunk', daysAgo(0), 'OPEN'),
        ev('u1', 'Firesides', daysAhead(4), 'UPCOMING', {mandatory: true, absence_status: 'PENDING'})]},
    '/api/me/absences': [{id: 'r1', title: 'Firesides', opens_at: daysAhead(4), reason: 'Exam', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, decided_by_name: null}],
    '/api/me/point-requests': [{id: 'q1', kind: 'OTHER', event_id: null, event_title: null, event_opens_at: null, category: 'Service', points: 2, activity_date: '2026-11-08',
      description: 'Food bank', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, approved_points: null, witness_name: null, decided_by_name: null, has_photo: false}],
    '/api/me/point-requests/officers': [{id: 'o', display_name: 'Pres Officer'}],
    '/api/me/profile': profile,
    '/api/members': [{id: 'm', display_name: 'Alex Member', role: 'officer', major: 'Kinesiology', cc_year: 26, grad_month: 5, grad_year: 2028, has_photo: false},
      {id: 'b', display_name: 'Ben Hardy', role: 'member', major: 'ISEN', cc_year: 25, grad_month: null, grad_year: null, has_photo: true}],
    '/api/members/b': {...profile, id: 'b', display_name: 'Ben Hardy', role: 'member', email: undefined, phone: undefined, sharing: undefined, payout: undefined, has_photo: true, self: false,
      contact: {emails: ['ben.hardy.longer.address@example.com'], phone: '9795550188', payout: {method: 'ZELLE', handle: 'ben@bank.example'}}},
    '/api/leadership/s/access': {manager: true},
    '/api/group/s': {assigned: true, memberId: 'm', group: {id: 'g', name: 'Group A'}, members: [{id: 'm', display_name: 'Alex Member', has_photo: false}],
      goals: [weeklyGoal('g1', 'Work out', {boxes: [1, 2]}), weeklyGoal('g2', 'Finish studying', {kind: 'DONE', target: 1, due_on: addDays(mondayOf(centralDay(new Date())), 6)})],
      feed: [{id: 'f1', kind: 'PROGRESS', body: null, delta: 1, ticked: true, created_at: daysAgo(1), member_id: 'm', display_name: 'Alex Member', has_photo: false,
        goal_id: 'g1', goal_title: 'Work out', goal_kind: 'HABIT', goal_target: 4, goal_progress: 2, cheers: 1, cheered: false}]},
    '/api/leadership/s/challenges': [
      {id: 'c1', title: 'Nickels and dimes', instructions: '10 pushups and 5 pullups each minute.', format: 'rounds', unit: 'rounds',
        target: 20, starts_on: '2026-11-09', ends_on: '2026-11-15', scoring: 'TOTAL', status: 'active', participating: true, my_progress: 12},
      {id: 'c2', title: 'Murph', instructions: 'Run, pull, push, squat, run.', format: 'completion', unit: 'completion',
        target: 1, starts_on: '2026-11-10', ends_on: '2026-11-16', scoring: 'CAPPED_AVERAGE', status: 'active', participating: true, my_progress: 1}],
    '/api/leadership/challenges/c2/standings': [{name: 'Group A', participants: 2, completed: 1, score: 50, mine: true, you: 1},
      {name: 'Group B', participants: 2, completed: 0, score: 0, mine: false, you: null}],
    '/api/leadership/challenges/c2/logs': [],
    '/api/leadership/challenges/c1/standings': [{name: 'Group A', participants: 2, completed: 0, score: 30, total: 18, per_member: 9, mine: true, you: 12},
      {name: 'Group B', participants: 2, completed: 0, score: 10, total: 6, per_member: 3, mine: false, you: null}],
    '/api/leadership/challenges/c1/logs': [],
    '/api/group/s/weeks': {weeks: [{week_of: '2026-11-30', done: 8, total: 10}], earlier: [{id: 'old1', title: 'Read 3 books', kind: 'COUNT', unit: 'TIMES', visibility: 'GROUP', emoji: null, target: 3, progress: 1, completed_at: null, archived: false, photo_count: 0}]},
    '/api/leadership/goals/g1/photos': [],
    '/api/leadership/s/groups': [{id: 'g', name: 'Group A', display_name: 'Alex Member'}],
    '/api/leadership/s/roster': [{id: 'm', display_name: 'Alex Member'}],
    '/api/leadership/s/officers': [],
    '/api/officer/roster': [{id: 'm', display_name: 'Alex Member', email: 'alex@example.com', role: 'officer', active: true}],
    '/api/officer/events': [{id: 'e1', semester_id: 's', title: 'Firesides', category: 'Service', points: 2, opens_at: daysAhead(4), closes_at: daysAhead(4),
      closed: false, password_required: false, mandatory: true, location: 'MSC', attendance_count: 0}],
    '/api/officer/members': [{id: 'm', display_name: 'Alex Member', email: 'alex@example.com', active: true, service: 2, brotherhood: 3, leadership: 3,
      service_pace: 'AT_RISK', brotherhood_pace: 'COMPLETE', leadership_pace: 'BEHIND', unexcused: 1}],
    '/api/officer/absences': [{id: 'x1', title: 'Chapter Meeting', opens_at: daysAgo(5), reason: 'Sick', status: 'PENDING', submitted_at: daysAgo(4), decided_at: null,
      decision_note: null, decided_by_name: null, member_name: 'Ben Hardy', member_email: 'ben@example.com', attended: false}],
    '/api/officer/point-requests': [{id: 'q2', kind: 'OTHER', event_id: null, event_title: null, event_opens_at: null, category: 'Service', points: 2, activity_date: '2026-11-08',
      description: 'Food bank', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, approved_points: null, witness_name: null, decided_by_name: null,
      has_photo: false, member_name: 'Ben Hardy', member_email: 'ben@example.com'}],
    '/api/officer/invitations': [],
    '/api/officer/join-requests': [],
    // An event whose QR code is on a screen (T10), for the officer event page and its display screen.
    '/api/officer/events/e1/attendance': {validCount: 12, attendance: [], event: {id: 'e1', semester_id: 's', title: 'Firesides', category: 'Service', points: 2,
      opens_at: daysAgo(0.01), closes_at: daysAhead(0.1), closed: false, password_required: false, mandatory: true, location: 'MSC', attendee_count: 12, qr_mode: 'ROTATING'}},
    '/api/check-ins/t': {id: 'p1', title: 'Chapter Meeting', category: 'Service', points: 2, opens_at: daysAgo(0.01), closes_at: daysAhead(0.05),
      closed: false, password_required: false, mandatory: true, location: 'MSC 2400'},
    '/api/officer/events/e1/rotating': {url: 'https://example.test/check-in/t?c=ABCDEFGH', expiresAt: new Date(Date.now() + 20000).toISOString(), serverTime: new Date().toISOString()},
  };
  return map[path] ?? [];
}

async function mock(page: Page, signedIn = true) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if ((path.includes('photo') || path.endsWith('/qr')) && route.request().method() === 'GET') return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    if (!signedIn && path === '/api/me') return route.fulfill({status: 401, json: {message: 'Sign in to continue.'}});
    return route.fulfill({json: data(path)});
  });
}

type Finding = {screen: string; id: string; impact: string | null | undefined; help: string; targets: string[]};

async function scan(page: Page, screen: string, findings: Finding[]) {
  await page.waitForTimeout(250); // let polling-driven content settle
  // Let fades finish (e.g. the phone top bar fading as My record scrolls into view), so nothing is checked half-faded.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((a) => a.effect?.getTiming().iterations !== Infinity) // skip looping shimmers and spinners
    .map((a) => a.finished.catch(() => undefined))));
  // Folded sections (mobile-ux-plan items 10-11) are scanned open, so what's inside is checked too.
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>('.fold details').forEach((d) => { d.open = true; }));
  const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  for (const v of result.violations) {
    findings.push({screen, id: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 4).map(n => n.target.join(' '))});
  }
}

async function nav(page: Page, name: string) {
  // Me is your photo (phones) or your name (desktop sidebar); the Officer Portal is in More on phones.
  if (name === 'Me') return openMe(page);
  if (name === 'Officer Portal') return openOfficerPortal(page);
  await page.getByRole('link', {name, exact: true}).first().click();
}

for (const theme of ['light', 'dark'] as const) {
  test(`every screen passes WCAG 2.1 AA (${theme})`, async ({page}) => {
    test.setTimeout(120000);
    const mobile = test.info().project.name === 'mobile';
    const findings: Finding[] = [];
    await page.addInitScript(t => { try { localStorage.setItem('theme', t); localStorage.setItem('install-hint-dismissed', '0'); localStorage.setItem('first-opened', '2026-01-01'); } catch { /* ignore */ } }, theme);

    await mock(page, false);
    await page.goto('/');
    await expect(page.getByRole('heading', {name: /Your attendance/})).toBeVisible();
    await scan(page, 'sign-in', findings);
    // The public privacy notice (T4) is read signed out too.
    await page.goto('/privacy');
    await expect(page.getByRole('heading', {name: 'Privacy notice'})).toBeVisible();
    await scan(page, 'privacy notice', findings);

    await page.unroute('**/api/**');
    await mock(page, true);
    await page.goto('/');
    await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
    await scan(page, 'progress', findings);

    await nav(page, 'Events');
    await expect(page.getByRole('heading', {name: 'Events', level: 1})).toBeVisible();
    await scan(page, 'events: week', findings);
    await page.getByRole('radio', {name: 'Day', exact: true}).click();
    await scan(page, 'events: day', findings);
    await page.getByRole('radio', {name: 'List'}).click();
    await scan(page, 'events', findings);
    await page.getByRole('button', {name: 'Request excused absence'}).first().click();
    await scan(page, 'events: excuse form', findings);
    await page.keyboard.press('Escape');
    await page.getByRole('radio', {name: 'Month'}).click();
    await scan(page, 'events: calendar', findings);
    await page.getByRole('radio', {name: 'List'}).click();
    await page.getByRole('listitem').getByRole('link').first().click();
    await scan(page, 'event detail', findings);
    await page.getByRole('link', {name: 'Events'}).first().click();

    // My attendance is now the My record section of Progress (Phase 1); its old address still lands there.
    await page.goto('/attendance');
    const myRecord = page.getByRole('region', {name: 'My record'});
    await expect(myRecord).toBeVisible();
    // The page scrolls itself to My record a moment after it shows. On phones that scroll fades out the top bar's
    // semester picker; scanning halfway through the fade reads its half-transparent text as low contrast.
    await expect(myRecord).toBeInViewport();
    if (mobile) {
      await expect(page.locator('html')).toHaveAttribute('data-topbar', 'faded');
      await expect.poll(() => page.locator('.topbar .semester-label').evaluate(el => getComputedStyle(el).opacity)).toBe('0');
    }
    await scan(page, 'my record', findings);
    await page.getByRole('button', {name: 'Request points'}).click();
    await scan(page, 'my attendance: request points form', findings);
    await page.keyboard.press('Escape');

    await nav(page, 'My Group');
    await expect(page.getByRole('heading', {name: 'My Group', level: 1})).toBeVisible();
    await scan(page, 'my group', findings);
    await page.getByRole('button', {name: 'Add a goal'}).click();
    await page.getByRole('dialog').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    await scan(page, 'my group: add a goal', findings);
    await page.keyboard.press('Escape');
    await page.getByRole('link', {name: 'Activity', exact: true}).click();
    await scan(page, 'my group: activity', findings);
    await page.getByRole('link', {name: 'Challenges', exact: true}).click();
    await scan(page, 'my group: challenges', findings);
    await page.getByRole('link', {name: 'Goals', exact: true}).click();
    await page.getByRole('link',{name:'Leadership Portal'}).click();
    await scan(page, 'leadership portal', findings);
    await page.getByRole('button', {name: 'Publish a challenge'}).click();
    await page.getByRole('radio', {name: 'Group total'}).click();
    await page.getByRole('dialog').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    await scan(page, 'leadership portal: publish a challenge', findings);
    await page.keyboard.press('Escape');

    await nav(page, 'Me');
    await expect(page.getByRole('heading', {name: 'Me', level: 1})).toBeVisible();
    await scan(page, 'me', findings);
    await page.getByRole('button', {name: 'Edit profile'}).click();
    await scan(page, 'me: edit profile', findings);
    await page.getByRole('dialog', {name: 'Edit profile'}).getByRole('button', {name: 'Done'}).click();
    await page.getByRole('main').getByRole('link',{name:/^People/}).click();
    await scan(page, 'members', findings);
    await page.getByRole('link', {name: /Ben Hardy/}).click();
    await scan(page, 'member profile', findings);

    await nav(page, 'Officer Portal');
    await expect(page.getByRole('heading', {name: 'Officer Portal'})).toBeVisible();
    await scan(page, 'officer: overview', findings);
    for (const screen of ['events', 'members', 'requests', 'absences', 'roster', 'roles', 'semester', 'settings', 'audit']) {
      await page.goto('/officer/' + screen);
      await expect(page.getByRole('navigation', {name: 'Officer sections'}).locator('[aria-current="page"]')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      await scan(page, `officer: ${screen}`, findings);
    }
    if (mobile) await expect(page.getByRole('navigation', {name: 'App sections'})).toBeVisible();
    await page.goto('/officer/events/e1');
    await expect(page.getByRole('group', {name: 'QR code'})).toBeVisible();
    await scan(page, 'officer: event', findings);
    await page.goto('/officer/events/e1/display');
    await expect(page.getByRole('img', {name: 'Check-in QR code'})).toBeVisible();
    await scan(page, 'officer: rotating QR display', findings);

    // T14: a check-in saved with no signal; the line other screens show once the server turned it down; and what the
    // check-in screen then says. Routed requests ignore setOffline, so "no signal" aborts them instead.
    let offline = false;
    await page.route('**/api/check-ins/t', (route) => route.request().method() === 'POST'
      ? route.fulfill({status: 410, json: {code: 'CHECK_IN_CLOSED', message: 'The check-in window is closed.'}})
      : route.fallback());
    await page.route('**/api/**', (route) => (offline ? route.abort('internetdisconnected') : route.fallback()));
    await page.goto('/check-in/t');
    await expect(page.getByRole('button', {name: 'Confirm my attendance'})).toBeVisible();
    offline = true;
    await page.getByRole('button', {name: 'Confirm my attendance'}).click();
    await expect(page.getByText('Saved on this phone. You are NOT checked in yet.')).toBeVisible();
    await scan(page, 'check-in: saved on this phone', findings);
    await page.getByRole('link', {name: 'Back to my progress'}).click();
    offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.getByText('Your saved check-in to Chapter Meeting wasn’t recorded.')).toBeVisible();
    await scan(page, 'progress: saved check-in refused', findings);
    await page.getByRole('link', {name: 'See what to do'}).click();
    await expect(page.getByText('Your phone reconnected after check-in closed.')).toBeVisible();
    await scan(page, 'check-in: reconnected after it closed', findings);

    // T48: the app opened with no network at all, on a check-in link (saving for the member this phone remembers) and
    // on any other screen.
    offline = true;
    await page.goto('/check-in/t');
    await expect(page.getByText('Saving for Alex Member')).toBeVisible();
    await scan(page, 'check-in: opened offline', findings);
    await page.getByRole('button', {name: 'Confirm my attendance'}).click();
    await expect(page.getByText('Saved for Alex Member')).toBeVisible();
    await scan(page, 'check-in: opened offline, saved', findings);
    await page.getByRole('button', {name: 'Not you?'}).click();
    await expect(page.getByRole('button', {name: "I'm Alex Member"})).toBeVisible();
    await scan(page, 'check-in: opened offline, not you', findings);
    await page.goto('/progress');
    await expect(page.getByRole('heading', {name: "You're offline"})).toBeVisible();
    await scan(page, 'opened offline', findings);

    const summary = findings.map(f => `- [${f.impact}] ${f.screen}: ${f.id} (${f.help}) -> ${f.targets.join(' | ')}`).join('\n');
    test.info().annotations.push({type: 'a11y', description: summary || 'no violations'});
    expect(findings, `Accessibility violations:\n${summary}`).toEqual([]);
  });
}
