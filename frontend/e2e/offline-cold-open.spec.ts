import {test, expect, type Page} from '@playwright/test';
import {ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T48: a check-in link opened with no signal at all. /api/me can't answer, so the app saves the check-in for the member
// this phone remembers, and says plainly that nobody is checked in yet. (Starting the app itself with no network needs
// the service worker, which only the production build has: offline-shell.check.ts.)

const QUEUE = 'oa-pending-checkins';
const MEMBER = 'oa-remembered-member';
const NOW = new Date('2026-11-10T18:10:00-06:00');
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000).toISOString();
const saved = 'Saved on this phone. You are NOT checked in yet.';
const event = {id: 'e', title: 'Service workday', category: 'Service', points: 2, closed: false, password_required: false, mandatory: false,
  location: 'Rudder Plaza', opens_at: minutes(-10), closes_at: minutes(60)};
const alex = {id: 'm', displayName: 'Alex Member', role: 'member'};
const ben = {id: 'b', displayName: 'Ben Hardy', role: 'member'};

type Answer = {status?: number; json: unknown};
const accepted: Answer = {json: {status: 'ACCEPTED', awardedPoints: 2}};
const signedOut: Answer = {status: 401, json: {code: 'UNAUTHENTICATED', message: 'Sign in to continue.'}};

/** The app at a pinned time, with who is signed in, the signal and the check-in's answer all changeable mid-test. */
async function phone(page: Page, {checkIn = event as object} = {}) {
  const state = {offline: false, me: {json: alex} as Answer, event: {json: checkIn} as Answer, answer: accepted};
  const posts: unknown[] = [];
  await mockApi(page, {role: 'member', now: NOW, overrides: {
    '/api/me/events': {summary: {}, events: [ev('e', 'Service workday', minutes(-10), 'OPEN', {closes_at: minutes(60)})]},
    '/api/me/point-requests': [],
  }});
  const reply = (a: Answer) => ({status: a.status ?? 200, json: a.json});
  await page.route('**/api/me', (route) => route.fulfill(reply(state.me)));
  await page.route('**/api/check-ins/t', (route) => {
    if (route.request().method() !== 'POST') return route.fulfill(reply(state.event));
    posts.push(route.request().postDataJSON());
    return route.fulfill(reply(state.answer));
  });
  await page.route('**/logout', (route) => route.fulfill({json: {}}));
  await page.route('**/api/**', (route) => (state.offline ? route.abort('internetdisconnected') : route.fallback()));
  return {state, posts, back: async () => {
    state.offline = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
  }};
}

const stored = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
const confirm = (page: Page) => page.getByRole('button', {name: 'Confirm my attendance'});
const offlineHeading = (page: Page) => page.getByRole('heading', {name: "You're offline"});

/** Signs in once with signal, so the phone remembers the member, then opens `path` with none. */
async function coldOpen(page: Page, state: {offline: boolean}, path = '/check-in/t') {
  await page.goto('/progress');
  await expect.poll(() => stored(page, MEMBER)).not.toBeNull();
  state.offline = true;
  await page.goto(path);
}

async function saveCold(page: Page, state: {offline: boolean}, path?: string) {
  await coldOpen(page, state, path);
  await confirm(page).click();
  await expect(page.getByRole('status').filter({hasText: saved})).toBeVisible();
}

test('a link opened with no signal is saved for the remembered member and sent once when signal returns', async ({page}) => {
  const {state, posts, back} = await phone(page);
  await coldOpen(page, state, '/check-in/t?c=ABCD2345');
  expect(await stored(page, MEMBER)).toEqual({id: 'm', name: 'Alex Member'});
  await expect(page.getByText("You're offline.")).toBeVisible();
  await expect(page.getByText('Saving for Alex Member')).toBeVisible();
  // The remembered name opens nothing: no navigation, no member screens.
  await expect(page.getByRole('navigation')).toHaveCount(0);

  await confirm(page).click();
  await expect(page.getByRole('status').filter({hasText: saved})).toBeVisible();
  await expect(page.getByText('Saved for Alex Member')).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
  await expect(page.getByText(/You’re checked in/)).toHaveCount(0);
  expect(await stored(page, QUEUE)).toEqual([{memberId: 'm', token: 't', code: 'ABCD2345', savedAt: NOW.getTime(), title: '', eventId: ''}]);
  // Opened again, still with no signal: it is still waiting.
  await page.reload();
  await expect(page.getByRole('status').filter({hasText: saved})).toBeVisible();
  expect(posts).toEqual([]);

  await back();
  await expect(page.getByText('You’re checked in. Your points have been recorded.')).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Service workday'})).toBeVisible();
  expect(await stored(page, QUEUE)).toBeNull();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.reload();
  await expect(page.getByRole('heading', {name: 'Service workday'})).toBeVisible();
  expect(posts).toEqual([{password: '', code: 'ABCD2345'}]);
});

