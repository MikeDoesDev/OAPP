import {test, expect, type Page, type Request} from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const blank = {major: null, cc_year: null, grad_month: null, grad_year: null, birthday_month: null, birthday_day: null, phone: null, phone_visible: false,
  has_photo: false, photo_revision: null, socials: {}, preferred_name: null, bio: null, status_kind: null, status_text: null};

const me = {...blank, id: 'm', display_name: 'Alex Member', displayName: 'Alex Member', email: 'alex@example.com', role: 'member', self: true,
  personal_email: null, school_work_email: null};

// Two members chose the same name; CC class and major tell them apart.
const directory = [
  {id: 'a', display_name: 'Aaron Strittmatter', role: 'member', major: 'MSF', cc_year: 25, grad_month: 5, grad_year: 2027, has_photo: true, photo_revision: 'r1', status_kind: 'ACTIVE', status_text: null},
  {id: 'b', display_name: 'Ben Hardy', role: 'officer', major: 'Industrial Distribution', cc_year: 26, grad_month: 12, grad_year: 2027, has_photo: false},
  {id: 'c', display_name: 'Caleb Ricks', role: 'member', major: 'Biomedical Sciences', cc_year: 26, grad_month: null, grad_year: null, has_photo: false},
  {id: 'c1', display_name: 'Chris', role: 'member', major: 'Finance', cc_year: 25, grad_month: null, grad_year: null, has_photo: false},
  {id: 'c2', display_name: 'Chris', role: 'member', major: 'Computer Engineering', cc_year: 27, grad_month: null, grad_year: null, has_photo: false},
];

const aaron = {...blank, id: 'a', display_name: 'Aaron Strittmatter', role: 'member', major: 'MSF', cc_year: 25, grad_month: 5, grad_year: 2027,
  birthday_month: 7, birthday_day: 4, phone: '9405551555', phone_visible: true, has_photo: true, photo_revision: 'r1',
  bio: 'Finance senior.\nAsk me about the ring dance.', status_kind: 'CUSTOM', status_text: 'Studying for finals',
  socials: {instagram: 'aaron.s', linkedin: 'aaron-strittmatter'}, self: false};
const ben = {...blank, id: 'b', display_name: 'Ben Hardy', role: 'officer', major: 'Industrial Distribution', cc_year: 26, socials: {}, self: false};

type Mock = {posts: Request[]; profile: Record<string, unknown>; failPhoto: number};

async function mock(page: Page, profile: Record<string, unknown> = me): Promise<Mock> {
  const state: Mock = {posts: [], profile: {...profile}, failPhoto: 0};
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/photo') && request.method() === 'GET') return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    if (request.method() === 'POST') {
      state.posts.push(request);
      if (path === '/api/me/profile/photo' && state.failPhoto > 0) {
        state.failPhoto--;
        return route.fulfill({status: 400, json: {code: 'PHOTO', message: "That photo couldn't be read. Try another."}});
      }
      if (path === '/api/me/profile/photo') state.profile = {...state.profile, has_photo: true, photo_revision: 'new'};
      return route.fulfill({json: {status: 'SAVED'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex Member', role: 'member'} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall 2026'}] :
      path === '/api/me/profile' ? state.profile :
      path === '/api/members' ? directory :
      path === '/api/members/a' ? aaron :
      path === '/api/members/b' ? ben :
      path.endsWith('/access') ? {manager: false} :
      path === '/api/me/progress' ? {categories: {}} :
      [];
    return route.fulfill({json});
  });
  return state;
}

const profileBody = (m: Mock) => m.posts.filter(p => p.url().endsWith('/api/me/profile')).at(-1)?.postDataJSON();

/** A 600 × 400 photo with a dark left half, so the crop's position is visible in the result. */
async function photo(page: Page): Promise<Buffer> {
  const data = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 400;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(0, 0, 600, 400);
    ctx.fillStyle = '#1b2a6b';
    ctx.fillRect(0, 0, 300, 400);
    return c.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(data, 'base64');
}

