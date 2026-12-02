import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** Phase 1 (docs/superpowers/specs/2026-12-02-progress-events-gd-design.md): one Progress page, new navigation. */
test('Progress shows the attendance strip, the Requirements card and My record', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const strip = page.getByRole('group', {name: 'Attendance this semester'});
  await expect(strip).toContainText('4 in a row');
  await expect(strip).toContainText('86% of events this semester');
  await expect(strip).toContainText('High attendance');
  await expect(strip.getByRole('img')).toHaveAttribute('aria-label', /waiting for an officer, excused, missed/);
  await expect(page.getByRole('region', {name: 'Requirements'}).getByRole('link').first()).toBeVisible();
  await expect(page.getByRole('region', {name: 'Requirements'}).locator('summary')).toHaveCount(0);
  await expect(page.getByRole('region', {name: 'My record'})).toContainText('Missing points?');
});

test('the old My attendance address lands on My record', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/attendance');
  await expect(page).toHaveURL(/\/progress#my-record$/);
  await expect(page.getByRole('region', {name: 'My record'})).toBeInViewport();
});

test('Events no longer carries the attendance card or a My attendance button', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/events');
  await expect(page.getByRole('heading', {name: 'Events', level: 1})).toBeVisible();
  await expect(page.getByRole('link', {name: 'My attendance'})).toHaveCount(0);
  await expect(page.getByRole('group', {name: 'Attendance this semester'})).toHaveCount(0);
});

test('phones get Progress, Events, Group, People and More; officers find the portal in More', async ({page}) => {
  test.skip(test.info().project.name !== 'mobile', 'phone tab bar');
  await mockApi(page, {role: 'officer'});
  await page.goto('/progress');
  await expect(page.locator('.tabbar .tab-label')).toHaveText(['Progress', 'Events', 'Group', 'People', /^More/]);
  await page.locator('.tabbar').getByRole('link', {name: /^More/}).click();
  await page.getByRole('link', {name: /Officer Portal/}).click();
  await expect(page.getByRole('heading', {name: 'Officer Portal', level: 1})).toBeVisible();
  await expect(page.locator('.tabbar').getByRole('link', {name: /^More/})).toHaveAttribute('aria-current', 'page');
});

test('your photo opens Me, and the logo opens notifications', async ({page}) => {
  test.skip(test.info().project.name !== 'mobile', 'phone top bar');
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await page.getByRole('button', {name: /^Notifications/}).click();
  await expect(page.getByRole('dialog', {name: 'Notifications'})).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('link', {name: /^Me:/}).click();
  await expect(page.getByRole('heading', {name: 'Me', level: 1})).toBeVisible();
});

test('the phone top bar fades on scroll down and returns on scroll up', async ({page}) => {
  test.skip(test.info().project.name !== 'mobile', 'phone top bar');
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  await expect(page.getByRole('group', {name: 'Attendance this semester'})).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 700));
  await expect(page.locator('html')).toHaveAttribute('data-topbar', 'faded');
  await expect(page.getByRole('link', {name: /^Me:/})).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(page.locator('html')).not.toHaveAttribute('data-topbar', 'faded');
});
