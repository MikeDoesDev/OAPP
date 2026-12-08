import {expect, type Page} from '@playwright/test';

/**
 * Fails when anything is wider than the screen, and names the elements that stick out so the cause is obvious.
 * The page root clips sideways overflow as a safety net (styles.css); this turns the net off while it measures, so a
 * new overflow still fails here instead of hiding behind it.
 */
export async function expectNoSidewaysScroll(page: Page, where = '') {
  const offenders = await page.evaluate(() => {
    const net = document.createElement('style');
    net.textContent = '#root{overflow-x:visible!important}';
    document.head.append(net);
    try {
      const root = document.documentElement;
      const width = root.clientWidth;
      if (root.scrollWidth <= width) return [];
      const sticksOut = (el: Element) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && (box.right > width + 1 || box.left < -1);
      };
      const name = (el: Element) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)}`;
      // The outermost element that sticks out of a parent that fits is where the overflow starts.
      const causes = Array.from(document.querySelectorAll('body *'))
        .filter((el) => sticksOut(el) && el.parentElement && !sticksOut(el.parentElement))
        .slice(0, 8)
        .map((el) => `${name(el)} in ${name(el.parentElement!)}: right=${Math.round(el.getBoundingClientRect().right)} (page ${width})`);
      return causes.length ? causes : [`the page is ${root.scrollWidth - width} px wider than the screen`];
    } finally {
      net.remove();
    }
  });
  expect(offenders, `elements wider than the screen${where}`).toEqual([]);
}