test('a new member sees how to add each missing detail, and the editor opens at it', async ({page}) => {
  await mock(page);
  await page.goto('/me');
  const profile = page.getByRole('region', {name: 'Profile'});
  await expect(profile.getByRole('heading', {name: 'Alex Member'})).toBeVisible();
  await expect(profile.getByRole('button', {name: 'Edit profile'})).toBeVisible();
  await expect(profile.getByRole('listitem').filter({hasText: 'Google sign-in'})).toContainText('alex@example.com');
  await expect(profile).toContainText('only you see your emails');
  await expect(profile).toContainText('No socials linked yet.');

  await profile.getByRole('listitem').filter({hasText: 'Major'}).getByRole('button', {name: 'Add Major'}).click();
  const form = profile.getByRole('form', {name: 'Edit profile'});
  await expect(form.getByLabel('Major')).toBeFocused();
  await form.getByRole('button', {name: 'Cancel'}).click();
  await expect(profile.getByRole('button', {name: 'Edit profile'})).toBeVisible();

  // The getting-started checklist links straight to a field.
  await page.goto('/me?edit=1&field=graduation');
  await expect(page.getByRole('form', {name: 'Edit profile'}).getByLabel('Graduation month')).toBeFocused();
  await page.getByRole('form', {name: 'Edit profile'}).getByRole('button', {name: 'Cancel'}).click();
  await expect(page).toHaveURL(/\/me$/);
});

test('members choose their name, status, bio and contact emails', async ({page}) => {
  const m = await mock(page);
  await page.goto('/me');
  const profile = page.getByRole('region', {name: 'Profile'});
  await profile.getByRole('button', {name: 'Edit profile'}).click();
  const form = profile.getByRole('form', {name: 'Edit profile'});
  await expect(form.getByRole('group', {name: 'About me'})).toBeVisible();
  await expect(form.getByRole('group', {name: 'Contact'})).toBeVisible();
  await expect(form).toContainText('alex@example.com');

  await form.getByLabel('Display name').fill('Álex "AJ" O’Neil-Martínez 🎓');
  await form.getByRole('radio', {name: 'Custom'}).click();
  await form.getByLabel('Your status').fill('Studying for finals');

  // The bio counts words the way the server does.
  const bio = form.getByLabel('Bio');
  await bio.fill(Array.from({length: 149}, (_, i) => `word${i}`).join(' '));
  await expect(form.getByText('149 of 150 words')).toBeVisible();
  await bio.fill(Array.from({length: 150}, () => "don't").join('\n'));
  await expect(form.getByText('150 of 150 words')).toBeVisible();
  await bio.fill(Array.from({length: 151}, () => 'well-known').join('  '));
  await expect(form.getByText('151 of 150 words')).toBeVisible();

  await form.getByLabel('Personal email').fill('not-an-email');
  await form.getByLabel('CC class').selectOption({label: 'CC 26'});
  await form.getByLabel('Major').fill('Kinesiology');
  await form.getByLabel('Graduation month').selectOption({label: 'May'});
  await form.getByLabel('Graduation year').selectOption('2028');
  await form.getByLabel('Birthday month').selectOption({label: 'February'});
  await form.getByLabel('Birthday day').selectOption('29');
  await form.getByLabel(/^Phone/).fill('(979) 555-0100');
  await form.getByLabel('Show my phone in the member directory').check();
  await form.getByLabel('Instagram').fill('@alex.member');
  await form.getByRole('button', {name: 'Save profile'}).click();
  await expect(form.getByText('Keep your bio to 150 words (you have 151).')).toBeVisible();
  await expect(form.getByText('Enter a valid personal email, like name@example.com.')).toBeVisible();
  expect(profileBody(m)).toBeUndefined();

  await bio.fill('Kinesiology junior from Waco.\n\nAsk me about intramurals.');
  await form.getByLabel('Personal email').fill('alex.m@gmail.com');
  await expect(form.getByText(/Keep your bio|Enter a valid personal email/)).toHaveCount(0);
  await page.screenshot({path: `test-results/profile-edit-${test.info().project.name}.png`, fullPage: true});
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await form.getByRole('button', {name: 'Save profile'}).click();

  await expect.poll(() => profileBody(m)).toEqual({
    preferredName: 'Álex "AJ" O’Neil-Martínez 🎓', statusKind: 'CUSTOM', statusText: 'Studying for finals',
    bio: 'Kinesiology junior from Waco.\n\nAsk me about intramurals.', personalEmail: 'alex.m@gmail.com', schoolWorkEmail: null,
    major: 'Kinesiology', ccYear: 26, gradMonth: 5, gradYear: 2028, phone: '(979) 555-0100', phoneVisible: true,
    birthdayMonth: 2, birthdayDay: 29,
    socials: {instagram: '@alex.member', linkedin: '', snapchat: '', x: '', tiktok: ''},
  });
  await expect(profile.getByRole('button', {name: 'Edit profile'})).toBeVisible();
});

