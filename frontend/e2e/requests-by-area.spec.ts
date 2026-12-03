import {test, expect} from '@playwright/test';
import {daysAgo, mockApi} from './support/demo';

// Phase 3 (spec decisions 13–16): tabs by area with waiting counts; officers see only the areas they decide.
const absence = (id: string, title: string, category: string | null) => ({id, title, category, opens_at: daysAgo(5), reason: 'Exam',
  status: 'PENDING', submitted_at: daysAgo(4), decided_at: null, decision_note: null, decided_by_name: null,
  member_name: 'Alex Member', member_email: 'alex@example.com', attended: false});
const overrides = {
  '/api/officer/absences': [absence('a1', 'Food Bank', 'Service'), absence('a2', 'Chapter Meeting', null), absence('a3', 'Brotherhood Night', 'Brotherhood')],
};
const serviceChair = {id: 'm', displayName: 'Sam Service', role: 'officer', positions: ['service'], permissions: ['events_service', 'requests_service'], adminExists: true};

test('President sees every area with counts', async ({page}) => {
  await mockApi(page, {overrides});
  await page.goto('/officer/requests');
  const tabs = page.getByRole('navigation', {name: 'Request areas'});
  for (const name of ['All', 'Service', 'Brotherhood', 'Leadership', 'Gladiator Dash', 'Absences']) {
    await expect(tabs.getByRole('link', {name: new RegExp('^' + name)})).toBeVisible();
  }
  await tabs.getByRole('link', {name: /^Absences/}).click();
  await expect(page).toHaveURL(/\/officer\/requests\/absences$/);
  await expect(page.getByText('Chapter Meeting')).toBeVisible();
});

test('a Service chair sees Service and its absences only', async ({page}) => {
  await mockApi(page, {overrides: {...overrides, '/api/me': serviceChair}});
  await page.goto('/officer/requests/absences');
  const tabs = page.getByRole('navigation', {name: 'Request areas'});
  await expect(tabs.getByRole('link')).toHaveText([/^All/, /^Service/, /^Absences/]);
  await expect(page.getByText('Food Bank')).toBeVisible();
  await expect(page.getByText('Chapter Meeting')).toHaveCount(0);
  await expect(page.getByText('Brotherhood Night')).toHaveCount(0);
});

test('Social has no request tabs', async ({page}) => {
  await mockApi(page, {overrides: {...overrides,
    '/api/me': {id: 'm', displayName: 'Sol Social', role: 'officer', positions: ['social'], permissions: ['posts'], adminExists: true}}});
  await page.goto('/officer/requests');
  await expect(page.getByRole('link', {name: /^Requests/})).toHaveCount(0);
  await expect(page.getByRole('heading', {name: 'Officer Portal'})).toBeVisible(); // falls back to Overview
});

test('the old Absences address still works', async ({page}) => {
  await mockApi(page, {overrides});
  await page.goto('/officer/absences');
  await expect(page).toHaveURL(/\/officer\/requests\/absences$/);
});
