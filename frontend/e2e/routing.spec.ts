import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';

test('every screen has its own address, and Back stays inside the app', async ({page}) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/progress$/);
  await expect(page.getByRole('heading', {name: 'Keep showing up, Alex.'})).toBeVisible();

  await page.getByRole('link', {name: 'Events', exact: true}).first().click();
  await expect(page).toHaveURL(/\/events(\/calendar\?mode=week)?$/);
  await expect(page.getByRole('heading', {name: 'Events', level: 1})).toBeVisible();

  await page.getByRole('link', {name: 'My Group', exact: true}).first().click();
  await expect(page).toHaveURL(/\/group$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/events(\/calendar\?mode=week)?$/);
  await expect(page.getByRole('heading', {name: 'Events', level: 1})).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/progress$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/events(\/calendar\?mode=week)?$/);
});

test('deep links open the right screen after a reload', async ({page}) => {
  await mockApi(page);
  await page.goto('/officer/members');
  await expect(page.getByRole('heading', {name: 'Member points'})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Member points'})).toHaveAttribute('aria-current', 'page');

  await page.goto('/members/x0');
  await expect(page.getByRole('region', {name: 'Ben Hardy'})).toBeVisible();
  await page.getByRole('link', {name: 'All members'}).click();
  await expect(page).toHaveURL(/\/members$/);

  await page.goto('/group/portal');
  await expect(page.getByRole('heading', {name: 'Leadership Portal'})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', {name: 'Leadership Portal'})).toBeVisible();
});

test('navigation highlights the current section', async ({page}) => {
  const mobile = test.info().project.name === 'mobile';
  await mockApi(page);
  await page.goto('/attendance');
  const nav = page.getByRole('navigation', {name: mobile ? 'App sections' : 'Main navigation'});
  // On phones My attendance lives under the Events tab.
  await expect(nav.getByRole('link', {name: mobile ? 'Events' : 'My attendance'})).toHaveAttribute('aria-current', 'page');
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
});

test('members cannot open officer screens by address', async ({page}) => {
  await mockApi(page, {role: 'member'});
  await page.goto('/officer/roster');
  await expect(page.getByRole('heading', {name: 'Page not found'})).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Officer Portal'})).toHaveCount(0);
  await page.getByRole('link', {name: 'Go to my progress'}).click();
  await expect(page).toHaveURL(/\/progress$/);
});

test('an unknown address shows a way back', async ({page}) => {
  await mockApi(page);
  await page.goto('/events-typo');
  await expect(page.getByRole('heading', {name: 'Page not found'})).toBeVisible();
});

test('signing in returns to the screen that was asked for', async ({page}) => {
  await mockApi(page, {signedIn: false});
  await page.goto('/officer/requests');
  await expect(page.getByRole('link', {name: /Continue with Google/})).toHaveAttribute('href', '/sign-in?next=%2Fofficer%2Frequests');
  await page.goto('/');
  await expect(page.getByRole('link', {name: /Continue with Google/})).toHaveAttribute('href', '/sign-in');
});

test('the chosen semester survives a reload', async ({page}) => {
  await mockApi(page, {overrides: {'/api/semesters': [{id: 's', name: 'Fall 2026'}, {id: 'old', name: 'Spring 2026'}]}});
  await page.goto('/progress');
  await page.getByLabel('Semester').selectOption('old');
  await page.reload();
  await expect(page.getByLabel('Semester')).toHaveValue('old');
});
