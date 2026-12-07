import {test, expect} from '@playwright/test';
import {daysAgo, daysAhead, demoData, ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

/** Calendar-only events come from the One Army Google Calendar: everyone sees them, nobody checks in or earns points. */
const memberEvents = () => {
  const base = demoData('/api/me/events', 'member') as {summary: unknown; events: unknown[]};
  return {
    ...base,
    events: [
      ...base.events,
      ev('c1', 'First Day of Classes', daysAgo(30), 'ENDED', {kind: 'CALENDAR', category: null, points: 0, all_day: true, location: null}),
      ev('c2', 'Songfest Dress Rehearsal', daysAhead(2), 'UPCOMING', {kind: 'CALENDAR', category: null, points: 0, location: 'Rudder Auditorium'}),
      ev('c3', 'Blackout T-Shirt Sales', daysAgo(0.1), 'HAPPENING', {kind: 'CALENDAR', category: null, points: 0, all_day: true, location: null}),
    ],
  };
};

test('members see calendar-only events without points or check-in', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': memberEvents()}});
  await page.goto('/events');

  const now = page.getByRole('region', {name: 'Happening now'});
  const shirt = now.getByRole('listitem').filter({hasText: 'Blackout T-Shirt Sales'});
  await expect(shirt).toContainText('All day');
  await expect(shirt).toContainText('Happening now');
  await expect(shirt).not.toContainText('points');

  const rehearsal = page.getByRole('region', {name: 'Upcoming'}).getByRole('listitem').filter({hasText: 'Songfest Dress Rehearsal'});
  await expect(rehearsal).not.toContainText('points');
  await expect(rehearsal).toContainText('Rudder Auditorium');

  // Past calendar-only events carry no "Missed"/"Not attended" badge.
  const classes = page.getByRole('region', {name: 'Past events'}).getByRole('listitem').filter({hasText: 'First Day of Classes'});
  await expect(classes).toContainText('All day');
  await expect(classes).not.toContainText(/Missed|Not attended/);
  await expectNoSidewaysScroll(page);

  await rehearsal.getByRole('link').click();
  await expect(page).toHaveURL(/\/events\/c2$/);
  await expect(page.getByText('No points', {exact: true})).toBeVisible();
  await expect(page.getByText('On the One Army calendar. There is no check-in for it.')).toBeVisible();
  await expect(page.getByRole('button', {name: /Request excused absence/})).toHaveCount(0);
});

test('the calendar marks days that only have calendar events', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': memberEvents()}});
  await page.goto('/events/calendar');
  await expect(page.getByRole('list', {name: 'Legend'})).toContainText('No points');
});

test('long semesters show the next events first, with the rest one tap away', async ({page}) => {
  const many = Array.from({length: 30}, (_, i) =>
    ev('m' + i, 'Calendar item ' + (i + 1), daysAhead(i + 1), 'UPCOMING', {kind: 'CALENDAR', category: null, points: 0}));
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {summary: null, events: many}}});
  await page.goto('/events');
  const upcoming = page.getByRole('region', {name: 'Upcoming'});
  await expect(upcoming.getByRole('listitem')).toHaveCount(12);
  await upcoming.getByRole('button', {name: 'Show 18 more upcoming'}).click();
  await expect(upcoming.getByRole('listitem')).toHaveCount(30);
});

test('a calendar-only check-in link says there is nothing to check in to', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/check-ins/cal': {id: 'c2', title: 'Songfest Dress Rehearsal', category: null, points: 0,
    opens_at: daysAgo(0.01), closes_at: daysAhead(0.05), password_required: false, kind: 'CALENDAR'}}});
  await page.goto('/check-in/cal');
  await expect(page.getByText('This event is on the One Army calendar only. It has no check-in and no points.')).toBeVisible();
  await expect(page.getByRole('button', {name: /Confirm my attendance/})).toHaveCount(0);
});

