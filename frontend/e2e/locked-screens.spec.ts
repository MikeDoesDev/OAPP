import {expect, test, type Page} from '@playwright/test';
import {demoData, mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';
import {mockRecap} from './support/recap';

/**
 * T19: locked screens. On a phone nothing is wider than the screen, so no page slides sideways. Every screen is
 * checked for members, officers and alumni at 320 and 375 px, with the demo data made as long as real data gets:
 * long names, emails, payout handles, officer position lists, and links pasted into titles and notes.
 */
test.skip(({isMobile}) => !isMobile, 'phone widths: the phone project covers these');

const LINK = 'https://example.org/events/fall-2026/service-saturday-sign-up';
const NAME = /(^|_)(name|displayName|author)$/;
const TEXT = new Set(['title', 'goal_title', 'location', 'major', 'employer', 'job_title', 'purpose', 'body', 'description', 'details',
  'detail', 'reason', 'note', 'decision_note', 'instructions', 'question', 'company']);

/** The same demo data with every name, email, handle and free-text field as long as real data gets. */
function longer(value: unknown, key = ''): unknown {
  // An officer with three positions; a directory entry lists them as one string.
  if (Array.isArray(value)) return key === 'positions' && value.length ? [...value, 'vice_president', 'fundraising'] : value.map((item) => longer(item, key));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, longer(v, k)]));
  if (typeof value !== 'string' || value === '') return value;
  if (value.includes('@')) return 'maximilian.throckmorton.' + value;
  if (/handle|instagram|linkedin/.test(key)) return value + '-throckmorton-official';
  if (key === 'url') return value + '/fall-2026/archive/service-saturday-sign-up';
  if (key === 'positions') return value + ', Vice President, Fundraising Chair';
  if (NAME.test(key)) return value + ' Throckmorton-Vanderbilt';
  if (TEXT.has(key)) return `${value}, details at ${LINK}`;
  return value;
}

type Who = 'member' | 'officer' | 'alumni';
const alumnus = {id: 's', displayName: 'Sam Senior', role: 'member', alumnus: true, responsibilities: []};

// Shared contact details (T25): Me → Privacy lists what you share, and a profile shows it under Contact.
const shared: Record<string, object> = {
  '/api/me/profile': {personal_email: 'alex.personal@example.com', school_work_email: 'alex.member@tamu.example.edu',
    sharing: {email: true, phone: true, payout: true}, payout: {method: 'VENMO', handle: 'alex-member'}},
  '/api/members/x0': {contact: {emails: ['ben.hardy@example.com', 'ben.hardy@tamu.example.edu'], phone: '9795550188',
    payout: {method: 'ZELLE', handle: 'ben.hardy@bank.example'}}},
};

/** The demo API with long data. The signed-in account, semesters and officer positions keep their demo values. */
async function mockLongApi(page: Page, who: Who) {
  const role = who === 'officer' ? 'officer' : 'member';
  await mockApi(page, {role, overrides: who === 'alumni' ? {'/api/me': alumnus} : {}});
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const keep = path === '/api/me' || path === '/api/semesters' || path.startsWith('/api/officer/positions') || path.includes('photo');
    if (route.request().method() !== 'GET' || keep) return route.fallback();
    const data = demoData(path, role);
    return route.fulfill({json: longer(path in shared ? {...(data as object), ...shared[path]} : data)});
  });
}

const memberScreens = ['/progress', '/recap', '/events', '/events/calendar', '/events/calendar?mode=week', '/events/u1', '/events/u3', '/check-in/demo', '/group',
  '/group/activity', '/group/challenges', '/group/portal', '/group/month', '/members', '/members?view=map', '/members/x0', '/me',
  '/me/responsibilities', '/more', '/more/reimbursements', '/more/bulletin', '/more/polls', '/more/docs', '/notifications', '/privacy'];
const officerScreens = ['/officer', '/officer/events', '/officer/events/e2', '/officer/events/e3', '/officer/events/e2/display',
  '/officer/members', '/officer/members/x0', '/officer/requests', '/officer/requests/service', '/officer/requests/gd',
  '/officer/requests/absences', '/officer/requests/reimbursements', '/officer/roster', '/officer/roles', '/officer/semester',
  '/officer/settings', '/officer/audit'];
