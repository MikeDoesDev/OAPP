import {test, expect, type Locator, type Page} from '@playwright/test';
import {mockApi} from './support/demo';

// T24: the one shared sheet. On a phone it has a drag handle and swipes down to close; everywhere the phone's Back
// closes it before leaving the screen, and focus goes back to the button that opened it.

async function openSheet(page: Page) {
  await mockApi(page, {role: 'member'});
  await page.goto('/events');
  await page.locator('.tabbar:visible, nav[aria-label="Main navigation"]:visible').getByRole('link', {name: /progress/i}).click();
  await expect(page).toHaveURL(/\/progress$/);
  const opener = page.getByRole('button', {name: /^Gladiator Dash: /});
  await opener.click();
  const sheet = page.getByRole('dialog', {name: 'Gladiator Dash'});
  await expect(sheet).toBeVisible();
  await settled(sheet);
  return {sheet, opener};
}

const settled = (sheet: Locator) => sheet.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));

/** A one-finger drag from `y` down by `distance` px (negative: up) taking `ms`, sent as real touch events with their timing. */
async function swipeDown(page: Page, x: number, y: number, distance: number, ms: number) {
  const cdp = await page.context().newCDPSession(page);
  const steps = 8;
  const start = Date.now() / 1000;
  const at = (i: number) => ({timestamp: start + (ms / 1000) * (i / steps)});
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}], ...at(0)});
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x, y: y + (distance * i) / steps}], ...at(i)});
  }
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: [], ...at(steps)});
}

test.describe('on a phone', () => {
  test.skip(({isMobile}) => !isMobile, 'bottom sheets and touch are phone-only');

  test('a quick flick down closes the sheet, and focus returns to its button', async ({page}) => {
    const {sheet, opener} = await openSheet(page);
    await expect(sheet.locator('.sheet-handle')).toBeVisible();
    const box = (await sheet.boundingBox())!;
    await swipeDown(page, box.x + box.width / 2, box.y + 10, 120, 80);
    await expect(sheet).toHaveCount(0);
    await expect(opener).toBeFocused();
    // Its history entry went with it: Back leaves Progress.
    await page.goBack();
    await expect(page).toHaveURL(/\/events/);
  });

  test('a short, slow drag springs back and the sheet stays open', async ({page}) => {
    const {sheet} = await openSheet(page);
    const box = (await sheet.boundingBox())!;
    await swipeDown(page, box.x + box.width / 2, box.y + 10, 60, 800);
    await expect(sheet).toBeVisible();
    await expect.poll(() => sheet.evaluate((element) => getComputedStyle(element).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  });

  test('a slow drag past a third of the sheet closes it too', async ({page}) => {
    const {sheet} = await openSheet(page);
    const box = (await sheet.boundingBox())!;
    await swipeDown(page, box.x + box.width / 2, box.y + 10, box.height * 0.45, 1200);
    await expect(sheet).toHaveCount(0);
  });

  test('dragging up scrolls the form instead of moving the sheet', async ({page}) => {
    const {sheet} = await openSheet(page);
    const box = (await sheet.boundingBox())!;
    await swipeDown(page, box.x + box.width / 2, box.y + box.height - 40, -150, 200);
    await expect(sheet).toBeVisible();
    expect(await sheet.evaluate((element) => element.style.transform)).toBe('');
  });

  test('with reduced motion the sheet appears and swipes away without sliding', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    const {sheet} = await openSheet(page);
    expect(await sheet.evaluate((element) => element.getAnimations().length)).toBe(0);
    const box = (await sheet.boundingBox())!;
    await swipeDown(page, box.x + box.width / 2, box.y + 10, 120, 80);
    await expect(sheet).toHaveCount(0);
  });
});

test("the phone's Back closes the sheet first, then leaves the screen", async ({page}) => {
  const {sheet, opener} = await openSheet(page);
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/progress$/);
  await expect(opener).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/events/);
});

test('closing a sheet in the app takes its Back step with it', async ({page}) => {
  const {sheet} = await openSheet(page);
  await sheet.getByRole('button', {name: 'Close'}).click();
  await expect(sheet).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/events/);
});

test('with a form open over a sheet, each Back closes the top one', async ({page}) => {
  const {sheet} = await openSheet(page);
  await sheet.getByRole('button', {name: 'Log a call'}).click();
  const form = page.getByRole('dialog', {name: 'Log a call'});
  await expect(form).toBeVisible();
  await page.goBack();
  await expect(form).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/progress$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/events/);
});

test('a form closed in the app, then Back, closes the sheet under it', async ({page}) => {
  const {sheet} = await openSheet(page);
  await sheet.getByRole('button', {name: 'Log a call'}).click();
  const form = page.getByRole('dialog', {name: 'Log a call'});
  await form.getByRole('button', {name: 'Close'}).click();
  await expect(form).toHaveCount(0);
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/progress$/);
});

test('a link inside a sheet opens its screen, and Back returns to the screen under the sheet', async ({page}) => {
  await mockApi(page, {role: 'officer'});
  await page.goto('/group/portal');
  await page.locator('.group-roster-open').first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/members\//);
  await expect(sheet).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/group\/portal$/);
});