test('officers filter calendar-only events and make one a points event', async ({page}) => {
  const calendarEvent = {id: 'c2', semester_id: 's', title: 'Songfest Dress Rehearsal', category: null, points: 0, opens_at: daysAhead(2), closes_at: daysAhead(2.1),
    closed: false, password_required: false, mandatory: false, location: 'Rudder Auditorium', attendee_count: 0, kind: 'CALENDAR', all_day: false};
  const officerEvents = [...(demoData('/api/officer/events') as unknown[]), calendarEvent];
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {
      '/api/officer/events': officerEvents,
      '/api/officer/events/c2/attendance': {validCount: 0, attendance: [], event: calendarEvent},
      '/api/officer/events/c2/requirement': {set: false},
    },
    onWrite: (path, body) => {
      writes.push({path, body});
      return {status: 'OK'};
    },
  });
  await page.goto('/officer/events');
  await page.getByLabel('Show events').selectOption('calendar');
  const row = page.getByRole('row').filter({hasText: 'Songfest Dress Rehearsal'});
  await expect(row).toContainText('Calendar only');
  await expect(page.getByRole('row').filter({hasText: 'Firesides'})).toHaveCount(0);

  await row.getByRole('link', {name: 'Open'}).click();
  await expect(page).toHaveURL(/\/officer\/events\/c2$/);
  await expect(page.getByText('On the calendar only: members see it, but it has no check-in or points.')).toBeVisible();
  await expect(page.getByRole('button', {name: /Show link and QR/})).toHaveCount(0);
  await expect(page.getByRole('region', {name: 'Point requirement'})).toBeVisible();

  await page.getByRole('button', {name: 'Assign points'}).click();
  const sheet = page.getByRole('dialog', {name: 'Assign points'});
  await expect(sheet.getByLabel('Type')).not.toHaveValue(''); // Assign points starts with a type chosen
  await sheet.getByLabel('Event name').fill('Songfest Rehearsal');
  await sheet.getByLabel('Type').selectOption('Brotherhood');
  await sheet.getByLabel('Points', {exact: true}).fill('3');
  await sheet.getByLabel(/Mandatory event/).check();
  await sheet.getByRole('button', {name: 'Save event'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/events/c2/edit')?.body).toMatchObject({
    title: 'Songfest Rehearsal', earnsPoints: true, category: 'Brotherhood', points: 3, mandatory: true, location: 'Rudder Auditorium', allDay: false});
  await expect(sheet).toBeHidden();
});

test('officers edit a calendar-only event in full, including all-day dates', async ({page}) => {
  const allDay = {id: 'c3', semester_id: 's', title: 'Blackout T-Shirt Sales', category: null, points: 0, opens_at: '2026-11-09T06:00:00.000Z',
    closes_at: '2026-11-14T06:00:00.000Z', closed: false, password_required: false, mandatory: false, location: null, attendee_count: 0, kind: 'CALENDAR', all_day: true};
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {'/api/officer/events/c3/attendance': {validCount: 0, attendance: [], event: allDay}, '/api/officer/events/c3/requirement': {set: false}},
    onWrite: (path, body) => {
      writes.push({path, body});
      return {status: 'SAVED', checkIns: 0};
    },
  });
  await page.goto('/officer/events/c3');
  await page.getByRole('button', {name: 'Edit event'}).click();
  const sheet = page.getByRole('dialog', {name: 'Edit event'});
  await expect(sheet.getByLabel('All day')).toBeChecked();
  await expect(sheet.getByLabel('Day', {exact: true})).toHaveValue('2026-11-09');
  await expect(sheet.getByLabel('Last day (optional)')).toHaveValue('2026-11-13');
  await expect(sheet.getByLabel('Type')).toHaveValue('');
  await expect(sheet.getByLabel(/Mandatory event/)).not.toBeChecked();
  await sheet.getByLabel('Last day (optional)').fill('2026-11-15');
  await sheet.getByLabel('Place (optional)').fill('MSC Flagroom');
  await sheet.getByRole('button', {name: 'Save event'}).click();
  // Nov 9 through Nov 15, midnight to midnight Central (CST is UTC-6).
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/events/c3/edit')?.body).toEqual({
    title: 'Blackout T-Shirt Sales', opensAt: '2026-11-09T06:00:00.000Z', closesAt: '2026-11-16T06:00:00.000Z', allDay: true, location: 'MSC Flagroom',
    earnsPoints: false, category: null, points: null, mandatory: false, lateAfter: null, startsAt: null, endsAt: null});
});
