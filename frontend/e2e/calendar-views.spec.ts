import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

/** docs/mobile-ux-plan.md item 3: Google Calendar–style views, Week first. */
const ev = (id: string, title: string, opens: string, closes: string, extra: Record<string, unknown> = {}) => ({
  id, title, category: 'Service', points: 1, mandatory: false, kind: 'POINTS', status: 'UPCOMING',
  opens_at: opens, closes_at: closes, location: 'MSC', can_request_absence: false, ...extra,
});
// Thursday Dec 3, 2026 (Central = UTC-6): 6:30–8:00 PM and an overlapping 7–9 PM; Saturday Dec 5 at 10 AM; a 3-day drive.
const events = [
  ev('a', 'Firesides', '2026-12-04T00:30:00Z', '2026-12-04T02:00:00Z'),
  ev('b', 'Study hall', '2026-12-04T01:00:00Z', '2026-12-04T03:00:00Z'),
  ev('c', 'Food bank', '2026-12-05T16:00:00Z', '2026-12-05T18:00:00Z'),
  ev('d', 'Thanksgiving drive', '2026-12-01T06:00:00Z', '2026-12-04T06:00:00Z', {all_day: true, kind: 'CALENDAR', category: null, points: 0}),
];

test('the Events tab opens a week grid, and every event opens from it', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events, summary: {}}}});
  await page.goto('/events/calendar?mode=week&day=2026-12-03');
  await expect(page.getByRole('radio', {name: 'Week'})).toBeChecked();
  const grid = page.getByRole('region', {name: 'Nov 29 – Dec 5, 2026'});
  await expect(grid).toBeVisible();
  // Overlapping events sit side by side; both open.
  const thursday = grid.getByRole('group', {name: 'Thursday, December 3'});
  await expect(thursday.getByRole('link', {name: /Firesides/})).toBeVisible();
  await expect(thursday.getByRole('link', {name: /Study hall/})).toBeVisible();
  // The multi-day drive is in the all-day row on each of its days.
  await expect(grid.getByRole('link', {name: 'Thanksgiving drive'})).toHaveCount(3);
  await expectNoSidewaysScroll(page);

  await thursday.getByRole('link', {name: /Firesides/}).click();
  await expect(page).toHaveURL(/\/events\/a$/);
});

test('switching views, moving by a week, and tapping a day', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events, summary: {}}}});
  await page.goto('/events/calendar?mode=week&day=2026-12-03');
  await page.getByRole('button', {name: 'Next week'}).click();
  await expect(page.getByRole('region', {name: 'Dec 6 – Dec 12, 2026'})).toBeVisible();
  await expect(page).toHaveURL(/mode=week&day=2026-12-10/);
  await page.getByRole('button', {name: 'Previous week'}).click();
  await page.getByRole('button', {name: 'Saturday, December 5'}).click();
  await expect(page.getByRole('radio', {name: 'Day', exact: true})).toBeChecked();
  await expect(page.getByRole('region', {name: 'Saturday, December 5'}).getByRole('link', {name: /Food bank/})).toBeVisible();

  await page.getByRole('radio', {name: '3 Days'}).click();
  await expect(page).toHaveURL(/mode=3day/);
  await page.getByRole('radio', {name: 'Month'}).click();
  await expect(page.getByRole('region', {name: 'December 2026'})).toBeVisible();
  await page.getByRole('radio', {name: 'List'}).click();
  await expect(page).toHaveURL(/\/events$/);
});

test('the Events tab remembers the last view and starts on Week', async ({page, isMobile}) => {
  test.skip(!isMobile, 'phone tab bar');
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events, summary: {}}}});
  await page.goto('/progress');
  await page.locator('.tabbar').getByRole('link', {name: 'Events'}).click();
  await expect(page.getByRole('radio', {name: 'Week'})).toBeChecked();
  await page.getByRole('radio', {name: 'Month'}).click();
  await page.goto('/progress');
  await page.locator('.tabbar').getByRole('link', {name: 'Events'}).click();
  await expect(page.getByRole('radio', {name: 'Month'})).toBeChecked();
});

/** The switch's segments and the date row's buttons, measured: where each sits and whether its label fits on one line. */
async function headerLayout(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element) => el.getBoundingClientRect();
    const segments = [...document.querySelectorAll('.events-switch .segment')] as HTMLElement[];
    const [today, previous, next] = [...document.querySelectorAll('.calendar-nav .button')].map(box);
    return {
      switchWidth: box(document.querySelector('.events-switch .segmented')!).width,
      rowWidth: box(document.querySelector('.events-switch')!).width,
      tops: segments.map((s) => Math.round(box(s).top)),
      widths: segments.map((s) => Math.round(box(s).width)),
      heights: segments.map((s) => box(s).height),
      clipped: segments.filter((s) => s.scrollWidth > s.clientWidth || box(s).height > 48).map((s) => s.textContent),
      fontSize: parseFloat(getComputedStyle(segments[0]).fontSize),
      title: box(document.querySelector('.calendar-head h2')!),
      today, previous, next,
    };
  });
}

test('on a phone the view switch spans its own row and the date buttons sit on the row below the title', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events, summary: {}}}});
  for (const width of [320, 375]) {
    await page.setViewportSize({width, height: 740});
    for (const path of ['/events/calendar?mode=week&day=2026-12-03', '/events/calendar?day=2026-12-03']) {
      await page.goto(path);
      await expect(page.locator('.calendar-head h2')).toBeVisible();
      const at = await headerLayout(page);
      expect(at.switchWidth, `full width at ${width}`).toBeCloseTo(at.rowWidth, 0);
      expect(new Set(at.tops).size, `one row at ${width}`).toBe(1);
      expect(Math.max(...at.widths) - Math.min(...at.widths), `equal segments at ${width}`).toBeLessThanOrEqual(1);
      expect(Math.min(...at.heights)).toBeGreaterThanOrEqual(44);
      expect(at.clipped, `labels on one line at ${width}`).toEqual([]);
      expect(at.fontSize).toBeGreaterThanOrEqual(14);
      // Today on the left under the title, the arrows at the right edge.
      expect(at.today.top).toBeGreaterThanOrEqual(at.title.bottom);
      expect(at.previous.top).toBe(at.today.top);
      expect(at.next.right).toBeGreaterThan(at.title.right);
      expect(Math.min(at.today.height, at.previous.width, at.next.width)).toBeGreaterThanOrEqual(44);
      await expectNoSidewaysScroll(page, ` on ${path} at ${width}`);
    }
  }
});

test('on a desktop the view switch and the date buttons keep their layout', async ({page, isMobile}) => {
  test.skip(isMobile, 'desktop layout');
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events, summary: {}}}});
  await page.goto('/events/calendar?mode=week&day=2026-12-03');
  await expect(page.locator('.calendar-head h2')).toBeVisible();
  const at = await headerLayout(page);
  expect(at.switchWidth).toBeLessThanOrEqual(280);
  // Title and buttons share one row.
  expect(at.today.top).toBeLessThan(at.title.bottom);
  expect(at.today.left).toBeGreaterThan(at.title.right);
});
