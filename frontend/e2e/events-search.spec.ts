import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** docs/mobile-ux-plan.md item 13: find an event by typing part of its name, category or place. */
test('events can be searched as you type in the list', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/events');
  const search = page.getByRole('searchbox', {name: 'Search events'});
  await search.fill('chapter');
  await expect(page.getByRole('status').filter({hasText: /match/})).toContainText('1 event matches');
  await expect(page.getByRole('region', {name: 'Past events'}).getByRole('link', {name: /Chapter Meeting/})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Upcoming'})).toHaveCount(0);

  await search.fill('service'); // category matches too
  await expect(page.getByRole('status').filter({hasText: /match/})).not.toContainText('No events');

  await search.fill('zzz nothing');
  await expect(page.getByRole('status').filter({hasText: /match/})).toHaveText('No events match.');
  await search.fill('');
  await expect(page.getByRole('region', {name: 'Upcoming'})).toBeVisible();
});
