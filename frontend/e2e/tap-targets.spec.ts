import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/**
 * docs/mobile-ux-plan.md item 9: on a phone, everything people tap is at least 44 × 44 px.
 * Exceptions, each with a bigger hit area than its box: month-grid days (the whole cell), names in a sentence and the
 * phone number (an invisible margin), checkboxes (their label is the target), and a notification's title (its link
 * covers the whole card).
 */
const screens = ['/', '/progress', '/events', '/events/calendar', '/group', '/group/activity', '/group/challenges', '/group/month',
  '/me', '/members', '/members/x0', '/more', '/more/docs', '/more/bulletin', '/attendance', '/notifications'];

test('every tap target on the main screens is at least 44 px on a phone', async ({page}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({width: 375, height: 812});
  await mockApi(page, {role: 'member'});
  for (const path of screens) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const small = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>(
      'a[href],button,[role=radio],[role=tab],input:not([type=hidden]),select,summary')).flatMap((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return [];
      if (r.width >= 44 && r.height >= 44) return [];
      if (el.matches('.calendar-day-button,.activity-name,.row-trailing>a')) return [];
      if (el.matches('.notification-link') && el.closest('.notification-card')!.getBoundingClientRect().height >= 44) return [];
      const label = el.closest('label');
      if (label && el.matches('input[type=checkbox],input[type=radio]') && label.getBoundingClientRect().height >= 44) return [];
      return [`${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`];
    }));
    expect(small, `small targets on ${path}`).toEqual([]);
  }
});
