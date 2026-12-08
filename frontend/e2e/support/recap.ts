import {expect, type Page} from '@playwright/test';

// A member's semester recap (T15), for the recap browser tests. Synthetic data only.
export const TODAY = new Date('2026-12-05T18:00:00Z'); // inside the last two weeks of Fall 2026

export const fall = {id: 's', name: 'Fall 2026', starts_on: '2026-08-24', ends_on: '2026-12-13'};
export const spring = {id: 'p', name: 'Spring 2026', starts_on: '2026-01-12', ends_on: '2026-05-08', closed: true};
export const nextSpring = {id: 'n', name: 'Spring 2027', starts_on: '2027-01-11', ends_on: '2027-05-07'};

export const recap = {
  semester: {id: 's', name: 'Fall 2026', startsOn: '2026-08-24', endsOn: '2026-12-13'},
  firstName: 'Jordan',
  categories: [
    {name: 'Service', earned: 7, required: 6, complete: true},
    {name: 'Brotherhood', earned: 3, required: 3, complete: true},
    {name: 'Leadership', earned: 3, required: 4, complete: false},
  ],
  categoriesCompleted: 2,
  eventsAttended: 14,
  firstEvent: {title: 'Welcome back meeting', on: '2026-09-03'},
  busiestMonth: {month: '2026-10', events: 6},
  mandatoryHeld: 9,
  mandatoryAttended: 7,
  mandatoryPercent: 88,
  longestStreak: 5,
  gdComplete: true,
  goalsCompleted: 3,
  challengeRounds: 12,
};

const progress = {
  semester: {startsOn: '2026-08-24', endsOn: '2026-12-13'},
  categories: Object.fromEntries(recap.categories.map((c) => [c.name, {earned: c.earned, required: c.required, remaining: Math.max(0, c.required - c.earned),
    pace: {status: c.complete ? 'COMPLETE' : 'AT_RISK', expectedByToday: 3.8, perWeekToCatchUp: 1, daysLeft: 8, dueOn: '2026-12-13'}}])),
};

/** Signs in Jordan, a member, with a fixed date; `semesters` are newest first like the server's list. */
export async function mockRecap(page: Page, opts: {semesters?: object[]; recaps?: Record<string, object>; theme?: string} = {}) {
  await page.clock.setFixedTime(TODAY);
  if (opts.theme) await page.addInitScript((t) => localStorage.setItem('theme', t), opts.theme);
  const recaps = opts.recaps ?? {s: recap, p: {...recap, semester: {...recap.semester, id: 'p', name: 'Spring 2026'}, eventsAttended: 9}};
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path === '/api/me/recap') {
      const found = recaps[url.searchParams.get('semesterId') ?? ''];
      return found ? route.fulfill({json: found}) : route.fulfill({status: 404, json: {code: 'RECAP_NOT_READY', message: 'Your recap opens on 2027-04-23.'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Jordan Avery Lee', role: 'member'} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? (opts.semesters ?? [fall, spring]) :
      path === '/api/me/progress' ? progress :
      path === '/api/me/notifications' ? {items: [{key: 'recap:s', type: 'RECAP', title: 'Your Fall 2026 recap is ready', href: '/recap', occurredAt: '2026-11-29T06:00:00Z', read: false}], unreadCount: 1} :
      [];
    return route.fulfill({json});
  });
}

/** Waits until card `index` (from 0) has snapped fully into place. */
export async function expectCardShown(page: Page, index: number) {
  await expect.poll(() => page.locator('.recap-track').evaluate((el) => el.scrollLeft / el.clientWidth)).toBeCloseTo(index, 1);
}
