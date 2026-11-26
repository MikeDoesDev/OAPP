import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** D2: an event's own time can differ from its check-in window. */
const event = {
  id: 'ft', title: 'Firesides', category: 'Brotherhood', points: 1, mandatory: false, kind: 'POINTS', status: 'UPCOMING',
  // Check-in 6:15–8:30 PM Central on Dec 3; the event itself runs 6:30–8:00 PM.
  opens_at: '2026-12-04T00:15:00Z', closes_at: '2026-12-04T02:30:00Z',
  starts_at: '2026-12-04T00:30:00Z', ends_at: '2026-12-04T02:00:00Z',
  location: 'Rudder 301', can_request_absence: false,
};

test('members see when the event happens and, separately, when check-in is open', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [event], summary: {}}}});
  await page.goto('/events/ft');
  const details = page.getByRole('region', {name: 'Event details'});
  await expect(details.getByText('6:30 PM – 8:00 PM Central')).toBeVisible();
  await expect(details.getByText('Check-in 6:15 PM – 8:30 PM')).toBeVisible();
});

test('an event whose time matches check-in shows one line, as before', async ({page}) => {
  const same = {...event, starts_at: event.opens_at, ends_at: event.closes_at};
  await mockApi(page, {role: 'member', overrides: {'/api/me/events': {events: [same], summary: {}}}});
  await page.goto('/events/ft');
  const details = page.getByRole('region', {name: 'Event details'});
  await expect(details.getByText('Check-in 6:15 PM – 8:30 PM Central')).toBeVisible();
  await expect(details.getByText(/^Check-in 6:15 PM – 8:30 PM$/)).toHaveCount(0);
});

test('an officer gives a new event its own time', async ({page}) => {
  let body: Record<string, unknown> | null = null;
  await mockApi(page, {
    role: 'officer',
    onWrite: (path, b) => {
      if (path === '/api/officer/events') {
        body = b as Record<string, unknown>;
        return {id: 'new', token: 'tok'};
      }
      if (path.endsWith('/share')) return {token: 'tok'};
      return undefined;
    },
  });
  await page.goto('/officer/events');
  await page.getByRole('button', {name: 'Create event', exact: true}).click();
  await page.getByLabel('Event name').fill('Firesides');
  await page.getByLabel('Check-in opens').fill('2026-12-03T18:15');
  await page.getByLabel('Check-in closes').fill('2026-12-03T20:30');
  await expect(page.getByLabel('Event starts')).toHaveCount(0);
  await page.getByLabel('The event itself runs at a different time than check-in').check();
  await page.getByLabel('Event starts').fill('2026-12-03T18:30');
  await page.getByLabel('Event ends').fill('2026-12-03T20:00');
  await page.getByRole('button', {name: 'Create event and QR'}).click();
  await expect.poll(() => body).not.toBeNull();
  const sent = body as unknown as Record<string, string>;
  expect(new Date(sent.startsAt) < new Date(sent.endsAt)).toBe(true);
  expect(new Date(sent.opensAt) < new Date(sent.startsAt)).toBe(true);
  expect(new Date(sent.closesAt) > new Date(sent.endsAt)).toBe(true);
});
