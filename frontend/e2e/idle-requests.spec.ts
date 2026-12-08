import {test, expect, type Page} from '@playwright/test';
import {mockApi} from './support/demo';
import {openOfficerPortal} from './support/nav';

/** Both screens made 44 API requests a minute while sitting idle before T8 (most queries refreshed every 15 seconds). */
const BEFORE = 44;

/**
 * API requests per minute while a screen sits open and untouched. Counts over two minutes, one full CALM cycle, so
 * member pages' 2-minute refreshes are included. Runs on a fake clock, so it takes seconds, not minutes.
 */
async function idleRequestsPerMinute(page: Page): Promise<number> {
  await page.waitForLoadState('networkidle');
  let requests = 0;
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/')) requests++;
  });
  for (let second = 0; second < 120; second++) {
    await page.clock.runFor(1000);
    await page.waitForTimeout(20); // let the mocked answers arrive, so each next refresh is scheduled
  }
  test.info().annotations.push({type: 'API requests per idle minute', description: String(requests / 2)});
  return requests / 2;
}

test('an idle Progress page makes at least 60% fewer requests than before', async ({page}) => {
  await page.clock.install();
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: 'Keep showing up, Alex.'})).toBeVisible();
  expect(await idleRequestsPerMinute(page)).toBeLessThanOrEqual(BEFORE * 0.4);
});

test('an idle Officer Portal makes at least 60% fewer requests than before', async ({page}) => {
  await page.clock.install();
  await mockApi(page, {role: 'officer'});
  await page.goto('/progress');
  await openOfficerPortal(page);
  await expect(page.getByRole('heading', {name: 'Decisions waiting'})).toBeVisible();
  expect(await idleRequestsPerMinute(page)).toBeLessThanOrEqual(BEFORE * 0.4);
});
