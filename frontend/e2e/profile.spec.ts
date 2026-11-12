import {test, expect, type Page, type Request} from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const blank = {major: null, cc_year: null, grad_month: null, grad_year: null, birthday_month: null, birthday_day: null, phone: null, phone_visible: false, has_photo: false, socials: {}};

const me = {...blank, id: 'm', display_name: 'Alex Member', displayName: 'Alex Member', email: 'alex@example.com', role: 'member', self: true};

const directory = [
  {id: 'a', display_name: 'Aaron Strittmatter', role: 'member', major: 'MSF', cc_year: 25, grad_month: 5, grad_year: 2027, has_photo: true},
  {id: 'b', display_name: 'Ben Hardy', role: 'officer', major: 'Industrial Distribution', cc_year: 26, grad_month: 12, grad_year: 2027, has_photo: false},
  {id: 'c', display_name: 'Caleb Ricks', role: 'member', major: 'Biomedical Sciences', cc_year: 26, grad_month: null, grad_year: null, has_photo: false},
];

const aaron = {...blank, id: 'a', display_name: 'Aaron Strittmatter', role: 'member', major: 'MSF', cc_year: 25, grad_month: 5, grad_year: 2027,
  birthday_month: 7, birthday_day: 4, phone: '9405551555', phone_visible: true, has_photo: true,
  socials: {instagram: 'aaron.s', linkedin: 'aaron-strittmatter'}, self: false};
const ben = {...directory[1], ...blank, major: 'Industrial Distribution', cc_year: 26, grad_month: 12, grad_year: 2027, socials: {}, self: false};

async function mock(page: Page, posts: Request[]) {
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/photo') && request.method() === 'GET') return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
    if (request.method() === 'POST') {
      posts.push(request);
      return route.fulfill({json: {status: 'OK'}});
    }
    const json =
      path === '/api/me' ? {id: 'm', displayName: 'Alex Member', role: 'member'} :
      path === '/api/csrf' ? {headerName: 'X-CSRF-TOKEN', token: 't'} :
      path === '/api/semesters' ? [{id: 's', name: 'Fall 2026'}] :
      path === '/api/me/profile' ? me :
      path === '/api/members' ? directory :
      path === '/api/members/a' ? aaron :
      path === '/api/members/b' ? ben :
      path.endsWith('/access') ? {manager: false} :
      path === '/api/me/progress' ? {categories: {}} :
      [];
    return route.fulfill({json});
  });
}

test('members fill in their profile from the Me tab', async ({page}) => {
  const posts: Request[] = [];
  await mock(page, posts);
  await page.goto('/');
  await page.getByRole('button', {name: 'Me', exact: true}).click();

  const profile = page.getByRole('region', {name: 'Profile'});
  await expect(profile.getByRole('heading', {name: 'Alex Member'})).toBeVisible();
  await expect(profile.getByRole('listitem').filter({hasText: 'CC class'})).toContainText('Not added');
  await expect(profile).toContainText('No socials linked yet.');
  await expect(profile.getByRole('listitem').filter({hasText: 'Email'})).toContainText('alex@example.com');

  await profile.getByRole('button', {name: 'Edit profile'}).click();
  const form = profile.getByRole('form', {name: 'Edit profile'});
  await form.getByLabel('CC class').selectOption({label: 'CC 26'});
  await form.getByLabel('Major').fill('Kinesiology');
  await form.getByLabel('Graduation month').selectOption({label: 'May'});
  await form.getByLabel('Graduation year').selectOption('2028');
  await form.getByLabel('Birthday month').selectOption({label: 'February'});
  await form.getByLabel('Birthday day').selectOption('29');
  await form.getByLabel('Phone', {exact: true}).fill('(979) 555-0100');
  await form.getByLabel('Show my phone in the member directory').check();
  await form.getByLabel('Instagram').fill('@alex.member');
  await form.getByLabel('LinkedIn').fill('alex-member');
  await page.screenshot({path: `test-results/profile-edit-${test.info().project.name}.png`, fullPage: true});
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await form.getByRole('button', {name: 'Save profile'}).click();

  await expect.poll(() => posts.find(p => p.url().endsWith('/api/me/profile'))?.postDataJSON()).toEqual({
    major: 'Kinesiology', ccYear: 26, gradMonth: 5, gradYear: 2028, phone: '(979) 555-0100', phoneVisible: true,
    birthdayMonth: 2, birthdayDay: 29,
    socials: {instagram: '@alex.member', linkedin: 'alex-member', snapchat: '', x: '', tiktok: ''},
  });
  await expect(profile.getByRole('button', {name: 'Edit profile'})).toBeVisible();

  await profile.getByRole('button', {name: 'Edit profile'}).click();
  await profile.getByText('Add photo').setInputFiles({name: 'me.png', mimeType: 'image/png', buffer: PNG});
  await expect.poll(() => posts.some(p => p.url().endsWith('/api/me/profile/photo'))).toBe(true);
});

test('the member directory shows profiles with socials and opt-in phone', async ({page}) => {
  await mock(page, []);
  await page.goto('/');
  await page.getByRole('button', {name: 'Me', exact: true}).click();
  await page.getByRole('button', {name: 'Member directory'}).click();
  await expect(page.getByRole('heading', {name: 'Members', level: 1})).toBeVisible();
  await expect(page.getByText('3 active members')).toBeVisible();

  const list = page.locator('.member-list > li');
  await expect(list).toHaveCount(3);
  await expect(list.first()).toContainText('CC 25 · MSF');
  await page.getByRole('button', {name: 'CC 26', exact: true}).click();
  await expect(list).toHaveCount(2);
  await page.getByPlaceholder('Search by name or major').fill('bio');
  await expect(list).toHaveCount(1);
  await expect(list.first()).toContainText('Caleb Ricks');
  await page.getByRole('button', {name: 'All', exact: true}).click();
  await page.getByPlaceholder('Search by name or major').fill('');
  await page.screenshot({path: `test-results/directory-${test.info().project.name}.png`, fullPage: true});

  await page.getByRole('button', {name: /Aaron Strittmatter/}).click();
  const card = page.getByRole('region', {name: 'Aaron Strittmatter'});
  await expect(card).toContainText('CC 25 · MSF');
  await expect(card.getByRole('listitem').filter({hasText: 'Graduation'})).toContainText('May 2027');
  await expect(card.getByRole('listitem').filter({hasText: 'Birthday'})).toContainText('July 4');
  await expect(card.getByRole('link', {name: /\(940\) 555-1555/})).toHaveAttribute('href', 'tel:+19405551555');
  await expect(card.getByRole('link', {name: /Instagram/})).toHaveAttribute('href', 'https://www.instagram.com/aaron.s');
  await expect(card.getByRole('link', {name: /LinkedIn/})).toHaveAttribute('href', 'https://www.linkedin.com/in/aaron-strittmatter');
  await expect(card.getByRole('link', {name: /Instagram/})).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(card.getByRole('listitem').filter({hasText: 'Email'})).toHaveCount(0);
  await page.screenshot({path: `test-results/member-profile-${test.info().project.name}.png`, fullPage: true});

  await page.getByRole('button', {name: 'All members'}).click();
  await page.getByRole('button', {name: /Ben Hardy/}).click();
  const benCard = page.getByRole('region', {name: 'Ben Hardy'});
  await expect(benCard.getByRole('listitem').filter({hasText: 'Phone'})).toContainText('Not added');
  await expect(benCard).toContainText('Officer');
});
