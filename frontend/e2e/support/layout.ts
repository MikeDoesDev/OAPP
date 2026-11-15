import {expect, type Page} from '@playwright/test';

/** Fails when the page scrolls sideways, and names the elements that stick out so the cause is obvious. */
export async function expectNoSidewaysScroll(page: Page) {
  const offenders = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= window.innerWidth) return [];
    return Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .filter((el) => el.getBoundingClientRect().right > width + 1)
      .slice(0, 8)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(el.getBoundingClientRect().right)} (page ${width})`);
  });
  expect(offenders, 'elements wider than the screen').toEqual([]);
}
