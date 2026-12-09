import {test, expect, type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mockApi} from './support/demo';

// WCAG 2.1 A/AA scan of every new member-experience state, in light and dark: the profile and editor,
// the photo cropper, the three Group placement states, the officer placement queue, the getting-started
// checklist and the points review. The general sweep (a11y.spec.ts) never reaches these states.

type Finding = {screen: string; id: string; impact: string | null | undefined; help: string; targets: string[]};

const profile = {id: 'm', display_name: 'Alex', preferred_name: 'Alex', email: 'alex@example.com', role: 'member', self: true,
  bio: 'Kinesiology junior from Waco.\nAsk me about intramurals.', status_kind: 'CUSTOM', status_text: 'Studying for finals',
  personal_email: 'alex.m@gmail.com', school_work_email: null, major: 'Kinesiology', cc_year: 26, grad_month: null, grad_year: null,
  birthday_month: null, birthday_day: null, phone: null, has_photo: false, photo_revision: null, socials: {}};

const steps = [
  {key: 'PROFILE', state: 'TODO', missing: ['grad_month', 'grad_year'], to: '/me?edit=1&field=grad_month'},
  {key: 'POINTS', state: 'TODO', reviewedAt: null, pendingRequests: 1, to: '/attendance'},
  {key: 'GROUP', state: 'WAITING', placement: 'PENDING', to: '/group'},
];
const onboarding = {semesterId: 's', completed: 0, total: 3, dismissed: false, steps};

const placement = (state: string, extra: Record<string, unknown> = {}) =>
  ({assigned: false, memberId: 'm', placement: {state, requestId: state === 'UNASSIGNED' ? null : 'r1', requestedAt: '2026-11-12T15:00:00Z', decidedAt: null, note: null, ...extra}});

const queue = [
  {id: 'r1', member_id: 'c1', name: 'Chris', display_name: 'Christopher Hale', cc_year: 25, requested_at: '2026-11-17T15:00:00Z'},
  {id: 'r2', member_id: 'c2', name: 'Chris', display_name: 'Chris Nguyen', cc_year: 27, requested_at: '2026-11-18T15:00:00Z'},
];

async function open(page: Page, overrides: Record<string, unknown>) {
  await page.unrouteAll({behavior: 'ignoreErrors'});
  await mockApi(page, {role: 'officer', overrides: {'/api/me/profile': profile, '/api/leadership/s/access': {manager: true}, ...overrides}});
  await page.route('**/api/me/onboarding**', (route) => route.fulfill({json: onboarding}));
}

async function scan(page: Page, screen: string, findings: Finding[]) {
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>('.fold details').forEach((d) => { d.open = true; }));
  const result = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  for (const v of result.violations) {
    findings.push({screen, id: v.id, impact: v.impact, help: v.help, targets: v.nodes.slice(0, 4).map((n) => n.target.join(' '))});
  }
}

for (const theme of ['light', 'dark'] as const) {
  test(`new member-experience screens pass WCAG 2.1 AA (${theme})`, async ({page}) => {
    test.setTimeout(150000);
    const findings: Finding[] = [];
    await page.addInitScript((t) => {
      try {
        localStorage.setItem('theme', t);
      } catch {
        /* ignore */
      }
    }, theme);

    await open(page, {});
    await page.goto('/me');
    await expect(page.getByRole('heading', {name: 'Alex', exact: true})).toBeVisible();
    await scan(page, 'me: profile', findings);

    await page.goto('/me?edit=1&field=grad_month');
    const form = page.getByRole('form', {name: 'Edit profile'});
    await form.getByRole('radio', {name: 'Custom'}).waitFor();
    await form.getByLabel('Personal email').fill('not-an-email');
    await form.getByLabel('About me').fill(Array.from({length: 151}, () => 'word').join(' '));
    await page.getByRole('dialog', {name: 'Edit profile'}).getByRole('button', {name: 'Done'}).click();
    await expect(form.getByText('Keep About me to 150 words (you have 151).')).toBeVisible();
    await scan(page, 'me: editor with errors', findings);

    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 300;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#336';
      ctx.fillRect(0, 0, 400, 300);
      return c.toDataURL('image/png').split(',')[1];
    });
    await page.getByText('Add photo').setInputFiles({name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')});
    await expect(page.getByRole('dialog', {name: 'Crop your photo'}).getByRole('slider', {name: 'Zoom'})).toBeVisible();
    await scan(page, 'me: photo cropper', findings);
    await page.getByRole('dialog', {name: 'Crop your photo'}).getByRole('button', {name: 'Cancel'}).click();

    for (const [state, heading, extra] of [
      ['UNASSIGNED', 'Join a leadership group', {}],
      ['PENDING', 'Awaiting placement', {}],
      ['DECLINED', 'Not placed this time', {decidedAt: '2026-11-13T18:00:00Z', note: 'Groups are full; ask again in January.'}],
    ] as const) {
      await open(page, {'/api/group/s': placement(state, extra)});
      await page.goto('/group');
      await expect(page.getByRole('heading', {name: heading})).toBeVisible();
      await scan(page, 'group: ' + state.toLowerCase(), findings);
    }

    await open(page, {'/api/leadership/s/placements': queue});
    await page.goto('/group/portal');
    await expect(page.getByRole('heading', {name: /Waiting for a group/})).toBeVisible();
    await expect(page.getByRole('button', {name: 'Place Chris'}).first()).toBeVisible();
    await scan(page, 'leadership portal: placements', findings);
    await page.getByRole('button', {name: 'Decline Chris'}).first().click();
    await expect(page.getByRole('dialog', {name: /Decline Chris/})).toBeVisible();
    await scan(page, 'leadership portal: decline sheet', findings);
    await page.keyboard.press('Escape');

    await open(page, {});
    await page.goto('/progress');
    await expect(page.getByRole('heading', {name: 'Getting started · 0 of 3'})).toBeVisible();
    await scan(page, 'progress: getting started', findings);

    await page.goto('/attendance');
    await expect(page.getByRole('button', {name: "I've reviewed my points"})).toBeVisible();
    await scan(page, 'attendance: points review', findings);

    const summary = findings.map((f) => `- [${f.impact}] ${f.screen}: ${f.id} (${f.help}) -> ${f.targets.join(', ')}`).join('\n');
    expect(findings, `Accessibility violations:\n${summary}`).toEqual([]);
  });
}
