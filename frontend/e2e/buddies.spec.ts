import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {daysAhead, ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T27: accountability buddies. Off: only "Coming soon" on Me. On: invite from Me, accept, the Home card and its
// amber state, check in once a day, and end the pair.

const pace = (status: string) => ({status, expectedByToday: 3, perWeekToCatchUp: 1, daysLeft: 20, dueOn: '2026-12-13'});
const person = (id: string, name: string) => ({id, display_name: name, has_photo: false, photo_revision: null});
const carlos = person('x1', 'Carlos Reyes');
const ben = person('x0', 'Ben Hardy');
const nobody = {alertPercent: 40, buddy: null, invited: null, invitations: []};
const me = (buddies: boolean) => ({id: 'm', displayName: 'Alex Member', role: 'member', positions: [], permissions: [], buddies});

function view(behind: boolean) {
  return {
    member: ben,
    categories: {
      Service: {earned: behind ? 1 : 4, required: 6, remaining: behind ? 5 : 2, pace: pace(behind ? 'BEHIND' : 'ON_TRACK')},
      Brotherhood: {earned: 3, required: 3, remaining: 0, pace: pace('COMPLETE')},
      Leadership: {earned: 2, required: 4, remaining: 2, pace: pace('ON_TRACK')},
    },
    attendancePercent: behind ? 35 : 85,
    alertPercent: 40,
    nextEvents: [
      ev('f1', 'Food bank', daysAhead(2), 'UPCOMING'),
      ev('l1', 'Leadership Workshop II', daysAhead(5), 'UPCOMING', {category: 'Leadership'}),
      ev('l2', 'Officer shadow day', daysAhead(9), 'UPCOMING', {category: 'Leadership'}),
    ],
  };
}

type Mock = {overrides: Record<string, unknown>; writes: Array<{path: string; body: unknown}>};

async function mock(page: Page, buddies: boolean, state: object = nobody): Promise<Mock> {
  const m: Mock = {overrides: {'/api/me': me(buddies), '/api/buddies': state}, writes: []};
  await mockApi(page, {
    role: 'member',
    overrides: m.overrides,
    onWrite: (path, body) => {
      m.writes.push({path, body});
      if (path.endsWith('/check-in')) return {message: 'Alex Member is checking in.'};
      if (path === '/api/buddies/invite') return {pairId: 'p2'};
      return {status: 'OK'};
    },
  });
  return m;
}

async function expectNoAxeViolations(page: Page, selector: string) {
  const result = await new AxeBuilder({page}).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

const toast = (page: Page, text: string) => page.locator('.toast').filter({hasText: text}).first();
const card = (page: Page) => page.getByRole('region', {name: 'Your buddy'});

test('switched off: Me says buddies are coming soon, and nothing else shows or asks the server', async ({page}) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/buddies')) asked.push(r.url()); });
  await mock(page, false);
  await page.goto('/me');
  const records = page.getByRole('navigation', {name: 'My records'});
  await expect(records).toContainText('Coming soon: accountability buddies');
  await expect(records.getByRole('button', {name: /buddy/i})).toHaveCount(0);
  await expectNoAxeViolations(page, 'nav[aria-label="My records"]');
  await page.goto('/progress');
  await expect(page.getByRole('region', {name: 'Coming up'})).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('invite a buddy from Me: search by name, invite, then wait for them', async ({page}) => {
  const m = await mock(page, true);
  m.overrides['/api/buddies/search'] = [carlos];
  await page.goto('/me');
  await expect(page.getByRole('button', {name: /Accountability buddy/})).toContainText('Pair up with a friend');
  await page.getByRole('button', {name: /Accountability buddy/}).click();
  const sheet = page.getByRole('dialog', {name: 'Accountability buddy'});
  await expect(sheet).toContainText('never your requests, absences or photos');
  await sheet.getByLabel("Member's name").fill('Ca');
  m.overrides['/api/buddies'] = {...nobody, invited: {pairId: 'p2', member: carlos}};
  await sheet.getByRole('button', {name: 'Invite Carlos Reyes'}).click();
  await expect(toast(page, 'Invitation sent to Carlos')).toBeVisible();
  await expect(sheet).toContainText('Waiting for them to accept');
  expect(m.writes).toContainEqual({path: '/api/buddies/invite', body: {semesterId: 's', memberId: 'x1'}});
  await expectNoAxeViolations(page, 'dialog');
  await expectNoSidewaysScroll(page);

  await sheet.getByRole('button', {name: 'Withdraw invitation'}).click();
  await expect(toast(page, 'Invitation withdrawn')).toBeVisible();
  expect(m.writes.at(-1)?.path).toBe('/api/buddies/p2/end');
});

test('accept an invitation from the notification link, then the buddy appears on Home', async ({page}) => {
  const m = await mock(page, true, {...nobody, invitations: [{pairId: 'p1', member: ben, at: daysAhead(-1)}]});
  m.overrides['/api/buddies/p1'] = view(false);
  await page.goto('/me?buddy=1');
  const sheet = page.getByRole('dialog', {name: 'Accountability buddy'});
  await expect(sheet).toContainText('Ben Hardy');
  m.overrides['/api/buddies'] = {...nobody, buddy: {pairId: 'p1', member: ben, since: daysAhead(0), checkedInToday: false}};
  await sheet.getByRole('button', {name: 'Accept Ben Hardy'}).click();
  await expect(toast(page, 'You and Ben are buddies')).toBeVisible();
  await expect(sheet).toContainText('Your buddy this semester');
  expect(m.writes.at(-1)?.path).toBe('/api/buddies/p1/accept');
  await sheet.getByRole('button', {name: 'Close'}).click();
  await expect(page.getByRole('button', {name: /Accountability buddy/})).toContainText('You and Ben Hardy');

  await page.goto('/progress');
  await expect(card(page)).toContainText('Ben Hardy');
  await expect(card(page)).toContainText('On track');
  await expect(card(page)).not.toHaveClass(/needs-nudge/);
});

test('the buddy card turns amber with the reasons, and checks in once a day', async ({page}) => {
  const m = await mock(page, true, {...nobody, buddy: {pairId: 'p1', member: ben, since: daysAhead(-10), checkedInToday: false}});
  m.overrides['/api/buddies/p1'] = view(true);
  await page.goto('/progress');
  const buddy = card(page);
  await expect(buddy).toHaveClass(/needs-nudge/);
  await expect(buddy).toContainText('A little behind on Service · Attendance 35%, under 40%');
  await expect(buddy).toContainText('Needs a nudge');
  await expect(buddy).toContainText('1 / 6');
  await expect(buddy).toContainText('35%');
  // Next for Ben: the two soonest events in what he still needs, chosen like Coming up.
  const next = buddy.getByRole('region', {name: 'Next for Ben'}).getByRole('listitem');
  await expect(next).toHaveCount(2);
  await expect(next.nth(0)).toContainText('Food bank');
  await expect(next.nth(0)).toContainText('+2 Service');
  await expect(next.nth(1)).toContainText('Leadership Workshop II');
  // Below the scoreboard, above the rest of Home.
  const order = await page.locator('main section.scoreboard, main .buddy-card, main .coming-up').evaluateAll((els) => els.map((e) => e.className));
  expect(order[0]).toContain('scoreboard');
  expect(order[1]).toContain('buddy-card');
  await expectNoAxeViolations(page, '.buddy-card');
  await expectNoSidewaysScroll(page);

  m.overrides['/api/buddies'] = {...nobody, buddy: {pairId: 'p1', member: ben, since: daysAhead(-10), checkedInToday: true}};
  await buddy.getByRole('button', {name: 'Check in with Ben'}).click();
  await expect(toast(page, 'Checked in with Ben')).toBeVisible();
  await expect(buddy.getByRole('button', {name: 'Checked in today'})).toBeDisabled();
  expect(m.writes.at(-1)?.path).toBe('/api/buddies/p1/check-in');
});

test('ending a pair asks first, then quietly leaves no buddy', async ({page}) => {
  const m = await mock(page, true, {...nobody, buddy: {pairId: 'p1', member: ben, since: daysAhead(-10), checkedInToday: false}});
  m.overrides['/api/buddies/p1'] = view(false);
  await page.goto('/me?buddy=1');
  const sheet = page.getByRole('dialog', {name: 'Accountability buddy'});
  await sheet.getByRole('button', {name: 'End buddy pair'}).click();
  const confirm = page.getByRole('dialog', {name: 'End your buddy pair with Ben?'});
  await expect(confirm).toContainText('Ben will just see that there\'s no buddy');
  m.overrides['/api/buddies'] = nobody;
  await confirm.getByRole('button', {name: 'End pair'}).click();
  await expect(toast(page, 'Buddy pair ended')).toBeVisible();
  expect(m.writes.at(-1)?.path).toBe('/api/buddies/p1/end');
  await expect(sheet.getByRole('heading', {name: 'Invite a buddy'})).toBeVisible();
});

test('dark theme: the coming-soon line, the amber card and the sheet pass the axe scan', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await mock(page, false);
  await page.goto('/me');
  await expect(page.getByRole('navigation', {name: 'My records'})).toContainText('Coming soon');
  await expectNoAxeViolations(page, 'nav[aria-label="My records"]');

  await page.unrouteAll();
  const m = await mock(page, true, {...nobody, buddy: {pairId: 'p1', member: ben, since: daysAhead(-10), checkedInToday: false}});
  m.overrides['/api/buddies/p1'] = view(true);
  await page.goto('/progress');
  await expect(card(page)).toHaveClass(/needs-nudge/);
  await expectNoAxeViolations(page, '.buddy-card');
  await page.goto('/me?buddy=1');
  await expect(page.getByRole('dialog', {name: 'Accountability buddy'})).toBeVisible();
  await expectNoAxeViolations(page, 'dialog');
});