test('a saved status, bio and emails show on your profile, and each can be cleared', async ({page}) => {
  const m = await mock(page, {...me, display_name: 'AJ', preferred_name: 'AJ', status_kind: 'AWAY', bio: 'Line one.\nLine two.',
    personal_email: 'alex.m@gmail.com', school_work_email: 'alex@tamu.edu'});
  await page.goto('/me');
  const profile = page.getByRole('region', {name: 'Profile'});
  await expect(profile.getByRole('heading', {name: 'AJ'})).toBeVisible();
  await expect(profile.locator('.member-status')).toHaveText('Status: Away');
  await expect(profile.locator('.profile-bio')).toHaveText('Line one.\nLine two.');
  await expect(profile.getByRole('listitem').filter({hasText: 'School/work email'})).toContainText('alex@tamu.edu');

  await profile.getByRole('button', {name: 'Edit profile'}).click();
  const form = profile.getByRole('form', {name: 'Edit profile'});
  await expect(form.getByRole('radio', {name: 'Away'})).toHaveAttribute('aria-checked', 'true');
  await form.getByRole('radio', {name: 'None'}).click();
  await form.getByLabel('Display name').fill('   ');
  await form.getByLabel('Bio').fill('');
  await form.getByLabel('School/work email').fill('');
  await form.getByRole('button', {name: 'Save profile'}).click();
  await expect.poll(() => profileBody(m)).toMatchObject({preferredName: null, statusKind: null, statusText: null, bio: null,
    personalEmail: 'alex.m@gmail.com', schoolWorkEmail: null});
});

test('a photo is cropped before it is uploaded, and the old one stays until it saves', async ({page}) => {
  const m = await mock(page, {...me, has_photo: true, photo_revision: 'old'});
  await page.goto('/me');
  const image = await photo(page);
  const profile = page.getByRole('region', {name: 'Profile'});
  await profile.getByRole('button', {name: 'Edit profile'}).click();

  // Cancel uploads nothing.
  await profile.getByText('Change photo').setInputFiles({name: 'me.png', mimeType: 'image/png', buffer: image});
  let sheet = page.getByRole('dialog', {name: 'Crop your photo'});
  await expect(sheet.getByRole('group', {name: /Photo position/})).toBeVisible();
  await sheet.getByRole('button', {name: 'Cancel'}).click();
  await expect(sheet).toHaveCount(0);
  expect(m.posts.some(p => p.url().endsWith('/api/me/profile/photo'))).toBe(false);

  // Keyboard and buttons move and zoom; a failed upload keeps the sheet and the old photo, and Try again sends it.
  m.failPhoto = 1;
  await profile.getByText('Change photo').setInputFiles({name: 'me.png', mimeType: 'image/png', buffer: image});
  sheet = page.getByRole('dialog', {name: 'Crop your photo'});
  const frame = sheet.getByRole('group', {name: /Photo position/});
  await frame.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await sheet.getByRole('button', {name: 'Zoom in'}).click();
  await expect(sheet.getByRole('slider', {name: 'Zoom'})).toHaveAttribute('aria-valuetext', '120%');
  await page.keyboard.press('Tab');
  await sheet.getByRole('button', {name: 'Reset'}).click();
  await expect(sheet.getByRole('slider', {name: 'Zoom'})).toHaveAttribute('aria-valuetext', '100%');
  await frame.focus();
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowLeft');
  await page.screenshot({path: `test-results/profile-crop-${test.info().project.name}.png`});
  await sheet.getByRole('button', {name: 'Save photo'}).click();
  await expect(sheet.getByRole('alert')).toContainText("That photo couldn't be read.");
  await expect(page.locator('.profile-photo-edit > img.avatar')).toHaveAttribute('src', /v=old/);
  await sheet.getByRole('button', {name: 'Try again'}).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('.profile-photo-edit > img.avatar')).toHaveAttribute('src', /v=new/);

  const uploads = m.posts.filter(p => p.url().endsWith('/api/me/profile/photo'));
  expect(uploads).toHaveLength(2);
  const body = uploads[1].postDataBuffer()!;
  expect(body.includes(Buffer.from('Content-Type: image/jpeg'))).toBe(true);
  // Moved fully left: the square is the photo's left 400 px, so the upload is dark (mostly the navy half).
  const start = body.indexOf(Buffer.from([0xff, 0xd8]));
  const end = body.lastIndexOf(Buffer.from([0xff, 0xd9])) + 2;
  const mean = await page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/jpeg;base64,' + b64)).blob());
    const c = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const px = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += px[i];
    return {size: bitmap.width, red: sum / (px.length / 4)};
  }, body.subarray(start, end).toString('base64'));
  expect(mean.size).toBe(400);
  expect(mean.red).toBeLessThan(130);
});

