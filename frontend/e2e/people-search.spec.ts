import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const people = [
  {id: 'a', display_name: 'Ana Ruiz', role: 'officer', positions: 'President, Admin', major: 'Mechanical Engineering', cc_year: 26, grad_month: 5, grad_year: 2027, has_photo: false},
  {id: 'b', display_name: 'Ben Hardy', role: 'member', positions: null, major: 'Finance', cc_year: 27, grad_month: 5, grad_year: 2028, has_photo: false},
  {id: 'c', display_name: 'Cal Ortiz', role: 'officer', positions: 'Service', major: 'Finance', cc_year: 27, grad_month: 12, grad_year: 2027, has_photo: false},
  {id: 'd', display_name: 'Dev Patel', role: 'member', positions: null, major: 'Computer Engineering', cc_year: 28, grad_month: 5, grad_year: 2029, has_photo: false},
];

test('people can be found by position, major and name', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/members': people}});
  await page.goto('/members');
  const list = page.locator('.member-list');
  await expect(list.getByRole('listitem')).toHaveCount(4);

  await page.getByLabel('Position').selectOption('Service');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Cal Ortiz');
  await expect(page.getByRole('status')).toContainText('1 person match');

  await page.getByLabel('Position').selectOption('any');
  await expect(list.getByRole('listitem')).toHaveCount(2);

  await page.getByLabel('Position').selectOption('');
  await page.getByLabel('Major').selectOption('Finance');
  await expect(list.getByRole('listitem')).toHaveCount(2);

  await page.getByRole('button', {name: 'Clear filters'}).click();
  await page.getByRole('searchbox').fill('president');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('Ana Ruiz');

  await page.getByRole('searchbox').fill('nobody here');
  await expect(page.getByRole('heading', {name: 'No members match'})).toBeVisible();
  await expectNoSidewaysScroll(page);
});
