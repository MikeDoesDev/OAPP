import {expect, test} from '@playwright/test';
import {expectCardShown, fall, mockRecap, nextSpring, spring} from './support/recap';

test('My progress offers the recap in the last two weeks, and it opens as a sequence of cards', async ({page}) => {
  await mockRecap(page);
  await page.goto('/progress');
  await page.getByRole('link', {name: /Your Fall 2026 recap is ready/}).click();
  await expect(page).toHaveURL(/\/recap$/);
  await expect(page.getByRole('heading', {level: 1, name: 'Your semester'})).toBeVisible();

  const carousel = page.getByRole('region', {name: 'Fall 2026 recap'});
  const card = (n: number) => carousel.locator('[aria-roledescription="slide"]').nth(n);
  await expect(card(0)).toContainText('Jordan, you showed up.');
  await expect(card(0)).toContainText('14events attended');
  await expect(page.getByRole('button', {name: 'Previous card'})).toBeDisabled();

  await page.getByRole('button', {name: 'Next card'}).click();
  await expect(page.getByRole('button', {name: 'Card 2: Points'})).toHaveAttribute('aria-current', 'step');
  await expectCardShown(page, 1);
  await expect(card(1)).toContainText('2 of 3categories complete');
  await expect(card(1)).toContainText('Service7 of 6 · complete');
  await expect(card(1)).toContainText('Leadership3 of 4');

  await page.getByRole('button', {name: 'Card 3: Showing up'}).click();
  await expectCardShown(page, 2);
  await expect(card(2)).toContainText('88%attended: 7 of 9 held');
  await expect(card(2)).toContainText('5 meetings in a row');

  await page.locator('.recap-track').focus();
  await page.keyboard.press('ArrowRight');
  await expectCardShown(page, 3);
  await expect(card(3)).toContainText('Welcome back meeting');
  await expect(card(3)).toContainText('September 3');
  await expect(card(3)).toContainText('October6 events attended');

  await page.keyboard.press('ArrowRight');
  await expect(card(4)).toContainText('Gladiator DashComplete');
  await expect(card(4)).toContainText('Goals completed3');
  await expect(card(4)).toContainText('Challenge entries logged12');
  await page.keyboard.press('ArrowLeft');
  await expectCardShown(page, 3);

  // Every card is text, so screen readers get the whole recap; no comparisons with anyone else.
  await expect(carousel).not.toContainText(/rank|top \d|percentile/i);
});

test('without the share sheet, the card downloads as a 1080×1350 PNG', async ({page}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', {value: undefined}));
  await mockRecap(page);
  await page.goto('/recap');
  await page.getByRole('button', {name: 'Card 6: Share your card'}).click();
  const preview = page.getByRole('img', {name: /^Jordan's Fall 2026 with One Army: 14 events attended, 2 of 3 point categories complete, 88% of mandatory meetings, a longest streak of 5 in a row\.$/});
  await expect(preview).toBeVisible();
  expect(await preview.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1080, 1350]);
  await expect(page.getByRole('button', {name: 'Share', exact: true})).toHaveCount(0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Download'}).click();
  expect((await download).suggestedFilename()).toBe('one-army-fall-2026-recap.png');
});

test('where the phone can share files, Share sends the PNG to the share sheet', async ({page}) => {
  await page.addInitScript(() => {
    const shared: Array<{name: string; type: string; size: number; title?: string}> = [];
    Object.assign(window, {shared});
    Object.defineProperty(navigator, 'canShare', {value: (data: {files?: File[]}) => !!data.files?.length});
    Object.defineProperty(navigator, 'share', {value: async (data: {files: File[]; title?: string}) => {
      shared.push(...data.files.map((f) => ({name: f.name, type: f.type, size: f.size, title: data.title})));
    }});
  });
  await mockRecap(page);
  await page.goto('/recap');
  await page.getByRole('button', {name: 'Card 6: Share your card'}).click();
  await page.getByRole('button', {name: 'Share', exact: true}).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as {shared: unknown[]}).shared)).toEqual([
    expect.objectContaining({name: 'one-army-fall-2026-recap.png', type: 'image/png', title: 'My Fall 2026 with One Army'}),
  ]);
  await expect(page.getByRole('button', {name: 'Download'})).toBeVisible();
});

test('before it opens the recap says when, and past recaps are one tap away', async ({page}) => {
  await mockRecap(page, {semesters: [nextSpring, fall, spring]});
  await page.goto('/progress');
  await page.locator('.semester-label select').selectOption('n');
  await expect(page.getByRole('heading', {name: /Keep showing up/})).toBeVisible();
  await expect(page.getByRole('link', {name: /recap is ready/})).toHaveCount(0);

  await page.goto('/recap');
  await page.locator('.semester-label select').selectOption('n');
  await expect(page.getByRole('heading', {name: "Spring 2027's recap isn't ready yet"})).toBeVisible();
  await expect(page.getByText('It opens on April 23, two weeks before the semester ends.')).toBeVisible();
  await page.getByRole('navigation', {name: 'Other semesters'}).getByRole('button', {name: 'Spring 2026'}).click();
  await expect(page.getByRole('region', {name: 'Spring 2026 recap'})).toContainText('9events attended');
});

test('the recap item in Your updates opens the recap', async ({page}) => {
  await mockRecap(page);
  await page.goto('/notifications');
  await page.getByRole('link', {name: /Your Fall 2026 recap is ready/}).click();
  await expect(page.getByRole('heading', {level: 1, name: 'Your semester'})).toBeVisible();
});