test('the member directory shows profiles with socials and opt-in phone, and never emails', async ({page}) => {
  await mock(page);
  await page.goto('/');
  await page.locator('.tabbar a[href="/me"]:visible, .account-link:visible').first().click();
  await page.getByRole('main').getByRole('link',{name:/^People/}).click();
  await expect(page.getByRole('heading', {name: 'People', level: 1})).toBeVisible();
  await expect(page.getByText('5 members', {exact: true})).toBeVisible();

  const list = page.locator('.member-list > li');
  await expect(list).toHaveCount(5);
  await expect(list.first()).toContainText('CC 25 · MSF');
  await expect(list.first()).toContainText('Active');
  await page.getByRole('button', {name: 'CC 26', exact: true}).click();
  await expect(list).toHaveCount(2);
  await page.getByPlaceholder('Search by name, major, position, employer or city').fill('bio');
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText('Caleb Ricks');
  await page.getByRole('button', {name: 'All', exact: true}).click();
  await page.getByPlaceholder('Search by name, major, position, employer or city').fill('chris');
  await expect(list).toHaveCount(2);
  await expect(list.nth(0)).toContainText('CC 25 · Finance');
  await expect(list.nth(1)).toContainText('CC 27 · Computer Engineering');
  await page.getByPlaceholder('Search by name, major, position, employer or city').fill('');
  await page.screenshot({path: `test-results/directory-${test.info().project.name}.png`, fullPage: true});

  await page.getByRole('link', {name: /Aaron Strittmatter/}).click();
  const card = page.getByRole('region', {name: 'Aaron Strittmatter'});
  await expect(card.locator('.member-status')).toHaveText('Status: Studying for finals');
  await expect(card.locator('.profile-bio')).toContainText('Ask me about the ring dance.');
  await expect(card.getByRole('listitem').filter({hasText: 'CC class'})).toContainText('CC 25');
  await expect(card.getByRole('listitem').filter({hasText: 'Graduation'})).toContainText('May 2027');
  await expect(card.getByRole('listitem').filter({hasText: 'Birthday'})).toContainText('July 4');
  await expect(card.getByRole('link', {name: /\(940\) 555-1555/})).toHaveAttribute('href', 'tel:+19405551555');
  await expect(card.getByRole('link', {name: /Instagram/})).toHaveAttribute('href', 'https://www.instagram.com/aaron.s');
  await expect(card.getByRole('link', {name: /LinkedIn/})).toHaveAttribute('href', 'https://www.linkedin.com/in/aaron-strittmatter');
  await expect(card.getByRole('link', {name: /Instagram/})).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(card).not.toContainText(/email|Google sign-in/i);
  await page.screenshot({path: `test-results/member-profile-${test.info().project.name}.png`, fullPage: true});

  // Someone else's empty details are left out instead of saying "Not added".
  await page.getByRole('link',{name:'All members'}).click();
  await page.getByRole('link', {name: /Ben Hardy/}).click();
  const benCard = page.getByRole('region', {name: 'Ben Hardy'});
  await expect(benCard.getByRole('listitem').filter({hasText: 'Major'})).toContainText('Industrial Distribution');
  await expect(benCard.getByRole('listitem').filter({hasText: 'Phone'})).toHaveCount(0);
  await expect(benCard).not.toContainText('Not added');
  await expect(benCard).not.toContainText('No socials');
  await expect(benCard).toContainText('Officer');
});
