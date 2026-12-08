import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';

/** The server names the file and checks permissions; here it answers like it does for someone allowed. */
async function serveCsv(page: Page, file: string) {
  await page.route((url) => url.pathname.endsWith('.csv'), (route) =>
    route.fulfill({
      contentType: 'text/csv;charset=UTF-8',
      headers: {'Content-Disposition': `attachment; filename="${file}"`},
      body: '\uFEFFMember\r\nAda Member\r\n',
    }),
  );
}

async function download(page: Page, link: ReturnType<Page['getByRole']>) {
  const started = page.waitForEvent('download');
  await link.click();
  return (await started).suggestedFilename();
}

test('officers download an event attendance sheet', async ({page}) => {
  await mockApi(page, {role: 'officer'});
  await serveCsv(page, 'one-army-attendance-chapter-meeting-2026-11-10.csv');
  await page.goto('/officer/events/e2');
  const attendance = page.getByRole('region', {name: 'Attendance'});
  const link = attendance.getByRole('link', {name: 'Download CSV'});
  await expect(link).toHaveAttribute('href', '/api/officer/events/e2/attendance.csv');
  expect(await download(page, link)).toBe('one-army-attendance-chapter-meeting-2026-11-10.csv');
});

test('officers download the semester member points', async ({page}) => {
  await mockApi(page, {role: 'officer'});
  await serveCsv(page, 'one-army-member-points-fall-2026-2026-12-08.csv');
  await page.goto('/officer/members');
  const points = page.getByRole('region', {name: 'Member points'});
  const link = points.getByRole('link', {name: 'Download CSV'});
  await expect(link).toHaveAttribute('href', '/api/officer/semesters/s/member-points.csv');
  expect(await download(page, link)).toBe('one-army-member-points-fall-2026-2026-12-08.csv');
});

test('finance reviewers download the reimbursements', async ({page}) => {
  await mockApi(page, {role: 'officer'});
  await serveCsv(page, 'one-army-reimbursements-2026-12-08.csv');
  await page.goto('/officer/requests/reimbursements');
  const queue = page.getByRole('region', {name: 'Reimbursements'});
  const link = queue.getByRole('link', {name: 'Download CSV'});
  await expect(link).toHaveAttribute('href', '/api/officer/reimbursements.csv');
  expect(await download(page, link)).toBe('one-army-reimbursements-2026-12-08.csv');
});

test('officers without the finance switch get no reimbursements download', async ({page}) => {
  await mockApi(page, {role: 'officer', overrides: {'/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer', positions: ['brotherhood'],
    canAdmin: false, adminExists: true, permissions: ['events_brotherhood', 'requests_brotherhood']}}});
  await page.goto('/officer/requests');
  await expect(page.getByRole('heading', {name: 'Excused absence requests'})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Download CSV'})).toHaveCount(0);
  await page.goto('/officer/members');
  await expect(page.getByRole('region', {name: 'Member points'}).getByRole('link', {name: 'Download CSV'})).toBeVisible();
});

test('members never see an officer download', async ({page}) => {
  await mockApi(page, {role: 'member'});
  for (const path of ['/officer/events/e2', '/officer/members', '/officer/requests/reimbursements', '/more/reimbursements']) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    await expect(page.getByRole('link', {name: 'Download CSV'})).toHaveCount(0);
  }
});
