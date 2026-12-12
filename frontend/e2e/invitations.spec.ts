import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

/** Roster officers copy an active invitation link again, days later (docs/product-plan.md B1, decisions D3). */
test('a roster officer copies an invitation link again and replaces a legacy one', async ({page, context}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);
  const writes: string[] = [];
  await mockApi(page, {
    role: 'officer',
    onWrite: (path) => {
      writes.push(path);
      if (path === '/api/officer/invitations/i1/link') return {token: 'i1.1.sig', path: '/join/i1.1.sig'};
      if (path === '/api/officer/invitations/i2/replace') return {token: 'i2.1.fresh', path: '/join/i2.1.fresh'};
      return undefined;
    },
  });
  await page.goto('/officer/roster');
  const table = page.getByRole('table', {name: 'Invitations'});
  await expect(table.getByText('3 of 50 · 2 waiting')).toBeVisible();
  await expect(table.getByText('Shown once: replace it to copy')).toBeVisible();
  await expect(table.getByText('Expired')).toBeVisible();

  await page.getByRole('button', {name: 'Copy link: group link'}).first().click();
  await expect(page.getByLabel('Invitation link')).toHaveValue(/\/join\/i1\.1\.sig$/);
  expect(writes).toContain('/api/officer/invitations/i1/link');

  // The legacy row offers Replace only.
  await expect(page.getByRole('button', {name: 'Copy link: group link'})).toHaveCount(1);
  await page.getByRole('button', {name: 'Replace link: group link'}).nth(1).click();
  const dialog = page.getByRole('dialog', {name: 'Replace this invitation link?'});
  await expect(dialog.getByText(/shown only once/)).toBeVisible();
  await dialog.getByRole('button', {name: 'Replace link'}).click();
  await expect(page.getByLabel('Invitation link')).toHaveValue(/\/join\/i2\.1\.fresh$/);

  // An expired invitation has nothing to copy, replace or revoke.
  await expect(page.getByRole('button', {name: 'Revoke: new.member@tamu.edu'})).toHaveCount(0);
});

test('creating a group link asks for an end date and a member limit', async ({page}) => {
  let body: unknown = null;
  await mockApi(page, {
    role: 'officer',
    now: new Date('2026-12-09T18:00:00Z'), // the end date picked below must stay in the future
    onWrite: (path, b) => {
      if (path === '/api/officer/invitations') {
        body = b;
        return {id: 'n', token: 'n.1.sig', path: '/join/n.1.sig'};
      }
      return undefined;
    },
  });
  await page.goto('/officer/roster');
  await page.getByRole('button', {name: /Create invitation/}).first().click();
  const sheet = page.getByRole('dialog', {name: 'Create invitation'});
  await sheet.getByLabel('Link works until').fill('2026-12-15');
  await sheet.getByLabel('Member limit').fill('40');
  await sheet.getByRole('button', {name: 'Create invitation'}).click();
  await expect.poll(() => body).toEqual({email: null, endsOn: '2026-12-15', limit: 40});
  await expect(page.getByLabel('Invitation link')).toHaveValue(/\/join\/n\.1\.sig$/);

  // A personal invitation always lasts 14 days, so there's no date to pick.
  await page.getByRole('button', {name: /Create invitation/}).first().click();
  await page.getByRole('dialog', {name: 'Create invitation'}).getByLabel('Recipient email').fill('someone@tamu.edu');
  await expect(page.getByRole('dialog', {name: 'Create invitation'}).getByLabel('Link works until')).toHaveCount(0);
  await expect(page.getByRole('dialog', {name: 'Create invitation'}).getByText(/This invitation works until/)).toBeVisible();
});

test('a signed invitation link survives sign-in', async ({page}) => {
  await page.route('**/api/**', (r) => r.fulfill({status: 401, json: {message: 'Sign in'}}));
  const token = '3f0c1a2b-aaaa-bbbb-cccc-1234567890ab.1.' + 'A'.repeat(43);
  await page.goto('/join/' + token);
  await page.getByRole('button', {name: 'Continue / request membership'}).click();
  await expect(page.getByRole('link', {name: 'Continue with Google'})).toHaveAttribute('href', '/sign-in?next=' + encodeURIComponent('/join/' + token));
});
