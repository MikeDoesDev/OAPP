import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

type Summary = {semesterId: string; completed: number; total: number; dismissed: boolean; steps: Array<Record<string, unknown>>};

const profileTodo = {key: 'PROFILE', state: 'TODO', missing: ['cc_year', 'major', 'grad_month', 'grad_year'], to: '/me?edit=1&field=cc_year'};
const profileDone = {key: 'PROFILE', state: 'DONE', missing: [], to: '/me?edit=1'};
const pointsTodo = {key: 'POINTS', state: 'TODO', reviewedAt: null, pendingRequests: 0, to: '/attendance'};
const groupTodo = {key: 'GROUP', state: 'TODO', placement: 'UNASSIGNED', to: '/group'};
const groupWaiting = {key: 'GROUP', state: 'WAITING', placement: 'PENDING', to: '/group'};
const groupDone = {key: 'GROUP', state: 'DONE', placement: 'ASSIGNED', to: '/group/challenges'};

const summary = (steps: Array<Record<string, unknown>>, dismissed = false): Summary =>
  ({semesterId: 's', completed: steps.filter((s) => s.state === 'DONE').length, total: 3, dismissed, steps});

/** Progress, My attendance and Me over a fake server that remembers reviews and hiding. */
async function server(page: Page, start: Summary, control: {failing?: boolean} = {}) {
  const writes: Array<{path: string; body: unknown}> = [];
  let state = start;
  await mockApi(page, {role: 'member', overrides: {'/api/leadership/s/access': {manager: false}}});
  await page.route('**/api/me/onboarding**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET') {
      if (control.failing) return route.fulfill({status: 500, json: {message: 'Server error'}});
      return route.fulfill({json: state});
    }
    const body = request.postDataJSON();
    writes.push({path, body});
    if (path.endsWith('/points-reviewed')) {
      state = summary(state.steps.map((s) => (s.key === 'POINTS' ? {...s, state: 'DONE', reviewedAt: '2026-11-19T18:00:00Z'} : s)), state.dismissed);
    }
    if (path.endsWith('/dismiss')) state = {...state, dismissed: (body as {dismissed: boolean}).dismissed};
    return route.fulfill({json: state});
  });
  return writes;
}

test('a new member sees the next step open, and it leads to the first missing profile field', async ({page}) => {
  await server(page, summary([profileTodo, pointsTodo, groupTodo]));
  await page.goto('/progress');
  const list = page.getByRole('region', {name: /Getting started/});
  await expect(list.getByRole('heading', {name: 'Getting started · 0 of 3'})).toBeVisible();
  await expect(list.getByRole('progressbar', {name: 'Getting started'})).toHaveAttribute('aria-valuenow', '0');
  const current = list.locator('[aria-current="step"]');
  await expect(current).toContainText('Complete your profile');
  await expect(current).toContainText('Add your CC class, major and graduation date');
  await expect(list.getByRole('link', {name: 'Review my points'})).toBeVisible();
  await expect(list.getByRole('link', {name: 'Request a group'})).toHaveAttribute('href', '/group');
  await expectNoSidewaysScroll(page);
  await page.screenshot({path: `test-results/onboarding-new-${test.info().project.name}.png`, fullPage: true});

  await current.getByRole('link', {name: 'Finish my profile'}).click();
  await expect(page).toHaveURL(/\/me\?edit=1&field=cc_year$/);
  await expect(page.getByRole('form', {name: 'Edit profile'}).getByLabel('CC class')).toBeFocused();
});

