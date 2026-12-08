import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';
import {openOfficerPortal} from './support/nav';

/** Both screens made 44 API requests a minute while sitting idle before T8 (most queries refreshed every 15 seconds). */
const BEFORE = 44;
/** The request queues. Before T8a the officer badge loaded all four every 30 seconds just to count waiting rows. */
const QUEUES = ['/api/officer/point-requests', '/api/officer/absences', '/api/gd/requests', '/api/finance/reimbursements'];

/**
 * The API paths a screen asks for while it sits open and untouched for two minutes, one full CALM cycle, so member
 * pages' 2-minute refreshes are included. Runs on a fake clock, so it takes seconds, not minutes.
 */
async function idleRequests(page: Page): Promise<string[]> {
  await page.waitForLoadState('networkidle');
  const paths: string[] = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/api/')) paths.push(path);
  });
  for (let second = 0; second < 120; second++) {
    await page.clock.runFor(1000);
    await page.waitForTimeout(20); // let the mocked answers arrive, so each next refresh is scheduled
  }
  test.info().annotations.push({type: 'API requests per idle minute', description: String(paths.length / 2)});
  return paths;
}

test('an idle Progress page makes at least 60% fewer requests than before', async ({page}) => {
  await page.clock.install();
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: 'Keep showing up, Alex.'})).toBeVisible();
  expect((await idleRequests(page)).length / 2).toBeLessThanOrEqual(BEFORE * 0.4);
});

test('an idle Officer Portal makes at least 60% fewer requests than before, and loads no queue', async ({page}) => {
  await page.clock.install();
  await mockApi(page, {role: 'officer'});
  await page.goto('/progress');
  await openOfficerPortal(page);
  await expect(page.getByRole('heading', {name: 'Decisions waiting'})).toBeVisible();
  const paths = await idleRequests(page);
  expect(paths.length / 2).toBeLessThanOrEqual(BEFORE * 0.4);
  expect(paths.filter((p) => QUEUES.includes(p))).toEqual([]);
});

test("an idle officer's badge counts waiting decisions with one small request, not every queue", async ({page}) => {
  await page.clock.install();
  await mockApi(page, {role: 'officer'});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: 'Keep showing up, Alex.'})).toBeVisible();
  const paths = await idleRequests(page);
  expect(paths.filter((p) => p === '/api/officer/waiting')).toHaveLength(4); // every 30 seconds
  expect(paths.filter((p) => QUEUES.includes(p))).toEqual([]);
});