test('with nobody remembered the link says you are offline, saves nothing, and opens once there is signal', async ({page}) => {
  const {state} = await phone(page);
  state.offline = true;
  await page.goto('/check-in/t');
  await expect(offlineHeading(page)).toBeVisible();
  await expect(page.getByText('You are not checked in.')).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
  await expect(page.getByRole('link', {name: /Continue with Google/})).toHaveCount(0);
  await page.getByRole('button', {name: 'Try again'}).click();
  await expect(page.getByText('Still offline. Check your signal.')).toBeVisible();
  expect(await stored(page, QUEUE)).toBeNull();
  state.offline = false;
  await page.getByRole('button', {name: 'Try again'}).click();
  await expect(page.getByRole('heading', {name: 'Service workday'})).toBeVisible();
  await expect(confirm(page)).toBeVisible();
});

test('any other screen says you are offline, shows nothing about the member, and opens by itself', async ({page}) => {
  const {state, back} = await phone(page);
  await coldOpen(page, state, '/progress');
  await expect(offlineHeading(page)).toBeVisible();
  await expect(page.getByText('Alex Member')).toHaveCount(0);
  await back();
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
});

test('a session that is over still means the sign-in page, and forgets the member; so does a server error, without forgetting', async ({page}) => {
  const {state} = await phone(page);
  await page.goto('/progress');
  await expect.poll(() => stored(page, MEMBER)).not.toBeNull();
  state.me = {status: 500, json: {message: 'Something went wrong.'}};
  await page.goto('/check-in/t');
  await expect(page.getByRole('link', {name: /Continue with Google/})).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Something went wrong.');
  expect(await stored(page, MEMBER)).not.toBeNull();

  state.me = signedOut;
  await page.goto('/check-in/t');
  await expect(page.getByRole('link', {name: /Continue with Google/})).toHaveAttribute('href', '/sign-in?next=%2Fcheck-in%2Ft');
  await expect(offlineHeading(page)).toHaveCount(0);
  expect(await stored(page, MEMBER)).toBeNull();
});

test('a session that ends while the app is open, or a membership that ended, forgets the member', async ({page}) => {
  const {state} = await phone(page);
  await page.goto('/check-in/t');
  await expect(confirm(page)).toBeVisible();
  expect(await stored(page, MEMBER)).not.toBeNull();
  state.answer = signedOut;
  await confirm(page).click();
  await expect(page.getByRole('alert')).toHaveText('Sign in to continue.');
  expect(await stored(page, MEMBER)).toBeNull();

  await page.reload();
  await expect.poll(() => stored(page, MEMBER)).not.toBeNull();
  state.me = {status: 403, json: {code: 'MEMBERSHIP_REQUIRED', message: 'Your account is not on the active roster.'}};
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('not on the active roster');
  expect(await stored(page, MEMBER)).toBeNull();
});

test('signing out forgets the member', async ({page}) => {
  const {state} = await phone(page);
  await page.goto('/me');
  await expect.poll(() => stored(page, MEMBER)).not.toBeNull();
  const home = page.waitForURL((url) => url.pathname !== '/me');
  state.me = signedOut;
  await page.getByRole('button', {name: 'Sign out'}).last().click();
  await home;
  expect(await stored(page, MEMBER)).toBeNull();
  state.offline = true;
  await page.goto('/check-in/t');
  await expect(offlineHeading(page)).toBeVisible();
  await expect(confirm(page)).toHaveCount(0);
});

