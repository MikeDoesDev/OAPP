import {test, expect} from '@playwright/test';
import {daysAgo, daysAhead, ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

test('tapping an event opens its page with time, place, points and status', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/events');
  await page.getByRole('region', {name: 'Upcoming'}).getByRole('link', {name: /Firesides/}).click();
  await expect(page).toHaveURL(/\/events\/u1$/);
  await expect(page.getByRole('heading', {name: 'Firesides', level: 1})).toBeVisible();

  const details = page.getByRole('region', {name: 'Event details'});
  await expect(details).toContainText('MSC 2400');
  await expect(details).toContainText('Brotherhood · 2 points');
  await expect(details).toContainText('Mandatory');
  await expect(details).toContainText('Excuse pending');
  await expect(details.getByRole('link', {name: /Open in Maps/})).toHaveAttribute('href', /google\.com\/maps\/search.*MSC%202400/);
  await expect(details.getByRole('button', {name: 'Add to calendar'})).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', {name: 'Events'}).first().click();
  await expect(page).toHaveURL(/\/events(\/calendar\?mode=week)?$/);
});

test('a missed mandatory event offers an excuse request and a point request', async ({page}) => {
  const sent: unknown[] = [];
  await mockApi(page, {
    role: 'member',
    overrides: {
      '/api/me/events': {
        summary: {mandatoryHeld: 1, mandatoryAttended: 0, excused: 0, unexcused: 1, streak: 0, ratePercent: 0, recent: ['MISSED']},
        events: [ev('p2', 'Chapter Meeting', daysAgo(2), 'MISSED', {mandatory: true, can_request_absence: true})],
      },
    },
    onWrite: (path, body) => {
      if (path === '/api/me/absences') sent.push(body);
      return {id: 'new'};
    },
  });
  await page.goto('/events/p2');
  await expect(page.getByText('This mandatory event counts as an unexcused absence.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Were you there? Request points'})).toBeVisible();

  await page.getByRole('button', {name: 'Request excused absence'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request an excused absence'});
  await sheet.getByLabel('Why will you miss Chapter Meeting?').fill('Family emergency');
  await sheet.getByRole('button', {name: 'Submit request'}).click();
  await expect.poll(() => sent).toEqual([{eventId: 'p2', reason: 'Family emergency'}]);
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Request submitted')).toBeVisible();
});

test('an event from another semester explains itself instead of showing a blank page', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/events/does-not-exist');
  await expect(page.getByRole('heading', {name: "This event isn't in the selected semester"})).toBeVisible();
  await page.getByRole('link', {name: 'See all events'}).click();
  await expect(page).toHaveURL(/\/events$/);
});

test('the month calendar shows event days and lists the chosen day', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/events');
  await page.getByRole('radio', {name: 'Month'}).click();
  await expect(page).toHaveURL(/\/events\/calendar(\?day=[0-9-]+)?$/);
  const calendar = page.getByRole('region', {name: /\w+ \d{4}/}).first();
  // Today is selected to start with, and today's demo event is listed under the grid.
  await expect(calendar.getByRole('listitem').filter({hasText: 'Ring Dunk Support'})).toBeVisible();
  await expect(calendar.getByRole('button', {pressed: true})).toHaveCount(1);
  await expect(calendar.getByRole('button', {pressed: true})).toContainText('1 event');

  const title = await calendar.getByRole('heading', {level: 2}).textContent();
  await calendar.getByRole('button', {name: 'Next month'}).click();
  await expect(calendar.getByRole('heading', {level: 2})).not.toHaveText(title!);
  await calendar.getByRole('button', {name: 'Today'}).click();
  await expect(calendar.getByRole('heading', {level: 2})).toHaveText(title!);
  await expectNoSidewaysScroll(page);

  await page.reload();
  await expect(page.getByRole('radio', {name: 'Month'})).toBeChecked();
});

test('a semester with no events explains what will appear', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [], summary: {mandatoryHeld: 0, mandatoryAttended: 0, excused: 0, unexcused: 0, streak: 0, ratePercent: null, recent: []}}, '/api/me/absences': []}});
  await page.goto('/events');
  await expect(page.getByRole('heading', {name: 'No events posted yet'})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Past events'})).toHaveCount(0);
});

