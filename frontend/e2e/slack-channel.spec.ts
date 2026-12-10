import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

// T39: the Slack channel settings have their own "Slack channel posts" section in Officer Portal → Settings. The list comes from the server.
const base = {group: 'Slack channel posts', options: [], min: 0, max: 0, updatedAt: null, updatedByName: null, status: null};
const settings = (channel: string, status: {message: string; at: string} | null = null) => [
  {...base, key: 'slack.channel_enabled', label: 'Post announcements in a Slack channel', help: 'New bulletin posts, new polls, a weekly events digest.', kind: 'TOGGLE', value: 'true', defaultValue: 'false'},
  {...base, key: 'slack.channel_id', label: 'Slack channel ID', help: 'Copy the Channel ID at the bottom of About. Then type /invite @One Army Points in the channel.',
    kind: 'TEXT', value: channel, defaultValue: '', status},
  {...base, key: 'slack.channel_reminders', label: 'Event reminders in the channel', help: 'One reminder per event.', kind: 'CHOICE', value: 'MANDATORY', defaultValue: 'MANDATORY',
    options: [{value: 'OFF', label: 'None'}, {value: 'MANDATORY', label: 'Mandatory events'}, {value: 'ALL', label: 'Every event'}]},
];

test('an Admin sets the channel ID and the reminders', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    overrides: {'/api/officer/settings': settings('')},
    onWrite: (path, body) => {
      writes.push({path, body});
      return {status: 'SAVED'};
    },
  });
  await page.goto('/officer/settings');
  const section = page.getByRole('region', {name: 'Slack channel posts'});
  const channel = section.getByLabel('Slack channel ID');
  await expect(channel).toHaveValue('');
  await expect(section.getByRole('button', {name: 'Save'})).toBeDisabled();
  await channel.fill(' C0123ABCD ');
  await section.getByRole('button', {name: 'Save'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/settings/slack.channel_id')?.body).toEqual({value: 'C0123ABCD'});
  await section.getByLabel('Event reminders in the channel').selectOption('ALL');
  await expect.poll(() => writes.find((w) => w.path === '/api/officer/settings/slack.channel_reminders')?.body).toEqual({value: 'ALL'});
  await expectNoSidewaysScroll(page);
});

test('an app that is not in the channel is shown next to the setting', async ({page}) => {
  const at = new Date(Date.now() - 10 * 60_000).toISOString();
  await mockApi(page, {overrides: {'/api/officer/settings': settings('C0123ABCD', {message: "The app isn't in that channel: invite it with /invite @One Army Points", at})}});
  await page.goto('/officer/settings');
  const row = page.getByRole('region', {name: 'Slack channel posts'}).locator('li').filter({hasText: 'Slack channel ID'});
  await expect(row).toContainText("Last try 10 minutes ago failed: The app isn't in that channel: invite it with /invite @One Army Points");
  await expect(row.getByLabel('Slack channel ID')).toHaveValue('C0123ABCD');
});
