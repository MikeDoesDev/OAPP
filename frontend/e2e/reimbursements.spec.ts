import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {demoData, mockApi} from './support/demo';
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

test('the Treasurer approves, then marks paid', async ({page}) => {
  const writes: string[] = [];
  await mockApi(page, {role: 'officer', onWrite: (path) => { writes.push(path); return {}; }});
  await page.goto('/officer/requests/reimbursements');
  const waiting = page.getByRole('article', {name: /Water for Kyle Field cleanup/});
  await expect(waiting.getByText('Zelle (979) 555-0101')).toBeVisible();
  await waiting.getByRole('button', {name: /Approve/}).click();
  await expect.poll(() => writes).toContain('/api/finance/reimbursements/f3/decide');
  const approved = page.getByRole('article', {name: /Banner printing/});
  await approved.getByRole('button', {name: /Mark paid/}).click();
  await page.getByLabel('Note for the member').fill('Venmo sent');
  await page.getByRole('button', {name: 'Confirm paid'}).click();
  await expect.poll(() => writes).toContain('/api/finance/reimbursements/f4/paid');
});

test('denying needs a reason', async ({page}) => {
  await mockApi(page, {role: 'officer', onWrite: () => ({})});
  await page.goto('/officer/requests/reimbursements');
  const waiting = page.getByRole('article', {name: /Water for Kyle Field cleanup/});
  await waiting.getByRole('button', {name: /Deny/}).click();
  await expect(page.getByRole('button', {name: 'Send denial'})).toBeDisabled();
});

test('the Requests tab counts reimbursements waiting', async ({page}) => {
  await mockApi(page, {role: 'officer'});
  await page.goto('/officer/requests');
  const tabs = page.getByRole('navigation', {name: 'Request areas'});
  await expect(tabs.getByRole('link', {name: /^Reimbursements/})).toContainText('2'); // 1 waiting + 1 to pay
});

test('the Treasurer, who decides nothing else, gets Requests with only Reimbursements', async ({page}) => {
  await mockApi(page, {role: 'officer', overrides: {'/api/me': {id: 'm', displayName: 'Tess Treasurer', role: 'officer', positions: ['treasurer'],
    canAdmin: false, adminExists: true, permissions: ['finance']}}});
  await page.goto('/officer/requests');
  const tabs = page.getByRole('navigation', {name: 'Request areas'});
  await expect(tabs.getByRole('link')).toHaveText([/^All/, /^Reimbursements/]);
  await expect(page.getByRole('article', {name: /Banner printing/})).toBeVisible();
});

test("a reviewer can't act on their own request", async ({page}) => {
  const base = demoData('/api/finance/reimbursements') as Array<Record<string, unknown>>;
  await mockApi(page, {role: 'officer', overrides: {'/api/finance/reimbursements': [{...base[0], member_id: 'm', member_name: 'Alex Member'}]}});
  await page.goto('/officer/requests/reimbursements');
  const own = page.getByRole('article', {name: /Water for Kyle Field cleanup/});
  await expect(own.getByText('Someone else with the finance switch reviews your own request.')).toBeVisible();
  await expect(own.getByRole('button')).toHaveCount(0);
});

test('a member without the finance switch has no Reimbursements tab', async ({page}) => {
  await mockApi(page, {role: 'officer', overrides: {'/api/me': {id: 'm', displayName: 'Alex Member', role: 'officer', positions: ['brotherhood'],
    canAdmin: false, adminExists: true, permissions: ['events_brotherhood', 'requests_brotherhood']}}});
  await page.goto('/officer/requests');
  await expect(page.getByRole('navigation', {name: 'Request areas'}).getByRole('link', {name: /^Reimbursements/})).toHaveCount(0);
});

test('a receipt photo is optional and uploads after the request', async ({page}) => {
  const writes: string[] = [];
  await mockApi(page, {role: 'member', onWrite: (path) => { writes.push(path); return {id: 'new'}; }});
  await page.goto('/more/reimbursements');
  await page.getByRole('button', {name: 'Request a reimbursement'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request a reimbursement'});
  await sheet.getByLabel('What was it for?').fill('Cups for the car wash');
  await sheet.getByLabel('Total').fill('12.40');
  await sheet.getByLabel(/Receipt photo/).setInputFiles({name: 'receipt.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')});
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => writes).toEqual(['/api/me/reimbursements', '/api/me/reimbursements/new/receipt']);
});

test('without a receipt, only the request is sent', async ({page}) => {
  const writes: string[] = [];
  await mockApi(page, {role: 'member', onWrite: (path) => { writes.push(path); return {id: 'new'}; }});
  await page.goto('/more/reimbursements');
  await page.getByRole('button', {name: 'Request a reimbursement'}).click();
  const sheet = page.getByRole('dialog', {name: 'Request a reimbursement'});
  await sheet.getByLabel('What was it for?').fill('Stamps');
  await sheet.getByLabel('Total').fill('8');
  await sheet.getByRole('button', {name: 'Send request'}).click();
  await expect(sheet).toHaveCount(0);
  expect(writes).toEqual(['/api/me/reimbursements']);
});

test('the Treasurer opens the receipt from the card', async ({page}) => {
  await mockApi(page, {role: 'officer'});
  await page.goto('/officer/requests/reimbursements');
  const withReceipt = page.getByRole('article', {name: /Water for Kyle Field cleanup/});
  await expect(withReceipt.getByRole('link', {name: /View receipt/})).toHaveAttribute('href', '/api/reimbursements/f3/receipt');
  await expect(page.getByRole('article', {name: /Banner printing/}).getByRole('link', {name: /View receipt/})).toHaveCount(0);
});

test('a request cleared by the clean-up setting reads plainly for the member and the Treasurer', async ({page}) => {
  const cleared = (r: Record<string, unknown>) => ({...r, status: 'PAID', payout_handle: null, has_receipt: false});
  const mine = demoData('/api/me/reimbursements') as Array<Record<string, unknown>>;
  const queue = demoData('/api/finance/reimbursements') as Array<Record<string, unknown>>;
  await mockApi(page, {role: 'officer', overrides: {
    '/api/me/reimbursements': [cleared(mine[1])],
    '/api/finance/reimbursements': [cleared({...queue[0], decided_at: queue[0].submitted_at, paid_at: queue[0].submitted_at})]}});

  for (const [path, name] of [['/more/reimbursements', /Gas for Blitz run/], ['/officer/requests/reimbursements', /Water for Kyle Field cleanup/]] as const) {
    await page.goto(path);
    if (path.startsWith('/officer')) await page.getByText('Recent (1)').click(); // finished requests sit in a closed group
    const card = page.getByRole('article', {name});
    await expect(card.getByText(/^(Venmo|Zelle): Removed$/)).toBeVisible();
    await expect(card.getByText('Payout details and any receipt were removed for privacy.')).toBeVisible();
    await expect(card.getByRole('link', {name: /View receipt/})).toHaveCount(0);
    await expect(card).not.toContainText('(removed)');
    await expect(card).not.toContainText('null');
    expect((await new AxeBuilder({page}).include('.money-card').analyze()).violations).toEqual([]);
  }
});
