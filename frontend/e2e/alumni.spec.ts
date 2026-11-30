import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const people = [
  {id: 's', display_name: 'Sam Senior', role: 'member', alumnus: true, employer: 'ExxonMobil', job_title: 'Reservoir engineer', industry: 'Energy: oil and gas',
    metro_id: 'houston', metro_name: 'Houston', metro_state: 'TX', mentoring: true, career_questions: false, has_photo: false, cc_year: 22, grad_month: 5, grad_year: 2026},
  {id: 'c', display_name: 'Cy Current', role: 'member', alumnus: false, major: 'Finance', has_photo: false, cc_year: 27, grad_month: 5, grad_year: 2028},
];
const map = [
  {id: 'houston', name: 'Houston', state: 'TX', lat: 29.76, lon: -95.37, people: 1,
    members: [{id: 's', display_name: 'Sam Senior', employer: 'ExxonMobil', job_title: 'Reservoir engineer', industry: 'Energy: oil and gas'}]},
  {id: 'denver', name: 'Denver', state: 'CO', lat: 39.74, lon: -104.99, people: 1,
    members: [{id: 'd', display_name: 'Dana West', employer: 'Lockheed', job_title: 'Analyst', industry: 'Aerospace and defense'}]},
];
const alumnusMe = {id: 's', displayName: 'Sam Senior', role: 'member', alumnus: true, responsibilities: []};

test('alumni get People and Me only, and member screens explain why', async ({page, isMobile}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/me': alumnusMe, '/api/members': people}});
  await page.goto('/');
  await expect(page).toHaveURL(/\/members$/);
  if (isMobile) await expect(page.locator('.tabbar').getByRole('link')).toHaveText(['People', 'Me']);
  await page.goto('/progress');
  await expect(page.getByRole('heading', {name: 'For current members'})).toBeVisible();
  await page.goto('/me');
  await expect(page.getByRole('link', {name: /My attendance/})).toHaveCount(0);
  await expect(page.getByRole('link', {name: /Resources/})).toHaveCount(0);
  await expect(page.getByRole('region', {name: 'Work and how to reach you'})).toBeVisible();
});

test('the directory marks alumni and filters by who, industry and mentoring', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/members': people}});
  await page.goto('/members');
  const list = page.locator('.member-list');
  await expect(list.getByText('Alumnus · Reservoir engineer, ExxonMobil · Houston')).toBeVisible();
  await page.getByLabel('Who').selectOption('alumni');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await page.getByLabel('Who').selectOption('all');
  await page.getByLabel('Open to mentoring or career questions').check();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', {name: 'Clear filters'}).click();
  await page.getByRole('searchbox').fill('exxon');
  await expect(list.getByRole('listitem')).toHaveCount(1);
});

test('the alumni map shows cities, and choosing one lists its people', async ({page}) => {
  await mockApi(page, {role: 'member', overrides: {'/api/members': people, '/api/alumni/map': map}});
  await page.goto('/members');
  await page.getByRole('radio', {name: 'Alumni map'}).click();
  await expect(page).toHaveURL(/\?view=map$/);
  const svg = page.getByRole('group', {name: /Shared work locations: 2 people in 2 cities/});
  await expect(svg).toBeVisible();
  await svg.getByRole('button', {name: 'Houston, TX: 1 person'}).click();
  await expect(page.getByRole('heading', {name: 'Houston, TX'})).toBeVisible();
  await expect(page.getByRole('link', {name: /Sam Senior/})).toBeVisible();
  // Keyboard works too, and the list alternative is always there.
  await svg.getByRole('button', {name: 'Denver, CO: 1 person'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', {name: 'Denver, CO'})).toBeVisible();
  await expect(page.getByText('All cities as a list')).toBeVisible();
  // Industry filter narrows the map.
  await page.getByLabel('Industry').selectOption('Energy: oil and gas');
  await expect(page.getByRole('group', {name: /1 person in 1 city/})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', {name: 'Alumni map'})).toBeChecked();
  await expectNoSidewaysScroll(page);
});

test('members save their work details with contact email shown by default', async ({page}) => {
  let body: unknown = null;
  await mockApi(page, {role: 'member', onWrite: (path, b) => { if (path === '/api/me/work') body = b; return undefined; }});
  await page.goto('/me');
  // Folded for current members (mobile-ux-plan item 11); alumni see it open.
  await page.getByRole('region', {name: 'Work and how to reach you'}).locator('summary').click();
  const form = page.getByRole('form', {name: 'Work and contact'});
  await form.getByLabel('Employer (optional)').fill('ExxonMobil');
  await form.getByLabel('Work city (optional)').selectOption('houston');
  await form.getByLabel('Contact email (optional)').fill('sam@example.com');
  await expect(form.getByLabel('Show my contact email to members and alumni')).toBeChecked();
  await form.getByLabel('Open to mentoring').check();
  await form.getByRole('button', {name: 'Save work details'}).click();
  await expect.poll(() => body).toEqual({employer: 'ExxonMobil', jobTitle: null, industry: null, metroId: 'houston', contactEmail: 'sam@example.com',
    contactEmailVisible: true, mentoring: true, careerQuestions: false});
});

test('officers confirm graduates as alumni in one step', async ({page}) => {
  let body: unknown = null;
  await mockApi(page, {
    role: 'officer',
    overrides: {'/api/officer/graduates': [
      {id: 's', display_name: 'Sam Senior', grad_month: 5, grad_year: 2026, role: 'member', has_position: false},
      {id: 'o', display_name: 'Olivia Officer', grad_month: 5, grad_year: 2026, role: 'officer', has_position: true},
    ]},
    onWrite: (path, b) => { if (path === '/api/officer/graduates') { body = b; return {graduated: 1}; } return undefined; },
  });
  await page.goto('/officer/roster');
  const section = page.getByRole('region', {name: 'Graduates'});
  await expect(section.getByText('hand over their positions first')).toBeVisible();
  await section.getByRole('button', {name: 'Select all 1'}).click();
  await section.getByRole('button', {name: 'Make 1 alumni'}).click();
  await page.getByRole('dialog', {name: 'Make 1 member alumni?'}).getByRole('button', {name: 'Make alumni'}).click();
  await expect.poll(() => body).toEqual({memberIds: ['s']});
  await expect(page.getByText('1 member is now alumni')).toBeVisible();
});
