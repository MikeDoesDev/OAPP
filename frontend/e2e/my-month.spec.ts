import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const month = {
  month: '2026-11', partial: true, daysSoFar: 20, daysInMonth: 30,
  summary: {completed: 1, habitWeeksOnTarget: 1, habitWeeksCounted: 2, steadiestHabit: null},
  goals: [
    {id: 'h', title: 'Work out', kind: 'HABIT', startedThisMonth: false, weeksOnTarget: 1, weeksCounted: 2,
      weeks: [
        {weekOf: '2026-11-02', logged: 4, target: 4, onTarget: true, inProgress: false},
        {weekOf: '2026-11-09', logged: 0, target: 4, onTarget: false, inProgress: false},
        {weekOf: '2026-11-16', logged: 2, target: 4, onTarget: false, inProgress: true},
      ]},
    {id: 'c', title: 'Pages', kind: 'COUNT', startedThisMonth: false, logged: 50, cumulative: 90, target: 300},
    {id: 'd', title: 'Call grandpa', kind: 'DONE', startedThisMonth: true, completedThisMonth: true, status: 'DONE_THIS_MONTH'},
  ],
};

test('My month shows each goal in its own terms, with nothing logged never shown as failure', async ({page}) => {
  const asked: string[] = [];
  await mockApi(page, {role: 'member'});
  await page.route('**/api/me/goals/month*', (r) => {
    asked.push(new URL(r.request().url()).search);
    return r.fulfill({json: month});
  });
  await page.goto('/group');
  await page.getByRole('link', {name: 'My month'}).click();
  await expect(page.getByRole('heading', {name: 'My month', level: 1})).toBeVisible();
  await expect(page.getByText('so far: 20 of 30 days')).toBeVisible();
  const summary = page.getByRole('region', {name: 'This month in short'});
  await expect(summary).toContainText('1goal completed');
  await expect(summary).toContainText('1 of 2habit weeks on target');
  await expect(page.getByText('1 of 2 weeks on target')).toBeVisible();
  await expect(page.getByText('4 of 4')).toBeVisible();
  await expect(page.getByText(/nothing logged/)).toBeVisible();
  await expect(page.getByText(/this week/)).toBeVisible();
  await expect(page.getByText(/failed|missed/i)).toHaveCount(0);
  await expect(page.getByText('50 logged this month · 90 of 300 in all')).toBeVisible();
  await expect(page.getByText('Done this month')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Next month'})).toBeDisabled();
  await page.getByRole('button', {name: 'Previous month'}).click();
  await expect.poll(() => asked.at(-1)).toMatch(/month=\d{4}-\d{2}/);
  await expectNoSidewaysScroll(page);
});

test('My month writes amounts in each goal\'s unit, and a goal set mid-week starts without a miss', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.route('**/api/me/goals/month*', (r) => r.fulfill({json: {
    ...month,
    summary: {completed: 0, habitWeeksOnTarget: 0, habitWeeksCounted: 0, steadiestHabit: null},
    goals: [
      {id: 'p', title: 'Pray', kind: 'HABIT', unit: 'MINUTES', emoji: '🙏', startedThisMonth: true, weeksOnTarget: 0, weeksCounted: 0,
        weeks: [{weekOf: '2026-11-09', logged: 45, target: 150, onTarget: false, inProgress: false, partWeek: true}]},
      {id: 'r', title: 'Run', kind: 'COUNT', unit: 'MILES', startedThisMonth: false, logged: 155, cumulative: 310, target: 1000},
    ],
  }}));
  await page.goto('/group/month');
  await expect(page.getByText('45 of 150 min')).toBeVisible();
  await expect(page.getByText(/set mid-week/)).toBeVisible();
  await expect(page.getByText('No full weeks yet')).toBeVisible();
  await expect(page.getByText('15.5 mi logged this month · 31 of 100 mi in all')).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Pray'})).toBeVisible(); // the emoji is decoration
});