test('reviewing points is an explicit choice on My attendance, separate from pending requests', async ({page}) => {
  const writes = await server(page, summary([profileDone, {...pointsTodo, pendingRequests: 1}, groupWaiting]));
  await page.goto('/progress');
  const list = page.getByRole('region', {name: /Getting started/});
  await expect(list.getByRole('heading', {name: 'Getting started · 1 of 3'})).toBeVisible();
  await expect(list.locator('[aria-current="step"]')).toContainText('Review your points');
  await expect(list).toContainText("1 point request is waiting for an officer. Reviewing doesn't change it.");
  await expect(list).toContainText('Awaiting placement.');

  await list.getByRole('link', {name: 'Review my points'}).click();
  await expect(page).toHaveURL(/\/progress#my-record$/); // My attendance is My record on Progress now
  const review = page.getByRole('region', {name: 'Checked your record?'});
  await expect(review).toContainText("It doesn't change or request any points.");
  await review.getByRole('button', {name: "I've reviewed my points"}).click();
  await expect(page.getByText('You reviewed your points on Nov 19.')).toBeVisible();
  expect(writes).toEqual([{path: '/api/me/onboarding/points-reviewed', body: {semester: 's'}}]);

  await page.goto('/progress');
  await expect(list.getByRole('heading', {name: 'Getting started · 2 of 3'})).toBeVisible();
  await expect(list.locator('[aria-current="step"]')).toContainText('Join a leadership group');
  await expect(list.locator('[aria-current="step"]').getByRole('link', {name: 'View my request'})).toBeVisible();
});

test('the list collapses on this device, hides for now, and comes back from Me', async ({page}) => {
  const writes = await server(page, summary([profileDone, pointsTodo, groupTodo]));
  await page.goto('/progress');
  const list = page.getByRole('region', {name: /Getting started/});
  await list.getByRole('button', {name: 'Collapse'}).click();
  await expect(list.getByRole('list')).toHaveCount(0);
  await expect(list.getByRole('button', {name: 'Show steps'})).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(list.getByRole('button', {name: 'Show steps'})).toBeVisible();
  await list.getByRole('button', {name: 'Show steps'}).click();

  await list.getByRole('button', {name: 'Hide for now'}).click();
  await expect(page.getByText('Hidden. Find it again in Me.')).toBeVisible();
  await expect(list).toHaveCount(0);
  expect(writes.at(-1)).toEqual({path: '/api/me/onboarding/dismiss', body: {semester: 's', dismissed: true}});

  await page.goto('/me');
  const link = page.getByRole('button', {name: /Getting started/});
  await expect(link).toContainText('1 of 3 done · hidden on Progress');
  await link.click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(list.getByRole('heading', {name: 'Getting started · 1 of 3'})).toBeVisible();
  expect(writes.at(-1)).toEqual({path: '/api/me/onboarding/dismiss', body: {semester: 's', dismissed: false}});
});

test('a returning member who finished everything sees no checklist, only credit in Me', async ({page}) => {
  await server(page, summary([profileDone, {...pointsTodo, state: 'DONE', reviewedAt: '2026-09-01T12:00:00Z'}, groupDone]));
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(page.getByRole('region', {name: /Getting started/})).toHaveCount(0);
  await page.goto('/me');
  await expect(page.getByRole('button', {name: /Getting started/})).toContainText('All 3 steps done');
});

test('a failed load offers Retry', async ({page}) => {
  const control = {failing: true};
  await server(page, summary([profileTodo, pointsTodo, groupTodo]), control);
  await page.goto('/progress');
  const list = page.getByRole('region', {name: 'Getting started'});
  await expect(list).toContainText("Your checklist didn't load.");
  control.failing = false;
  await list.getByRole('button', {name: 'Retry'}).click();
  await expect(page.getByRole('heading', {name: 'Getting started · 0 of 3'})).toBeVisible();
});

test('a check-in link goes straight to the event, with no checklist in the way', async ({page}) => {
  await server(page, summary([profileTodo, pointsTodo, groupTodo]));
  await page.goto('/check-in/demo'); // the demo data's open check-in (its window moves with the clock)
  await expect(page.getByRole('heading', {level: 1, name: 'Ring Dunk Support'})).toBeVisible();
  await expect(page.getByText(/Getting started/)).toHaveCount(0);
});