// Alumni get People and Me; every other screen explains it's for current members (D6d).
const alumniScreens = ['/members', '/members?view=map', '/members/x0', '/me', '/progress', '/privacy'];
const screens: Record<Who, string[]> = {member: memberScreens, officer: [...memberScreens, ...officerScreens], alumni: alumniScreens};

/** Opens a screen with its folded sections open, once its content has loaded. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('h1').first()).toBeVisible();
  await expect(page.locator('.skeleton-rows')).toHaveCount(0);
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await page.waitForTimeout(200);
}

for (const who of ['member', 'officer', 'alumni'] as const) {
  for (const width of [320, 375]) {
    test(`every ${who} screen fits a ${width} px phone, and no form field zooms the page`, async ({page}) => {
      test.setTimeout(180_000);
      await page.setViewportSize({width, height: 740});
      await mockLongApi(page, who);
      for (const path of screens[who]) {
        await open(page, path);
        await expectNoSidewaysScroll(page, ` on ${path}`);
        // iPhone zooms the page into any form field under 16 px.
        const small = await page.evaluate(() => Array.from(document.querySelectorAll('input, select, textarea'))
          .filter((el) => el.getClientRects().length > 0 && parseFloat(getComputedStyle(el).fontSize) < 16)
          .map((el) => `${el.tagName.toLowerCase()}[${el.getAttribute('type') ?? el.getAttribute('aria-label') ?? ''}]`));
        expect(small, `form fields under 16 px on ${path}`).toEqual([]);
      }
    });
  }
}

test('People fits a 320 px phone with long names, emails, position lists and shared contact details', async ({page}) => {
  await page.setViewportSize({width: 320, height: 740});
  await mockLongApi(page, 'officer');
  await open(page, '/members');
  const list = page.locator('.member-list');
  await expect(list.getByText('Carlos Reyes Throckmorton-Vanderbilt')).toBeVisible();
  // Each position is its own badge (T26), wrapping under the name.
  await expect(list.locator('.member-row').filter({hasText: 'Carlos Reyes'}).getByText('Fundraising Chair', {exact: true})).toBeVisible();
  const edge = (box: {x: number; width: number} | null) => box!.x + box!.width;
  const right = edge(await list.boundingBox());
  for (const row of await list.locator('.member-row').all()) expect(edge(await row.boundingBox())).toBeLessThanOrEqual(right + 0.5);
  await expectNoSidewaysScroll(page);

  // A profile shows the whole email, wrapped, inside the card.
  await open(page, '/me');
  const email = page.getByText('maximilian.throckmorton.alex@example.com');
  await expect(email).toBeVisible();
  expect(edge(await email.boundingBox())).toBeLessThanOrEqual(edge(await page.locator('.profile-rows').first().boundingBox()) + 0.5);
  await expectNoSidewaysScroll(page);

  // So do a member's shared contact details, each email whole and inside the card.
  await open(page, '/members/x0');
  const contact = page.getByRole('region', {name: 'Contact'});
  const shown = contact.getByRole('link', {name: 'maximilian.throckmorton.ben.hardy@tamu.example.edu'});
  await expect(shown).toBeVisible();
  expect(edge(await shown.boundingBox())).toBeLessThanOrEqual(edge(await contact.boundingBox()) + 0.5);
  await expectNoSidewaysScroll(page);
});

test('the page stays put: no double-tap zoom, no rubber-band, pinch-zoom kept', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await open(page, '/progress');
  const root = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return {touchAction: style.touchAction, overscroll: style.overscrollBehaviorY, clip: getComputedStyle(document.getElementById('root')!).overflowX,
      viewport: document.querySelector('meta[name=viewport]')!.getAttribute('content')};
  });
  expect(root).toMatchObject({touchAction: 'manipulation', overscroll: 'none', clip: 'clip'});
  expect(root.viewport).not.toMatch(/user-scalable=(no|0)|maximum-scale/);
  const tab = page.locator('.tabbar .tab').first();
  await expect(tab).toHaveCSS('user-select', 'none');
});

test('the recap cards still swipe sideways inside their own box, not the page', async ({page}) => {
  await page.setViewportSize({width: 320, height: 740});
  await mockRecap(page);
  await open(page, '/recap');
  const track = page.locator('.recap-track');
  await expect(track).toHaveCSS('overscroll-behavior-x', 'contain');
  expect(await track.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await track.evaluate((el) => el.scrollBy({left: el.clientWidth, behavior: 'instant'}));
  await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await expectNoSidewaysScroll(page);
});
