import {test, expect, type Page} from '@playwright/test';

// Contact sharing (T25, docs/decisions.md D18): Me → Privacy chooses what members see; profiles show it under Contact.

const me = {id: 'm', display_name: 'Alex Member', displayName: 'Alex Member', email: 'alex@example.com', role: 'member', self: true,
  major: null, cc_year: null, grad_month: null, grad_year: null, birthday_month: null, birthday_day: null, phone: '9795550100',
  has_photo: false, photo_revision: null, socials: {}, preferred_name: null, bio: null, status_kind: null, status_text: null,
  personal_email: 'alex.m@gmail.com', school_work_email: null, payout: {method: 'VENMO', handle: 'alex-member'},
  sharing: {email: false, phone: false, payout: false}, contact: {emails: [], phone: null, payout: null}};

// A long address, so the Contact section has to wrap it on a narrow phone.
const LONG_EMAIL = 'jordan.alexander.montgomery-wellington.class-of-2027@school-email.example.edu';
const jordan = {...me, id: 'j', display_name: 'Jordan Montgomery', self: false, email: undefined, personal_email: undefined, school_work_email: undefined,
  phone: undefined, payout: undefined, sharing: undefined,
  contact: {emails: [LONG_EMAIL], phone: '9795550188', payout: {method: 'VENMO', handle: 'jordan-m'}}};
const sam = {...jordan, id: 's', display_name: 'Sam Private', contact: {emails: [], phone: null, payout: null}};

type State = {saves: Array<Record<string, boolean>>; refuse: boolean};

async function mock(page: Page): Promise<State> {
  const state: State = {saves: [], refuse: false};
  await page.route('**/api/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' && path === '/api/me/profile/sharing') {
      state.saves.push(request.postDataJSON());
      if (state.refuse) return route.fulfill({status: 400, json: {code: 'PROFILE', message: 'Try again in a moment.'}});
      return route.fulfill({json: {email: false, phone: false, payout: false, ...request.postDataJSON()}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex Member', role: 'member', permissions: [], responsibilities: []} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/me/profile' ? me :
      path === '/api/members' ? [jordan, sam] :
      path === '/api/members/j' ? jordan :
      path === '/api/members/s' ? sam :
      path.endsWith('/access') ? {manager: false} :
      path === '/api/me/progress' ? {categories: {}} :
      [];
    return route.fulfill({json});
  });
  return state;
}

async function openPrivacy(page: Page) {
  await page.goto('/me');
  await page.locator('.me-settings summary').click();
  const privacy = page.getByRole('group', {name: 'Privacy'});
  await expect(privacy).toBeVisible();
  return privacy;
}

test('the switch and the boxes stay in step both ways, and each change saves at once', async ({page}) => {
  const state = await mock(page);
  const privacy = await openPrivacy(page);
  const all = privacy.getByRole('checkbox', {name: 'Share my contact info with members'});
  const email = privacy.getByRole('checkbox', {name: /^Email/});
  const phone = privacy.getByRole('checkbox', {name: /^Phone/});
  const venmo = privacy.getByRole('checkbox', {name: /^Venmo/});

  // Each box says exactly what it would share.
  await expect(email).toHaveAccessibleName(/alex\.m@gmail\.com/);
  await expect(phone).toHaveAccessibleName(/\(979\) 555-0100/);
  await expect(venmo).toHaveAccessibleName(/@alex-member/);
  await expect(all).not.toBeChecked();
  await expect(privacy).toContainText('Not sharing any contact info.');

  // One box on: the switch is partly on, as "mixed" to screen readers and in words.
  await email.check();
  await expect(all).toBeChecked({indeterminate: true});
  await expect(all).toHaveAttribute('aria-describedby', /.+/);
  await expect(privacy).toContainText('Sharing your email with members and alumni');
  await expect(page.locator('.toast').filter({hasText: 'Saved'}).first()).toBeVisible();
  await expect.poll(() => state.saves.at(-1)).toEqual({email: true});

  // The switch turns everything on; then every box is on.
  await all.click();
  for (const box of [all, email, phone, venmo]) await expect(box).toBeChecked();
  await expect.poll(() => state.saves.at(-1)).toEqual({email: true, phone: true, payout: true});
  await expect(privacy).toContainText('Sharing all of it');

  // One box off: partly on again. Tapping the partly-on switch turns everything on.
  await phone.uncheck();
  await expect(all).toBeChecked({indeterminate: true});
  await expect.poll(() => state.saves.at(-1)).toEqual({phone: false});
  await all.click();
  await expect(phone).toBeChecked();
  await expect(all).toBeChecked();

  // Turning the switch off turns every box off.
  await all.uncheck();
  for (const box of [email, phone, venmo]) await expect(box).not.toBeChecked();
  await expect(all).not.toBeChecked();
  await expect(all).toHaveJSProperty('indeterminate', false);
  await expect.poll(() => state.saves.at(-1)).toEqual({email: false, phone: false, payout: false});
  await page.screenshot({path: `test-results/contact-sharing-${test.info().project.name}.png`, fullPage: true});
});

test('a change the server refuses is put back, with a message saying so', async ({page}) => {
  const state = await mock(page);
  const privacy = await openPrivacy(page);
  state.refuse = true;
  const phone = privacy.getByRole('checkbox', {name: /^Phone/});
  await phone.click();
  await expect(page.locator('.toast-error')).toContainText("Not saved, so it's back the way it was. Try again in a moment.");
  await expect(phone).not.toBeChecked();
  const all = privacy.getByRole('checkbox', {name: 'Share my contact info with members'});
  await expect(all).not.toBeChecked();
  await expect(all).toHaveJSProperty('indeterminate', false);
  await expect(privacy).toContainText('Not sharing any contact info.');
});

test('a profile shows only what is shared, with links to open and tap to copy', async ({page, context}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined);
  await mock(page);
  await page.goto('/members/j');
  const card = page.getByRole('region', {name: 'Jordan Montgomery'});
  const contact = card.getByRole('region', {name: 'Contact'});
  await expect(contact.getByRole('link', {name: LONG_EMAIL})).toHaveAttribute('href', 'mailto:' + LONG_EMAIL);
  await expect(contact.getByRole('link', {name: '(979) 555-0188'})).toHaveAttribute('href', 'tel:+19795550188');
  const venmo = contact.getByRole('link', {name: '@jordan-m'});
  await expect(venmo).toHaveAttribute('href', 'https://venmo.com/u/jordan-m');
  await expect(venmo).toHaveAttribute('rel', 'noopener noreferrer');

  const copy = contact.getByRole('button', {name: `Copy email ${LONG_EMAIL}`});
  await copy.click();
  // Seen on the button, and announced through the toast's live region.
  await expect(contact.getByRole('button', {name: `Copied email ${LONG_EMAIL}`})).toContainText('Copied');
  await expect(page.locator('.toasts')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('.toast').filter({hasText: 'Email copied'})).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (copied !== null) expect(copied).toBe(LONG_EMAIL);
  await expect(contact.getByRole('button', {name: `Copy email ${LONG_EMAIL}`})).toContainText('Copy', {timeout: 4000});

  // Someone who shares nothing has no Contact section at all.
  await page.goto('/members/s');
  await expect(page.getByRole('region', {name: 'Sam Private'})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Contact'})).toHaveCount(0);
});

for (const width of [320, 375]) {
  test(`a long shared email wraps instead of widening the page at ${width} px`, async ({page}) => {
    await page.setViewportSize({width, height: 740});
    await mock(page);
    await page.goto('/members/j');
    await expect(page.getByRole('link', {name: LONG_EMAIL})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await openPrivacy(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}
