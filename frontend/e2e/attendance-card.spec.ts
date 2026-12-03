import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** The attendance record lives in the Progress scoreboard now (Phase 1, spec decisions 2–6). */
const summary = (extra: Record<string, unknown>) => ({
  mandatoryHeld: 0, mandatoryAttended: 0, excused: 0, unexcused: 0, streak: 0, ratePercent: null,
  recent: [], semesterCounted: 0, semesterAttended: 0, semesterPercent: null, highAttendance: false, highPercent: 80, ...extra,
});

test('each square says what happened: attended, missed, waiting for an officer, excused', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [], summary: summary({
    streak: 1, recent: ['ATTENDED', 'MISSED', 'WAITING', 'EXCUSED', 'ATTENDED'], semesterCounted: 6, semesterAttended: 4, semesterPercent: 67})}}});
  await page.goto('/progress');
  const strip = page.getByRole('group', {name: 'Attendance this semester'});
  await expect(strip).toContainText('1 in a row');
  await expect(strip).toContainText('67% of events this semester');
  await expect(strip).not.toContainText('High attendance');
  await expect(strip.getByRole('img')).toHaveAttribute('aria-label', 'Last 5 mandatory events, oldest first: attended, missed, waiting for an officer, excused, attended');
  await expect(strip.locator('.seg-waiting')).toHaveCount(1);
});

test('at or above the threshold, the strip says High attendance', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [], summary: summary({
    streak: 3, recent: ['ATTENDED', 'ATTENDED', 'ATTENDED'], semesterCounted: 5, semesterAttended: 4, semesterPercent: 80, highAttendance: true})}}});
  await page.goto('/progress');
  await expect(page.getByRole('group', {name: 'Attendance this semester'})).toContainText('High attendance');
});

test('before the first event, the scoreboard says when attendance starts showing', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [], summary: summary({})}}});
  await page.goto('/progress');
  await expect(page.getByText('Your attendance shows here after the first event this semester.')).toBeVisible();
  await expect(page.getByRole('group', {name: 'Attendance this semester'})).toHaveCount(0);
});
