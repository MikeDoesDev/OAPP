import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';

/** A brand-new server (e.g. the first hosted deploy) has no semester at all. */
async function emptyServer(page: Page, role: 'officer' | 'member') {
  let semesters: Array<{id: string; name: string}> = [];
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role});
  await page.route('**/api/semesters', (route) => route.fulfill({json: semesters}));
  await page.route('**/api/officer/semesters/rollover', async (route) => {
    writes.push({path: '/api/officer/semesters/rollover', body: route.request().postDataJSON()});
    semesters = [{id: 's', name: 'Spring 2027'}];
    return route.fulfill({status: 201, json: {id: 's', copiedActivities: 0}});
  });
  return writes;
}

test('on a brand-new server, an officer can set up the first semester right away', async ({page}) => {
  const writes = await emptyServer(page, 'officer');
  await page.goto('/officer/semester');
  await expect(page.getByRole('heading', {name: 'Set up your first semester'})).toBeVisible();
  await expect(page.getByText('No semester configured')).toHaveCount(0);

  await page.getByRole('button', {name: 'Start a semester'}).click();
  const sheet = page.getByRole('dialog', {name: 'Start a semester'});
  await sheet.getByLabel('Semester name').fill('Spring 2027');
  await sheet.getByLabel('Academic year').fill('2026–2027');
  await sheet.getByLabel('Starts').fill('2027-01-12');
  await sheet.getByLabel('Ends').fill('2027-05-07');
  await expect(sheet.getByText(/Carry over from/)).toHaveCount(0); // nothing to carry over yet
  await sheet.getByRole('button', {name: 'Create semester'}).click();

  await expect.poll(() => writes[0]?.body).toEqual({
    name: 'Spring 2027', academicYear: '2026–2027', startsOn: '2027-01-12', endsOn: '2027-05-07',
    copyGdActivitiesFrom: null, previousSemester: null, closePrevious: false,
  });
  // The new semester is selected and the Officer Portal opens.
  await expect(page.getByRole('heading', {name: 'Set up your first semester'})).toHaveCount(0);
  await expect(page.locator('select').first()).toHaveValue('s');
});

test('a member on a brand-new server is told an officer will set it up', async ({page}) => {
  await emptyServer(page, 'member');
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: 'No semester configured'})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Start a semester'})).toHaveCount(0);
});

test('starting the next semester can close the current one without copying an activity list', async ({page}) => {
  const bodies: unknown[] = [];
  await mockApi(page, {onWrite: (path, body) => {
    if (path === '/api/officer/semesters/rollover') bodies.push(body);
    return {id: 's2', copiedActivities: 0};
  }});
  await page.goto('/officer/semester');
  await page.getByRole('button', {name: 'Start a semester'}).click();
  const sheet = page.getByRole('dialog', {name: 'Start a semester'});
  await sheet.getByLabel('Semester name').fill('Spring 2027');
  await sheet.getByLabel('Academic year').fill('2026–2027');
  await sheet.getByLabel('Starts').fill('2027-01-12');
  await sheet.getByLabel('Ends').fill('2027-05-07');
  await expect(sheet.getByText(/Carry over/)).toHaveCount(0);
  await sheet.getByLabel(/Also close Fall 2026/).check();
  await sheet.getByRole('button', {name: 'Create semester'}).click();
  await expect.poll(() => bodies[0]).toEqual(expect.objectContaining({copyGdActivitiesFrom: null, previousSemester: 's', closePrevious: true}));
});