test('my attendance is a timeline grouped by month with a recap', async ({page}) => {
  await mockApi(page, {
    role: 'member',
    overrides: {
      '/api/me/attendance': [
        {id: 'a1', title: 'Fall Kickoff', category: 'Service', awarded_points: 2, recorded_at: '2026-09-02T23:00:00Z', revoked: false, source: 'member'},
        {id: 'a2', title: 'Brotherhood Night', category: 'Brotherhood', awarded_points: 3, recorded_at: '2026-10-20T23:00:00Z', revoked: false, source: 'member'},
        {id: 'a3', title: 'Leadership Workshop', category: 'Leadership', awarded_points: 3, recorded_at: '2026-10-28T23:00:00Z', revoked: true, source: 'officer', reason: 'Duplicate entry'},
      ],
      '/api/me/changes': [{id: 'c1', action: 'POINT_ADJUSTMENT', category: 'Service', delta: 1, reason: 'Helped set up', created_at: '2026-10-29T15:00:00Z', officer_name: 'Pres Officer'}],
    },
  });
  await page.goto('/attendance');
  const recap = page.getByRole('region', {name: 'Semester recap'});
  await expect(recap).toContainText('2events attended');
  await expect(recap).toContainText('5event points');
  await expect(recap).toContainText('+1from officer adjustments');

  const months = page.getByRole('region', {name: /^(October|September) 2026$/});
  await expect(months).toHaveCount(2);
  await expect(months.first()).toHaveAccessibleName('October 2026'); // newest month first
  const october = page.getByRole('region', {name: 'October 2026'});
  await expect(october.getByRole('listitem')).toHaveCount(2);
  await expect(october.getByRole('listitem').first()).toContainText('Leadership Workshop');
  await expect(october.getByRole('listitem').first()).toContainText('Credit removed');
  await expect(october.getByRole('listitem').first()).toContainText('Added by an officer');
  await expect(october.getByRole('listitem').nth(1)).toContainText('+3');

  const corrections = page.getByRole('table', {name: 'Point corrections'});
  await expect(corrections).toContainText('Points adjusted');
  await expect(corrections).toContainText('Helped set up');
  await expectNoSidewaysScroll(page);
});

test.describe('check-in page', () => {
  const event = {id: 'e', title: 'Service workday', category: 'Service', points: 2, closed: false, password_required: false, mandatory: false, location: 'Rudder Plaza'};

  test('before the window opens, the button is locked and says when it opens', async ({page}) => {
    await mockApi(page, {role: 'member', overrides: {'/api/check-ins/t': {...event, opens_at: daysAhead(0.05), closes_at: daysAhead(0.1)}}});
    await page.goto('/check-in/t');
    await expect(page.getByRole('heading', {name: 'Service workday'})).toBeVisible();
    await expect(page.getByRole('button', {name: /^Check-in opens/})).toBeDisabled();
    await expect(page.getByRole('button', {name: 'Confirm my attendance'})).toHaveCount(0);
  });

  test('after it closes, the member is pointed to a point request', async ({page}) => {
    await mockApi(page, {role: 'member', overrides: {'/api/check-ins/t': {...event, opens_at: daysAgo(1), closes_at: daysAgo(0.9)}}});
    await page.goto('/check-in/t');
    await expect(page.getByRole('button', {name: 'Check-in closed'})).toBeDisabled();
    await expect(page.getByRole('link', {name: /Request points/})).toBeVisible();
    await expect(page.getByRole('link', {name: /Request points/})).toHaveAttribute('href', /^\/events\/[^/]+$/);
  });

  test('a dropped connection never shows success', async ({page}) => {
    await mockApi(page, {role: 'member', overrides: {'/api/check-ins/t': {...event, opens_at: daysAgo(0.01), closes_at: daysAhead(0.05)}}});
    // A dropped connection fails every request, not just the check-in: any request that got through would count as
    // being back online and send the saved check-in. (Routed requests ignore setOffline, so they are aborted here.)
    let offline = false;
    await page.route('**/api/**', route => (offline ? route.abort('internetdisconnected') : route.fallback()));
    await page.goto('/check-in/t');
    await expect(page.getByRole('button', {name: 'Confirm my attendance'})).toBeVisible();
    offline = true;
    await page.context().setOffline(true);
    await page.getByRole('button', {name: 'Confirm my attendance'}).click();
    // Saved on the phone (T14), and plainly not checked in.
    const saved = page.getByRole('status').filter({hasText: 'Saved on this phone. You are NOT checked in yet.'});
    await expect(saved).toBeVisible();
    await expect(page.getByText("You're offline.")).toBeVisible();

    // Retry with no signal changes nothing.
    await page.getByRole('button', {name: 'Retry'}).click();
    await expect(page.getByRole('button', {name: 'Retry'})).toBeEnabled();
    await expect(saved).toBeVisible();
    await expect(page.getByText('Your points have been recorded.')).toHaveCount(0);

    // Back online: the saved check-in is sent, success shows only now, and the banner clears.
    offline = false;
    await page.context().setOffline(false);
    await expect(page.getByText('You’re checked in. Your points have been recorded.')).toBeVisible();
    await expect(saved).toHaveCount(0);
    await expect(page.getByText("You're offline.")).toHaveCount(0);
    await expect(page.getByRole('link', {name: 'See my progress'})).toBeVisible();
  });

  test('an invalid link explains what to do', async ({page}) => {
    await mockApi(page, {role: 'member'});
    await page.route('**/api/check-ins/gone', route => route.fulfill({status: 410, json: {message: 'This check-in link is unavailable.'}}));
    await page.goto('/check-in/gone');
    await expect(page.getByRole('heading', {name: "We couldn't open this check-in"})).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('This check-in link is unavailable.');
    await expect(page.getByRole('button', {name: 'Try again'})).toBeVisible();
  });
});