test('another member signing in never sends the first one’s check-in, and is the one remembered', async ({page}) => {
  const {state, posts, back} = await phone(page);
  await saveCold(page, state);
  state.me = {json: ben};
  await back();
  await expect(confirm(page)).toBeVisible(); // Ben's own check-in, still to confirm
  await expect(page.getByText(saved)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  expect(posts).toEqual([]);
  expect(await stored(page, MEMBER)).toEqual({id: 'b', name: 'Ben Hardy'});
  expect(await stored(page, QUEUE)).toEqual([expect.objectContaining({memberId: 'm', token: 't'})]);
});

test('“Not you?” saves nothing under the wrong name', async ({page}) => {
  const {state, posts} = await phone(page);
  await saveCold(page, state);
  await page.getByRole('button', {name: 'Not you?'}).click();
  await expect(page.getByText('You are not checked in.')).toBeVisible();
  await expect(page.getByText(/signed in as Alex Member/)).toBeVisible();
  expect(await stored(page, QUEUE)).toBeNull();
  // It doesn't open by itself as Alex while someone else holds the phone.
  state.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(300);
  await expect(page.getByText('You are not checked in.')).toBeVisible();

  // Alex takes the phone back, saves it, and someone else opens the link later: Alex's check-in stays.
  state.offline = true;
  await page.getByRole('button', {name: "I'm Alex Member"}).click();
  await confirm(page).click();
  await expect(page.getByText(saved)).toBeVisible();
  await page.reload();
  await page.getByRole('button', {name: 'Not you?'}).click();
  expect(await stored(page, QUEUE)).toHaveLength(1);
  expect(posts).toEqual([]);
});

test('with “Keep me signed in” unticked nobody is remembered, until a sign-in with it ticked', async ({page}) => {
  const {state} = await phone(page);
  await page.route('**/sign-in*', (route) => route.fulfill({contentType: 'text/html', body: 'Google'}));
  state.me = signedOut;
  await page.goto('/progress');
  await page.getByLabel('Keep me signed in on this device').uncheck();
  await page.getByRole('link', {name: /Continue with Google/}).click();
  await expect(page).toHaveURL(/keep=0/);
  state.me = {json: alex};
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  expect(await stored(page, MEMBER)).toBeNull();

  state.me = signedOut;
  await page.goto('/progress');
  await page.getByRole('link', {name: /Continue with Google/}).click();
  await expect(page).toHaveURL(/sign-in/);
  state.me = {json: alex};
  await page.goto('/progress');
  await expect.poll(() => stored(page, MEMBER)).toEqual({id: 'm', name: 'Alex Member'});
});

test('a check-in saved without the event’s name reads well on other screens', async ({page}) => {
  const {state, posts, back} = await phone(page);
  await saveCold(page, state);
  state.offline = true;
  await page.goto('/progress');
  await expect(page.getByRole('status').filter({hasText: 'A check-in is saved on this phone'})).toBeVisible();
  await back();
  await expect(page.locator('.toast-success')).toHaveText('You’re checked in. 2 points recorded.');
  expect(posts).toHaveLength(1);

  await saveCold(page, state);
  await page.goto('/progress');
  state.answer = {status: 410, json: {code: 'CHECK_IN_CLOSED', message: 'The check-in window is closed.'}};
  await back();
  const notice = page.getByRole('status').filter({hasText: 'Your saved check-in wasn’t recorded.'});
  await notice.getByRole('link', {name: 'See what to do'}).click();
  await expect(page.getByText('Your phone reconnected after check-in closed.')).toBeVisible();
  await expect(page.getByRole('link', {name: 'Request points for this event'})).toHaveAttribute('href', '/events/e?request=points');
});

test('an event with a password asks for it once there is signal', async ({page}) => {
  const {state, posts, back} = await phone(page, {checkIn: {...event, password_required: true}});
  await saveCold(page, state);
  state.answer = {status: 422, json: {code: 'INCORRECT_PASSWORD', message: 'The event password is incorrect.'}};
  await back();
  await expect(page.getByRole('alert')).toHaveText("This event has a password, so you're not checked in yet. Enter it to check in.");
  state.answer = accepted;
  await page.getByLabel('Event password').fill('gigem');
  await confirm(page).click();
  await expect(page.getByText('You’re checked in. Your points have been recorded.')).toBeVisible();
  expect(posts).toEqual([{password: '', code: null}, {password: 'gigem', code: null}]);
});

test('a check-in saved before the window opened isn’t called closed, and can be confirmed once it opens', async ({page}) => {
  const {state, back} = await phone(page, {checkIn: {...event, opens_at: minutes(5)}});
  await saveCold(page, state);
  state.answer = {status: 410, json: {code: 'CHECK_IN_CLOSED', message: 'The check-in window is closed.'}};
  await back();
  await expect(page.getByRole('alert')).toContainText("You confirmed before check-in opened, so you're not checked in yet.");
  await expect(page.getByRole('button', {name: /Check-in opens/})).toBeDisabled();
  await expect(page.getByText('Your phone reconnected after check-in closed.')).toHaveCount(0);
});

test('a saved check-in to a link that no longer works says it wasn’t recorded', async ({page}) => {
  const {state, back} = await phone(page);
  await saveCold(page, state);
  state.event = state.answer = {status: 410, json: {code: 'CHECK_IN_UNAVAILABLE', message: 'This check-in link is unavailable.'}};
  await back();
  await expect(page.getByText("Your saved check-in wasn't recorded. You're not checked in.")).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('This check-in link is unavailable.');
});

test('the offline screens fit a 320 px phone and 200% text, with 44 px targets', async ({page}) => {
  const {state} = await phone(page);
  state.me = {json: {...alex, displayName: 'Bartholomew Featherstonehaugh-Montgomery'}};
  await coldOpen(page, state);
  for (const width of [320, 188]) {
    await page.setViewportSize({width, height: 640});
    const fits = async (where: string) => {
      await expectNoSidewaysScroll(page, ` ${where}, at ${width} px`);
      for (const button of await page.getByRole('main').getByRole('button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    };
    await page.goto('/check-in/t');
    await expect(confirm(page)).toBeVisible();
    await fits('to confirm');
    await confirm(page).click();
    await expect(page.getByText(saved)).toBeVisible();
    await fits('saved');
    await page.getByRole('button', {name: 'Not you?'}).click();
    await fits('not you');
    await page.goto('/progress');
    await expect(offlineHeading(page)).toBeVisible();
    await fits('offline');
  }
});
