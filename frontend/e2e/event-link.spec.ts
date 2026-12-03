import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

/** Officers recopy the same check-in link, and can replace it when it leaks (docs/decisions.md D11). */
test('an officer copies the lasting check-in link and can replace it', async ({page}) => {
  const writes: string[] = [];
  let token = 'tok-original';
  await mockApi(page, {
    role: 'officer',
    onWrite: (path) => {
      writes.push(path);
      if (path.endsWith('/share/replace')) token = 'tok-replaced';
      if (path.endsWith('/share') || path.endsWith('/share/replace')) return {token};
      return undefined;
    },
  });
  const qrRequests: string[] = [];
  await page.route('**/qr*', (route) => {
    qrRequests.push(new URL(route.request().url()).pathname);
    return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
  });

  await page.goto('/officer/events/e2');
  await page.getByRole('button', {name: 'Show link and QR'}).click();
  const link = page.getByLabel('Check-in link');
  await expect(link).toHaveValue(/\/check-in\/tok-original$/);
  await expect(page.getByText(/Check-in opens .* and closes/)).toBeVisible();
  await expect(page.getByRole('link', {name: 'Download QR'})).toHaveAttribute('download', 'chapter-meeting-check-in.png');

  await page.getByRole('button', {name: 'Replace link'}).click();
  const dialog = page.getByRole('dialog', {name: 'Replace the check-in link?'});
  await expect(dialog.getByText(/stop working right away/)).toBeVisible();
  await dialog.getByRole('button', {name: 'Replace link'}).click();
  await expect(link).toHaveValue(/\/check-in\/tok-replaced$/);
  await expect(page.getByRole('img', {name: 'Event check-in QR'})).toHaveAttribute('src', '/api/officer/events/e2/qr?v=1');
  expect(writes).toContain('/api/officer/events/e2/share/replace');
  // No QR request ever carried a token in its address.
  expect(qrRequests.every((p) => p === '/api/officer/events/e2/qr')).toBe(true);
});

test('a member never sees check-in link controls', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/events');
  await expect(page.getByRole('button', {name: 'Show link and QR'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Replace link'})).toHaveCount(0);
});
