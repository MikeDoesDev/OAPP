import {test, expect, type Page} from '@playwright/test';
import {daysAgo, daysAhead, ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T14: a check-in made with no signal is saved on the phone and sent when signal returns. The app never says
// "checked in" before the server does, and every refusal gives the member a next step.

const QUEUE = 'oa-pending-checkins';
const event = {id: 'e', title: 'Service workday', category: 'Service', points: 2, closed: false, password_required: false, mandatory: false,
  location: 'Rudder Plaza', opens_at: daysAgo(0.01), closes_at: daysAhead(0.05)};
const saved = 'Saved on this phone. You are NOT checked in yet.';

type Answer = {status?: number; json: unknown};

/**
 * The member app, with the check-in POST answering whatever the test says next. Routed requests ignore
 * setOffline, so while the phone is "offline" every API request fails as it would with no signal.
 */
async function open(page: Page, {path = '/check-in/t', checkIn = event, answer = {json: {status: 'ACCEPTED', awardedPoints: 2}} as Answer} = {}) {
  const posts: unknown[] = [];
  const state = {answer, offline: false};
  await mockApi(page, {
    role: 'member',
    overrides: {
      '/api/check-ins/t': checkIn,
      '/api/me/events': {summary: {}, events: [ev('e', 'Service workday', daysAgo(0.2), 'NOT_ATTENDED', {closes_at: daysAgo(0.1)})]},
      '/api/me/point-requests': [],
    },
  });
  await page.route('**/api/check-ins/t', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    posts.push(route.request().postDataJSON());
    return route.fulfill({status: state.answer.status ?? 200, json: state.answer.json});
  });
  await page.route('**/api/**', (route) => (state.offline ? route.abort('internetdisconnected') : route.fallback()));
  await page.goto(path);
  const signal = async (on: boolean) => {
    state.offline = !on;
    await page.context().setOffline(!on);
  };
  return {posts, signal, answer: (next: Answer) => (state.answer = next)};
}

/** Submits with the network down and checks the member is told they are NOT checked in. */
async function saveOffline(page: Page, signal: (on: boolean) => Promise<void>, password?: string) {
  await expect(page.getByRole('button', {name: 'Confirm my attendance'})).toBeVisible();
  await signal(false);
  if (password) await page.getByLabel('Event password').fill(password);
  await page.getByRole('button', {name: 'Confirm my attendance'}).click();
  await expect(page.getByRole('status').filter({hasText: saved})).toContainText("We'll send it as soon as you have signal; keep the app open or reopen it.");
  await expect(page.getByText(/checked in\. Your points/)).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Confirm my attendance'})).toHaveCount(0);
}

const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), QUEUE);

test('a check-in made offline is sent when signal returns, and only then shows success', async ({page}) => {
  const {posts, signal} = await open(page);
  await saveOffline(page, signal);
  await expect(page.getByRole('alert').filter({hasText: "You're offline."})).toContainText('1 check-in waiting to send.');
  expect(JSON.parse((await stored(page))!)).toEqual([expect.objectContaining({memberId: 'm', token: 't', title: 'Service workday', eventId: 'e'})]);
  expect(posts).toEqual([]);

  await signal(true);
  await expect(page.getByText('You’re checked in. Your points have been recorded.')).toBeVisible();
  await expect(page.getByText('2 points added to Service.')).toBeVisible();
  await expect(page.getByText(saved)).toHaveCount(0);
  await expect(page.getByText("You're offline.")).toHaveCount(0);
  expect(posts).toEqual([{password: '', code: null}]);
  expect(await stored(page)).toBeNull();
});

test('a check-in sent while the member is elsewhere in the app confirms with a toast', async ({page}) => {
  const {signal} = await open(page);
  await saveOffline(page, signal);
  await page.getByRole('link', {name: 'Back to my progress'}).click();
  await signal(true);
  await expect(page.locator('.toast-success')).toHaveText('You’re checked in to Service workday. 2 points recorded.');
  expect(await stored(page)).toBeNull();
});

