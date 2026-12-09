import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {daysAgo, demoData, ev, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';
import {openGdSheet} from './support/nav';

// Phase 3 (spec decisions 8–12): the GD sheet has three rows, each with its own request and the member's requests.
// Members open it from the Gladiator Dash row on the scoreboard (T23).
const base = demoData('/api/me/events', 'member') as {events: unknown[]};
const overrides = {'/api/me/events': {...base, events: [...base.events,
  ev('gd1', 'Tabling at the MSC', daysAgo(5), 'ATTENDED', {category: 'Gladiator Dash', points: 0}),
  ev('gd2', 'Kyle Field cleanup', daysAgo(3), 'NOT_ATTENDED', {category: 'Gladiator Dash', points: 0}),
  ev('bz1', 'Downtown Blitz run', daysAgo(4), 'NOT_ATTENDED', {category: 'Sponsorship Blitz', points: 0})]}};

test('a member logs a call and sees their requests in the sheet', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role: 'member', overrides, onWrite: (path, body) => { writes.push({path, body}); return {id: 'new'}; }});
  await page.goto('/progress');
  const card = await openGdSheet(page);
  const calls = card.locator('li.gd-row').filter({hasText: 'Calls'});
  await expect(calls).toContainText('3 of 5');
  await expect(card.getByText('Waiting')).toBeVisible();
  await expect(card.getByText('Please add who you spoke to.')).toBeVisible();

  await card.getByRole('button', {name: 'Log a call'}).click();
  const sheet = page.getByRole('dialog', {name: 'Log a call'});
  await sheet.getByLabel('Who did you call?').fill('Pat Lee');
  await sheet.getByLabel('Company').fill('Lee Hardware');
  await sheet.getByLabel('When').fill('2026-11-06');
  await sheet.getByLabel('How did it go?').fill('Good call, they want to sponsor a table.');
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect(sheet).toHaveCount(0);
  expect(writes[0]).toEqual({path: '/api/me/gd-requests', body: expect.objectContaining({kind: 'CALL', contactName: 'Pat Lee', company: 'Lee Hardware', happenedOn: '2026-11-06'})});
  await expectNoSidewaysScroll(page);
});

test('Blitz notes show a counter and need 150 characters', async ({page}) => {
  await mockApi(page, {role: 'member', overrides, onWrite: () => ({id: 'new'})});
  await page.goto('/progress');
  await (await openGdSheet(page)).getByRole('button', {name: 'Request Sponsorship Blitz credit'}).click();
  const sheet = page.getByRole('dialog', {name: 'Sponsorship Blitz'});
  await sheet.getByLabel('Which run?').selectOption({label: 'Downtown Blitz run'});
  await sheet.getByLabel('Notes on the run').fill('Too short');
  await expect(sheet.getByText('9 / 2000 · at least 150')).toBeVisible();
  await expect(sheet.getByRole('button', {name: 'Send request'})).toBeDisabled();
  await sheet.getByLabel('Notes on the run').fill('x'.repeat(150));
  await expect(sheet.getByRole('button', {name: 'Send request'})).toBeEnabled();
});

test('an activity request offers Gladiator Dash events or one not on the calendar', async ({page}) => {
  const bodies: unknown[] = [];
  await mockApi(page, {role: 'member', overrides, onWrite: (_path, body) => { bodies.push(body); return {id: 'new'}; }});
  await page.goto('/progress');
  await (await openGdSheet(page)).getByRole('button', {name: 'Request a qualifying activity'}).click();
  const sheet = page.getByRole('dialog', {name: 'Qualifying activity'});
  const which = sheet.getByLabel('Which event?');
  await expect(which.getByRole('option', {name: /Kyle Field cleanup/})).toHaveCount(1);
  await expect(which.getByRole('option', {name: /Tabling at the MSC/})).toHaveCount(0); // already checked in
  await which.selectOption({label: 'Not on the calendar'});
  await sheet.getByLabel('Event name').fill('Car wash at Kyle Field');
  await sheet.getByLabel('Date').fill('2026-11-06');
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect.poll(() => bodies[0]).toEqual(expect.objectContaining({kind: 'ACTIVITY', eventId: null, otherName: 'Car wash at Kyle Field', happenedOn: '2026-11-06'}));
});

test('a waiting request can be withdrawn', async ({page}) => {
  const paths: string[] = [];
  await mockApi(page, {role: 'member', overrides, onWrite: (path) => { paths.push(path); return {status: 'WITHDRAWN'}; }});
  await page.goto('/progress');
  await (await openGdSheet(page)).getByRole('button', {name: 'Withdraw Call with Jane Doe (Acme)'}).click();
  await expect.poll(() => paths).toContain('/api/me/gd-requests/g1/withdraw');
});

test('a GD lead approves and denies from their Workspace', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role: 'member', overrides: {
    '/api/me': {id: 'm', displayName: 'Gina Lead', role: 'member', responsibilities: ['gd_marketing']},
    '/api/me/workspace': {roles: [{role: 'gd_marketing', title: 'GD Marketing', ends_on: '2027-05-31', grants: ['Review Gladiator Dash requests']}],
      myMembers: [], gd: true},
  }, onWrite: (path, body) => { writes.push({path, body}); return {status: 'DENIED'}; }});
  await page.goto('/me/responsibilities');
  const queue = page.getByRole('region', {name: 'Gladiator Dash requests'});
  await expect(queue.getByText('Alex Member', {exact: true})).toBeVisible();
  await expect(queue.getByText('Sponsorship Blitz: Northgate shops', {exact: true})).toBeVisible();
  await queue.getByRole('button', {name: 'Deny Alex Member: Sponsorship Blitz: Northgate shops'}).click();
  await queue.getByLabel('Reason for the member').fill('Which shops?');
  await queue.getByRole('button', {name: 'Send denial'}).click();
  await expect.poll(() => writes[0]).toEqual({path: '/api/gd/requests/g3/decide', body: {approve: false, note: 'Which shops?'}});
  await expect(page.getByText('Qualifying activities list')).toHaveCount(0); // the old list editor is gone
  await expectNoSidewaysScroll(page);
});

test('the GD forms and the Requests tabs pass an accessibility scan', async ({page}) => {
  const scan = async () => {
    const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  };
  await mockApi(page, {role: 'member', overrides});
  await page.goto('/progress');
  const gd = await openGdSheet(page);
  await gd.getByRole('button', {name: 'Log a call'}).waitFor();
  await scan();
  const forms = {'Log a call': 'Log a call', 'Request Sponsorship Blitz credit': 'Sponsorship Blitz', 'Request a qualifying activity': 'Qualifying activity'};
  for (const [name, title] of Object.entries(forms)) {
    await gd.getByRole('button', {name}).click();
    const sheet = page.getByRole('dialog', {name: title});
    await sheet.getByRole('button', {name: 'Send request'}).waitFor();
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    await scan();
    await sheet.getByRole('button', {name: 'Cancel'}).click();
    await expect(sheet).toHaveCount(0);
  }
  await mockApi(page, {});
  await page.goto('/officer/requests/gd');
  await page.getByRole('region', {name: 'Gladiator Dash requests'}).waitFor();
  await scan();
});
