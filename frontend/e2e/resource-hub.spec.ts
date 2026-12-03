import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

const docs = [
  {id: 'c', title: 'Constitution', category: 'Constitution and bylaws', url: 'https://example.org/c', description: 'The current constitution', pinned: true,
    audience: 'members', steward_position: 'admin', steward_title: 'Admin', reviewed_on: '2026-11-01', open_reports: 1,
    reports: [{id: 'r', note: 'It asks me to request access', created_at: '2026-11-20T18:00:00Z', reported_by: 'Ben Hardy'}]},
  {id: 'h', title: 'Officer handbook', category: 'Officers', url: 'https://example.org/h', description: null, pinned: false, audience: 'officers',
    steward_position: null, steward_title: null, reviewed_on: null, open_reports: 0, reports: []},
];
const forMembers = [{...docs[0], open_reports: undefined, reports: undefined}];

test('members see essentials first and can report a problem', async ({page}) => {
  let report: unknown = null;
  await mockApi(page, {
    role: 'member',
    overrides: {'/api/community/documents': forMembers},
    onWrite: (path, body) => { if (path.endsWith('/report')) report = body; return undefined; },
  });
  await page.goto('/more/docs');
  const card = page.getByRole('article').filter({hasText: 'Constitution'});
  await expect(card.getByText('Essential')).toBeVisible();
  await expect(card.getByText('The current constitution')).toBeVisible();
  await expect(card.getByText('Looked after by Admin · Last checked Nov 1, 2026')).toBeVisible();
  await expect(card.getByText(/open report/)).toHaveCount(0); // reports are for officers

  await card.getByRole('button', {name: 'Report a problem with Constitution'}).click();
  const sheet = page.getByRole('dialog', {name: 'Report a problem'});
  await sheet.getByLabel("What's wrong?").fill('The link is broken');
  await sheet.getByRole('button', {name: 'Send report'}).click();
  await expect.poll(() => report).toEqual({note: 'The link is broken'});
  await expect(page.getByText('Thanks. Officers will take a look.')).toBeVisible();
});

test('officers see officers-only documents, open reports, and can mark them fixed', async ({page}) => {
  const writes: string[] = [];
  await mockApi(page, {
    role: 'officer',
    overrides: {'/api/community/documents': docs, '/api/officer/positions': [{key: 'admin', title: 'Admin'}, {key: 'president', title: 'President'}]},
    onWrite: (path) => { writes.push(path); return path.endsWith('/resolve') ? {resolved: 1} : undefined; },
  });
  await page.goto('/more/docs');
  await expect(page.getByRole('article').filter({hasText: 'Officer handbook'}).getByText('Officers only')).toBeVisible();
  const card = page.getByRole('article').filter({hasText: 'Constitution'});
  await expect(card.getByText('1 open report')).toBeVisible();
  await expect(card.getByText(/It asks me to request access/)).toBeVisible();
  await card.getByRole('button', {name: 'Mark fixed'}).click();
  await expect.poll(() => writes).toContain('/api/community/documents/c/reports/resolve');

  await card.getByRole('button', {name: 'Edit link'}).click();
  const form = page.getByRole('form', {name: 'Document link'});
  await expect(form.getByLabel('Looked after by (optional)')).toHaveValue('admin');
  await expect(form.getByLabel('Pin as an essential (shown first)')).toBeChecked();
  await expect(form.getByLabel('Who can see it')).toHaveValue('members');
});
