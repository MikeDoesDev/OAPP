import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const ADDRESS = 'https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/private-0123456789abcdef0123456789abcdef/basic.ics';

test('the Admin connects the Google Calendar once', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {'/api/officer/calendar-sync': {configured: false}},
    onWrite: (path, body) => {
      writes.push({path, body});
      return {configured: true};
    },
  });
  await page.goto('/officer/settings');
  const section = page.getByRole('region', {name: 'Google Calendar sync'});
  await expect(section).toContainText('Secret address in iCal format');
  await section.getByLabel('Calendar iCal address').fill(ADDRESS);
  await section.getByRole('button', {name: 'Connect and sync'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/calendar-sync')?.body).toEqual({address: ADDRESS});
  await expectNoSidewaysScroll(page);
});

test('a connected calendar shows when it last synced and what changed', async ({page}) => {
  const writes: string[] = [];
  await mockApi(page, {
    overrides: {
      '/api/officer/calendar-sync': {configured: true, address: '…/ical/ba698caf…@group.calendar.google.com/private-••••/basic.ics', public: false,
        configuredBy: 'Alex Member', lastRunAt: new Date(Date.now() - 3600_000).toISOString(), lastOkAt: new Date(Date.now() - 3600_000).toISOString(),
        lastResult: '{added=2, updated=1, unchanged=190, keptByOfficers=4, skippedClosedSemester=0, semestersCreated=[]}, cancelled=1, restored=0', lastError: null},
    },
    onWrite: (path) => {
      writes.push(path);
      return {configured: true};
    },
  });
  await page.goto('/officer/settings');
  const section = page.getByRole('region', {name: 'Google Calendar sync'});
  await expect(section).toContainText('Connected');
  await expect(section).toContainText('private-••••');
  await expect(section).toContainText('Last sync: 2 added, 1 updated, 1 removed at Google (marked cancelled), 4 left alone because officers changed them.');
  await expect(section).toContainText('last synced 1 hour ago');
  await section.getByRole('button', {name: 'Sync now'}).click();
  await expect.poll(() => writes).toContain('/api/officer/calendar-sync/run');
});

test('a failed sync and a public address are called out', async ({page}) => {
  await mockApi(page, {
    overrides: {
      '/api/officer/calendar-sync': {configured: true, address: '…/ical/ba698caf…@group.calendar.google.com/public/basic.ics', public: true,
        configuredBy: 'Alex Member', lastRunAt: new Date().toISOString(), lastOkAt: null, lastResult: null,
        lastError: "Couldn't reach Google Calendar. The app will try again at the next sync."},
    },
  });
  await page.goto('/officer/settings');
  const section = page.getByRole('region', {name: 'Google Calendar sync'});
  await expect(section.getByText('Public address', {exact: true})).toBeVisible();
  await expect(section).toContainText('leaves out events marked private');
  await expect(section.getByRole('alert')).toContainText("Couldn't reach Google Calendar.");
});
