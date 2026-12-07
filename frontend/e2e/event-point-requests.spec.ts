import {test, expect} from '@playwright/test';
import {daysAgo, demoData, ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const base = demoData('/api/me/events', 'member') as {summary: unknown};
const events = [
  ev('k1', 'Fall Kickoff', daysAgo(40), 'NOT_ATTENDED', {points: 2}), // too long ago to ask
  ev('g1', 'Kyle Field cleanup', daysAgo(3), 'NOT_ATTENDED', {category: 'Gladiator Dash', points: 0}), // asked on the GD card
  ev('b1', 'Brotherhood Night', daysAgo(6), 'NOT_ATTENDED', {category: 'Brotherhood', points: 3}),
  ev('m1', 'Chapter Meeting', daysAgo(2), 'MISSED', {category: 'Leadership', points: 1, mandatory: true, can_request_absence: true}),
];
const pendingFor = (eventId: string) => ({id: 'q9', kind: 'EVENT', event_id: eventId, event_title: 'x', event_opens_at: daysAgo(2), category: 'Leadership', points: 1,
  activity_date: null, description: 'x', status: 'PENDING', submitted_at: daysAgo(1), decision_note: null, approved_points: null, witness_name: null,
  decided_by_name: null, has_photo: false});

async function setup(page: import('@playwright/test').Page, requests: unknown[] = []) {
  const posts: Array<{path: string; body: unknown}> = [];
  await page.addInitScript(() => localStorage.setItem('events-view', 'list'));
  await mockApi(page, {
    role: 'member',
    overrides: {'/api/me/events': {summary: base.summary, events}, '/api/me/point-requests': requests},
    onWrite: (path, body) => {
      posts.push({path, body});
      return {id: 'new'};
    },
  });
  return posts;
}

test('a past event card opens a request for that event, without leaving Events', async ({page}) => {
  const posts = await setup(page);
  await page.goto('/events');
  const past = page.getByRole('region', {name: 'Past events'});
  const card = past.getByRole('listitem').filter({hasText: 'Brotherhood Night'});
  // Only events from the last 14 days that earn points offer it.
  await expect(past.getByRole('button', {name: /request points/})).toHaveCount(2);
  await expect(past.getByRole('listitem').filter({hasText: 'Fall Kickoff'}).getByRole('button')).toHaveCount(0);
  await expect(past.getByRole('listitem').filter({hasText: 'Kyle Field cleanup'}).getByRole('button')).toHaveCount(0);

  await card.getByRole('button', {name: 'I was there: request points for Brotherhood Night'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request points for this event'});
  await expect(sheet).toContainText('Brotherhood Night');
  await expect(sheet.getByLabel('Which event did you attend?')).toHaveCount(0);
  await sheet.getByLabel('What did you do?').fill('Phone died at the door');
  await sheet.getByRole('button', {name: 'Send for review'}).click();
  await expect.poll(() => posts.find((p) => p.path === '/api/me/point-requests')?.body)
    .toEqual({semesterId: 's', kind: 'EVENT', eventId: 'b1', description: 'Phone died at the door', witnessId: null});
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/events$/);
  await expectNoSidewaysScroll(page);
});

test('the event page asks for points in place, and says when a request is waiting', async ({page}) => {
  const posts = await setup(page);
  await page.goto('/events/m1');
  await page.getByRole('button', {name: 'Were you there? Request points'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request points for this event'});
  await expect(sheet).toContainText('Chapter Meeting');
  await sheet.getByLabel('What did you do?').fill('Scanner was down');
  await sheet.getByRole('button', {name: 'Send for review'}).click();
  await expect.poll(() => posts.find((p) => p.path === '/api/me/point-requests')?.body).toMatchObject({kind: 'EVENT', eventId: 'm1'});
  await expect(page).toHaveURL(/\/events\/m1$/);
});

test('an event with a request waiting shows it instead of the button', async ({page}) => {
  await setup(page, [pendingFor('m1')]);
  await page.goto('/events/m1');
  await expect(page.getByText('Your point request for this event is waiting for an officer.')).toBeVisible();
  await expect(page.getByRole('button', {name: 'Were you there? Request points'})).toHaveCount(0);
  await page.goto('/events');
  const card = page.getByRole('region', {name: 'Past events'}).getByRole('listitem').filter({hasText: 'Chapter Meeting'});
  await expect(card).toContainText('Points requested');
  await expect(card.getByRole('button', {name: /request points/})).toHaveCount(0);
  await expect(card.getByRole('button', {name: 'Request excused absence'})).toBeVisible();
});
