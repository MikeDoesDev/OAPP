import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

/**
 * docs/mobile-ux-plan.md item 15: phones enlarge text by zooming the page, so 200% text on a 375 px phone lays out
 * at about 188 px. The main screens must not need a sideways scroll there.
 */
const screens = ['/progress', '/events', '/events/calendar', '/group', '/group/activity', '/group/challenges', '/members', '/me'];

test('the main screens fit at 200% text on a phone', async ({page}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({width: 188, height: 406});
  await mockApi(page, {role: 'member'});
  for (const path of screens) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible();
    await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>('.fold details').forEach((d) => { d.open = true; }));
    await page.waitForTimeout(300);
    await expectNoSidewaysScroll(page, ` on ${path}`);
  }
});
