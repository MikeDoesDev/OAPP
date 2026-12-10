import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {demoData, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T34: when a member has met every requirement for the semester, the scoreboard's requirement bars turn gold.
const progress = demoData('/api/me/progress', 'member') as {categories: Record<string, Record<string, unknown>>; gd: Record<string, unknown>};
const GOLD = 'rgb(242, 193, 78)';
const GREEN = 'rgb(143, 209, 158)';

const met = (n: number) => ({earned: n, required: n, remaining: 0, pace: {status: 'COMPLETE', expectedByToday: n, perWeekToCatchUp: 0, daysLeft: 4, dueOn: '2026-12-13'}});
const allMet = {
  ...progress,
  categories: {Service: met(6), Brotherhood: met(3), Leadership: met(4)},
  gd: {...progress.gd, calls: 5, blitz: true, activitiesDone: 3, complete: true},
};
const oneShort = {...allMet, categories: {...allMet.categories, Leadership: {...met(4), earned: 3, remaining: 1, pace: progress.categories.Leadership.pace}}};

async function openProgress(page: Page, body: unknown) {
  await mockApi(page, {role: 'member', overrides: {'/api/me/progress': body}});
  const loaded = page.waitForRequest((r) => new URL(r.url()).pathname === '/api/me/progress');
  await page.goto('/progress');
  await loaded;
  await page.locator('.progress-card').first().waitFor();
}

const fill = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);

test('a member who has met every requirement sees gold bars, and hears it', async ({page}) => {
  await openProgress(page, allMet);
  const board = page.locator('.scoreboard');
  await expect(board).toHaveClass(/all-complete/);
  await expect(board.getByText('All requirements met this semester.')).toHaveClass(/sr-only/);
  await expect.poll(() => fill(page, '.pace-bar .pip.filled')).toBe(GOLD);
  await expect.poll(() => fill(page, '.gd-dot.filled')).toBe(GOLD);
  // The attendance strip is about attendance, not requirements: it keeps the same colors as for anyone else.
  const strip = () => page.locator('.attendance-strip .seg').evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  const goldStrip = await strip();
  expect(goldStrip.length).toBeGreaterThan(0);
  await openProgress(page, oneShort);
  await expect(page.locator('.scoreboard')).not.toHaveClass(/all-complete/);
  expect(await strip()).toEqual(goldStrip);
});

test('large requirements drawn as a plain bar turn gold too', async ({page}) => {
  await openProgress(page, {...allMet, categories: {...allMet.categories, Service: met(20)}});
  await expect.poll(() => fill(page, '.pace-bar .bar>span')).toBe(GOLD);
});

test('a member one point short stays green', async ({page}) => {
  await openProgress(page, oneShort);
  await expect(page.locator('.scoreboard')).not.toHaveClass(/all-complete/);
  await expect(page.getByText('All requirements met this semester.')).toHaveCount(0);
  await expect.poll(() => fill(page, '.pace-bar.complete .pip.filled')).toBe(GREEN);
  await expect.poll(() => fill(page, '.gd-track.complete .gd-dot.filled')).toBe(GREEN);
});

test('a member whose Gladiator Dash is not complete stays green', async ({page}) => {
  await openProgress(page, {...allMet, gd: progress.gd});
  await expect(page.locator('.scoreboard')).not.toHaveClass(/all-complete/);
  await expect.poll(() => fill(page, '.pace-bar.complete .pip.filled')).toBe(GREEN);
});

test('the gold fits 320 px, keeps 3:1 on the board and passes an accessibility scan in light and dark', async ({page}) => {
  await page.setViewportSize({width: 320, height: 720});
  for (const theme of ['light', 'dark']) {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    await openProgress(page, allMet);
    await expect.poll(() => fill(page, '.pace-bar .pip.filled')).toBe(GOLD);
    await expectNoSidewaysScroll(page);
    // Against both ends of the board's gradient, in this theme.
    const ratios = await page.locator('.scoreboard').evaluate((board) => {
      const probe = document.createElement('span');
      board.appendChild(probe);
      const rgb = (value: string) => {
        probe.style.color = value;
        return getComputedStyle(probe).color.match(/\d+/g)!.slice(0, 3).map(Number);
      };
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const gold = lum(rgb('var(--gold)'));
      const out = ['var(--board)', 'var(--board-2)'].map((bg) => { const l = lum(rgb(bg)); return (gold + 0.05) / (l + 0.05); });
      probe.remove();
      return out;
    });
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(3);
    const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
});
