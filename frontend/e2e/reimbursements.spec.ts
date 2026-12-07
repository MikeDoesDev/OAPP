import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

test('a member sends a reimbursement with their saved Venmo', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {role: 'member', onWrite: (path, body) => { writes.push({path, body}); return {id: 'new'}; }});
  await page.goto('/more');
  await page.getByRole('link', {name: /Reimbursements/}).click();
  await expect(page).toHaveURL(/\/more\/reimbursements$/);
  await page.getByRole('button', {name: 'Request a reimbursement'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request a reimbursement'});
  await sheet.getByLabel('What was it for?').fill('Cups for the car wash');
  await sheet.getByLabel('Total').fill('$12.40');
  await expect(sheet.getByLabel('Venmo username')).toHaveValue('alex-member'); // saved (F3)
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect(sheet).toHaveCount(0);
  expect(writes[0]).toEqual({path: '/api/me/reimbursements', body: expect.objectContaining({
    purpose: 'Cups for the car wash', amountCents: 1240, payoutMethod: 'VENMO', payoutHandle: 'alex-member', savePayout: true})});
  await expectNoSidewaysScroll(page);
});

test('Zelle takes a phone number, and a bad amount is caught before sending', async ({page}) => {
  const bodies: unknown[] = [];
  await mockApi(page, {role: 'member', onWrite: (_p, body) => { bodies.push(body); return {id: 'new'}; }});
  await page.goto('/more/reimbursements');
  await page.getByRole('button', {name: 'Request a reimbursement'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request a reimbursement'});
  await sheet.getByLabel('What was it for?').fill('Stamps');
  await sheet.getByLabel('Total').fill('12.345');
  await sheet.getByRole('radio', {name: 'Zelle'}).check();
  await sheet.getByLabel('Zelle phone or email').fill('979 555 0100');
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect(sheet.getByText('Enter an amount like 12.50.')).toBeVisible();
  expect(bodies).toHaveLength(0);
});

test('each request is its own card with a status tag', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/more/reimbursements');
  const waiting = page.getByRole('article', {name: /Snacks for MSC tabling/});
  await expect(waiting.getByText('Waiting', {exact: true})).toBeVisible();
  await expect(waiting.getByText('$23.50')).toBeVisible();
  const paid = page.getByRole('article', {name: /Gas for Blitz run/});
  await expect(paid.getByText('Paid', {exact: true})).toBeVisible();
  await expect(paid.getByText(/Venmo sent/)).toBeVisible();
  expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
});

test('the home page shows open reimbursements', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/progress');
  const card = page.getByRole('region', {name: 'Reimbursements'});
  await expect(card.getByText('Snacks for MSC tabling')).toBeVisible();
  await expect(card.getByText('Waiting', {exact: true})).toBeVisible();
  await card.getByRole('link', {name: /See all/}).click();
  await expect(page).toHaveURL(/\/more\/reimbursements$/);
});

test('no open requests: no home card', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me/reimbursements': []}});
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: 'Keep showing up, Alex.'})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Reimbursements'})).toHaveCount(0);
});
