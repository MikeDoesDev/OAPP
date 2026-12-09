import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {demoData, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';
import {openGdSheet} from './support/nav';

// T23: Gladiator Dash is the scoreboard's fourth row. Tapping it opens the full checklist and the requests in a sheet.
const progress = demoData('/api/me/progress', 'member') as Record<string, unknown>;
const ROW = /^Gladiator Dash: /;

test('the row reads all three parts and draws a dot per required item', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const row = page.locator('.scoreboard .gd-score');
  await expect(row.getByRole('heading', {name: 'Gladiator Dash'})).toBeVisible();
  await expect(row.locator('.status')).toHaveText('In progress');
  await expect(row.getByRole('button', {name: ROW})).toHaveAccessibleName(
    'Gladiator Dash: calls 3 of 5, Sponsorship Blitz not done yet, activities 1 of 3. See details and request credit');
  await expect(row.locator('.gd-track').nth(0).locator('.gd-dot')).toHaveCount(5);
  await expect(row.locator('.gd-track').nth(0).locator('.gd-dot.filled')).toHaveCount(3);
  await expect(row.locator('.gd-track').nth(1).locator('.gd-dot')).toHaveCount(1);
  await expect(row.locator('.gd-track').nth(2).locator('.gd-dot')).toHaveCount(3);
  await expect(page.locator('.gd-card')).toHaveCount(0); // the separate card is gone
});

test('the dots follow the counts the server sends', async ({page}) => {
  const gd = {...(progress.gd as object), calls: 2, callsRequired: 8, blitz: true, activitiesDone: 4, activitiesRequired: 4, complete: false};
  await mockApi(page, {role: 'member', overrides: {'/api/me/progress': {...progress, gd}}});
  await page.goto('/progress');
  const tracks = page.locator('.gd-score .gd-track');
  await expect(tracks.nth(0).locator('.gd-dot')).toHaveCount(8);
  await expect(tracks.nth(1)).toHaveClass(/complete/);
  await expect(tracks.nth(2).locator('.gd-dot.filled')).toHaveCount(4);
  await expect(page.getByRole('button', {name: ROW})).toHaveAccessibleName(/calls 2 of 8, Sponsorship Blitz done, activities 4 of 4/);
});

test('members without Gladiator Dash data see no row', async ({page}) => {
  const {gd: _gd, ...withoutGd} = progress;
  await mockApi(page, {role: 'member', overrides: {'/api/me/progress': withoutGd}});
  await page.goto('/progress');
  await expect(page.locator('.progress-card').first()).toBeVisible();
  await expect(page.locator('.gd-score')).toHaveCount(0);
});

test('the sheet opens from the row and closes with its button, Escape or a tap outside', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const opener = page.getByRole('button', {name: ROW});

  let sheet = await openGdSheet(page);
  await expect(sheet.locator('li.gd-row')).toHaveCount(3);
  await sheet.getByRole('button', {name: 'Close'}).click();
  await expect(sheet).toHaveCount(0);
  await expect(opener).toBeFocused();

  sheet = await openGdSheet(page);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  sheet = await openGdSheet(page);
  await page.mouse.click(5, 5); // the dimmed page above the sheet
  await expect(sheet).toHaveCount(0);
});

test('a request sent from the sheet goes to the server, and the sheet stays open', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role: 'member', onWrite: (path, body) => { writes.push({path, body}); return {id: 'new'}; }});
  await page.goto('/progress');
  const sheet = await openGdSheet(page);
  await sheet.getByRole('button', {name: 'Log a call'}).click();
  const form = page.getByRole('dialog', {name: 'Log a call'});
  await form.getByLabel('Who did you call?').fill('Pat Lee');
  await form.getByLabel('Company').fill('Lee Hardware');
  await form.getByLabel('When').fill('2026-11-06');
  await form.getByLabel('How did it go?').fill('Good call, they want to sponsor a table.');
  await form.getByRole('button', {name: 'Send request'}).click();
  await expect(form).toHaveCount(0);
  await expect(sheet).toBeVisible();
  expect(writes[0]).toEqual({path: '/api/me/gd-requests', body: expect.objectContaining({kind: 'CALL', contactName: 'Pat Lee'})});
});

test('Escape in a request form closes only the form', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const sheet = await openGdSheet(page);
  await sheet.getByRole('button', {name: 'Log a call'}).click();
  const form = page.getByRole('dialog', {name: 'Log a call'});
  await form.getByLabel('Who did you call?').waitFor();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(sheet).toBeVisible();
});

test('the row fits a 320 px phone, and the row and sheet pass an accessibility scan in light and dark', async ({page}) => {
  const scan = async () => {
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  };
  await page.setViewportSize({width: 320, height: 720});
  for (const theme of ['light', 'dark']) {
    await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
    await mockApi(page, {role: 'member'});
    await page.goto('/progress');
    await page.locator('.gd-score').waitFor();
    await expectNoSidewaysScroll(page);
    await scan();
    const sheet = await openGdSheet(page);
    await sheet.getByRole('button', {name: 'Log a call'}).waitFor();
    await scan();
    await sheet.getByRole('button', {name: 'Close'}).click();
  }
});