test('after the window closed, the member is offered a pre-filled point request for the event', async ({page}) => {
  const {answer, signal} = await open(page);
  await saveOffline(page, signal);
  answer({status: 410, json: {code: 'CHECK_IN_CLOSED', message: 'The check-in window is closed.'}});
  await signal(true);
  await expect(page.getByRole('alert').filter({hasText: 'Your phone reconnected after check-in closed.'})).toContainText("You're not checked in.");
  // The server's clock decides: the form stays hidden even though this phone thinks the window is still open.
  await expect(page.getByRole('button', {name: 'Confirm my attendance'})).toHaveCount(0);
  expect(await stored(page)).toBeNull();

  await page.getByRole('link', {name: 'Request points for this event'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request points for this event'});
  await expect(sheet).toContainText('Service workday');
  await expect(sheet.getByLabel('What did you do?')).toHaveValue(/my phone had no signal/);
  await expect(page).toHaveURL(/\/events\/e$/);
});

test('a refused check-in is pointed out on other screens until the member opens it', async ({page}) => {
  const {answer, signal} = await open(page);
  await saveOffline(page, signal);
  await page.getByRole('link', {name: 'Back to my progress'}).click();
  answer({status: 410, json: {code: 'CHECK_IN_CLOSED', message: 'The check-in window is closed.'}});
  await signal(true);
  const notice = page.getByRole('status').filter({hasText: 'Your saved check-in to Service workday wasn’t recorded.'});
  await expect(notice).toBeVisible();
  await notice.getByRole('link', {name: 'See what to do'}).click();
  await expect(page.getByText('Your phone reconnected after check-in closed.')).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test('a wrong password asks for it again, and the saved password is forgotten', async ({page}) => {
  const {posts, answer, signal} = await open(page, {checkIn: {...event, password_required: true}});
  await saveOffline(page, signal, 'wrong');
  expect(await stored(page)).toContain('"password":"wrong"');
  answer({status: 422, json: {code: 'INCORRECT_PASSWORD', message: 'The event password is incorrect.'}});
  await signal(true);
  await expect(page.getByRole('alert')).toHaveText("The event password was incorrect, so you're not checked in yet. Enter it again.");
  expect(await stored(page)).toBeNull();

  answer({json: {status: 'ACCEPTED', awardedPoints: 2}});
  await page.getByLabel('Event password').fill('gigem');
  await page.getByRole('button', {name: 'Confirm my attendance'}).click();
  await expect(page.getByText('You’re checked in. Your points have been recorded.')).toBeVisible();
  expect(posts).toEqual([{password: 'wrong', code: null}, {password: 'gigem', code: null}]);
});

test('a rotating code that expired while offline asks the member to scan again', async ({page}) => {
  const {posts, answer, signal} = await open(page, {path: '/check-in/t?c=ABCD2345'});
  await saveOffline(page, signal);
  answer({status: 422, json: {code: 'CODE_EXPIRED', message: 'This code has expired. Scan the code on the screen again.'}});
  await signal(true);
  await expect(page.getByRole('alert')).toContainText("You're not checked in yet. Scan the code on the screen again.");
  await expect(page.getByText(/checked in\. Your points/)).toHaveCount(0);
  expect(posts).toEqual([{password: '', code: 'ABCD2345'}]);
});

test('a signed-out member keeps the saved check-in and is asked to sign in', async ({page}) => {
  const {posts, signal} = await open(page);
  await saveOffline(page, signal);
  // The session ended meanwhile: the server refuses even the CSRF token.
  await page.route('**/api/csrf', (route) => route.fulfill({status: 401, json: {code: 'UNAUTHENTICATED', message: 'Sign in to continue.'}}));
  await signal(true);
  const notice = page.getByRole('status').filter({hasText: saved});
  await expect(notice).toContainText('Sign in again to send it.');
  await expect(notice.getByRole('link', {name: 'Sign in'})).toHaveAttribute('href', '/sign-in?next=%2Fcheck-in%2Ft');
  expect(posts).toEqual([]);
  expect(await stored(page)).toContain('"token":"t"');

  // Reopened signed out: the sign-in page says a check-in is waiting.
  await page.unrouteAll();
  await mockApi(page, {signedIn: false});
  await page.goto('/progress');
  await expect(page.getByRole('status').filter({hasText: 'saved on this phone'})).toHaveText('A check-in is saved on this phone, and you are not checked in yet. Sign in to send it.');
});

test('another member’s saved check-in is never sent or shown, and old ones expire', async ({page}) => {
  await page.addInitScript(([key, now]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(key, JSON.stringify([
      {memberId: 'someone-else', token: 't', password: 'theirs', code: null, savedAt: now, title: 'Service workday', eventId: 'e'},
      {memberId: 'm', token: 'old', password: 'stale', code: null, savedAt: now - 12 * 60 * 60 * 1000 - 1, title: 'Last night', eventId: 'x'},
    ]));
  }, [QUEUE, Date.now()] as const);
  const {posts} = await open(page);
  await expect(page.getByRole('button', {name: 'Confirm my attendance'})).toBeVisible();
  await expect(page.getByText(saved)).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.waitForTimeout(300);
  expect(posts).toEqual([]);
  // The expired entry is gone, password and all; the other member's waits for them.
  const left = JSON.parse((await stored(page))!) as Array<{memberId: string}>;
  expect(left.map((e) => e.memberId)).toEqual(['someone-else']);
  expect(await stored(page)).not.toContain('stale');
});

test('the saved and refused states fit a 320 px phone and 200% text', async ({page}) => {
  const {answer, signal} = await open(page);
  for (const width of [320, 188]) {
    await page.setViewportSize({width, height: 640});
    await page.goto('/check-in/t');
    await saveOffline(page, signal);
    await expectNoSidewaysScroll(page, ` saved, at ${width} px`);
    await page.getByRole('link', {name: 'Back to my progress'}).click();
    answer({status: 410, json: {code: 'CHECK_IN_CLOSED', message: 'The check-in window is closed.'}});
    await signal(true);
    await page.getByRole('link', {name: 'See what to do'}).click();
    await expect(page.getByRole('link', {name: 'Request points for this event'})).toBeVisible();
    await expectNoSidewaysScroll(page, ` closed, at ${width} px`);
    answer({json: {status: 'ACCEPTED'}});
  }
});
