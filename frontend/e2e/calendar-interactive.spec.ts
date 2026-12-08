import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

/** docs/product-plan.md B3: every event is reachable on a crowded day, without hover. */
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 11, 4, hour, minute)).toISOString(); // Dec 3, evening in Central
const ev = (id: string, title: string, opens: string, closes: string, extra: Record<string, unknown> = {}) => ({
  id, title, category: 'Service', points: 1, mandatory: false, kind: 'POINTS', status: 'UPCOMING',
  opens_at: opens, closes_at: closes, location: null, can_request_absence: false, ...extra,
});
const crowded = Array.from({length: 12}, (_, i) =>
  ev('c' + i, `Crowded event ${String(i + 1).padStart(2, '0')}` + (i === 0 ? ' with a very long name that keeps going on and on' : ''), at(0, i * 4), at(1, i * 4)));
const drive = ev('d', 'Thanksgiving drive', '2026-12-08T06:00:00Z', '2026-12-11T06:00:00Z', {all_day: true, kind: 'CALENDAR', category: null, points: 0});

async function open(page: Page, day: string) {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [...crowded, drive], summary: {}}}});
  await page.goto('/events/calendar?day=' + day);
}

test('a crowded day shows its first events and the rest are one click away', async ({page, isMobile}) => {
  test.skip(!!isMobile, 'desktop layout');
  await open(page, '2026-12-03');
  const calendar = page.getByRole('region', {name: 'December 2026'});
  await expect(calendar.getByRole('group', {name: 'December 2026'}).getByRole('link', {name: /Crowded event/})).toHaveCount(2);
  await expect(calendar.getByRole('button', {name: /\+10 more/})).toBeVisible();
  // The chosen day's full list, in time order, sits under the grid.
  const agenda = calendar.locator('.calendar-selected');
  await expect(agenda.getByRole('listitem')).toHaveCount(12);
  await expect(agenda.getByRole('heading', {level: 3}).nth(2)).toHaveText('Crowded event 02');

  // Keyboard: the second chip is reachable and opens its event; Back returns to the same day.
  const chip = calendar.getByRole('group', {name: 'December 2026'}).getByRole('link', {name: /Crowded event 02/});
  await chip.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/events\/c1$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/events\/calendar\?day=2026-12-03$/);
  await expect(page.getByRole('region', {name: 'December 2026'}).getByRole('button', {pressed: true})).toContainText('12 events');
  await expectNoSidewaysScroll(page);
});

test('choosing a day puts it in the address, so a refresh keeps it', async ({page, isMobile}) => {
  test.skip(!!isMobile, 'desktop layout');
  await open(page, '2026-12-03');
  await page.getByRole('region', {name: 'December 2026'}).getByRole('button', {name: /Tuesday, December 8(?!\d)/}).click();
  await expect(page).toHaveURL(/day=2026-12-08$/);
  await page.reload();
  await expect(page.getByRole('heading', {name: 'Tuesday, December 8'})).toBeVisible();
});

test('a multi-day event shows on every day it covers', async ({page, isMobile}) => {
  test.skip(!!isMobile, 'desktop layout');
  await open(page, '2026-12-09');
  const calendar = page.getByRole('region', {name: 'December 2026'});
  await expect(calendar.getByRole('group', {name: 'December 2026'}).getByRole('link', {name: /Thanksgiving drive/})).toHaveCount(3); // Dec 8, 9, 10 (ends midnight on the 11th)
  await expect(calendar.locator('.calendar-selected').getByText('Day 2 of 3')).toBeVisible();
});

test('on a phone, tapping a day opens its events in a sheet', async ({page, isMobile}) => {
  test.skip(!isMobile, 'phone layout');
  await open(page, '2026-12-01');
  const calendar = page.getByRole('region', {name: 'December 2026'});
  await expect(calendar.getByRole('group', {name: 'December 2026'}).getByRole('link')).toHaveCount(0); // too small for links; the sheet has them
  await calendar.getByRole('button', {name: /Thursday, December 3(?!\d)/}).click();
  const sheet = page.getByRole('dialog', {name: 'Thursday, December 3'});
  await expect(sheet.getByText('12 events, in order')).toBeVisible();
  await expect(sheet.getByRole('listitem')).toHaveCount(12);
  await sheet.getByRole('link', {name: /Crowded event 02/}).click();
  await expect(page).toHaveURL(/\/events\/c1$/);
  await expect(page.getByRole('heading', {level: 1, name: /Crowded event 02/})).toBeVisible(); // the event page has opened
  await page.goBack();
  await expect(page).toHaveURL(/day=2026-12-03$/);
  await expect(page.getByRole('heading', {name: 'Thursday, December 3'})).toBeVisible();
  await expectNoSidewaysScroll(page);
});
