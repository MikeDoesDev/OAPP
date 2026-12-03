import {test, expect} from '@playwright/test';
import {mockApi} from './support/demo';
import {expectNoSidewaysScroll} from './support/layout';

const standing = (earned: number, required: number) => ({earned, required, remaining: Math.max(0, required - earned)});
const card = (id: string, name: string) => ({id, display_name: name, has_photo: false, cc_year: 29, checkIns: 3, lastCheckIn: '2026-11-20T18:00:00Z',
  categories: {Service: standing(2, 6), Brotherhood: standing(1, 3), Leadership: standing(0, 4)}});

test('a Class Candidate Advisor sees only their members, from Me', async ({page}) => {
  await mockApi(page, {
    role: 'member',
    overrides: {
      '/api/me': {id: 'm', displayName: 'Cole Advisor', role: 'member', responsibilities: ['cca']},
      '/api/me/workspace': {roles: [{role: 'cca', title: 'Class Candidate Advisor', ends_on: '2027-05-31', grants: ['See their assigned members']}],
        myMembers: [card('c1', 'Cam Candidate')], gd: false},
    },
  });
  await page.goto('/me');
  await page.getByRole('link', {name: /Your responsibilities/}).click();
  await expect(page.getByRole('heading', {name: 'Your responsibilities', level: 1})).toBeVisible();
  await expect(page.getByText('Class Candidate Advisor')).toBeVisible();
  await expect(page.getByText('until May 31, 2027')).toBeVisible();
  const members = page.getByRole('region', {name: 'Your members'});
  await expect(members.getByText('Cam Candidate')).toBeVisible();
  await expect(members.getByText(/Service 2\/6 · Brotherhood 1\/3 · Leadership 0\/4 · 3 check-ins/)).toBeVisible();
  await expect(page.getByRole('region', {name: 'Class Candidate Advisors'})).toHaveCount(0); // that's the Head CCA's
  await expect(page.getByRole('link', {name: 'Officer Portal'})).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('the Head CCA appoints an advisor and assigns a member', async ({page}) => {
  const writes: Array<{path: string; body: unknown}> = [];
  await mockApi(page, {
    role: 'member',
    overrides: {
      '/api/me': {id: 'h', displayName: 'Hana Head', role: 'member', responsibilities: ['head_cca']},
      '/api/me/workspace': {roles: [{role: 'head_cca', title: 'Head Class Candidate Advisor', ends_on: '2027-05-31', grants: ['Appoint advisors']}],
        myMembers: [], advisors: [{member_id: 'a1', display_name: 'Cole Advisor', members: [card('c1', 'Cam Candidate')]}], gd: false},
      '/api/members': [{id: 'a1', display_name: 'Cole Advisor', role: 'member'}, {id: 'c1', display_name: 'Cam Candidate', role: 'member'},
        {id: 'n1', display_name: 'Nia New', role: 'member'}],
    },
    onWrite: (path, body) => { writes.push({path, body}); return undefined; },
  });
  await page.goto('/me/responsibilities');
  await expect(page.getByRole('region', {name: 'Class Candidate Advisors'}).locator('strong', {hasText: 'Cam Candidate'})).toBeVisible();

  const appoint = page.getByRole('region', {name: 'Appoint an advisor'});
  await expect(appoint.getByText(/Nothing else/)).toBeVisible();
  await appoint.getByLabel('Member').selectOption('n1');
  await appoint.getByRole('button', {name: 'Appoint advisor'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/workspace/advisors')?.body).toEqual({memberId: 'n1', role: 'cca', hold: true});

  const assign = page.getByRole('region', {name: 'Assign a member'});
  await assign.getByLabel('Member').selectOption('n1');
  await assign.getByLabel('Advisor').selectOption('a1');
  await assign.getByRole('button', {name: 'Assign'}).click();
  await expect.poll(() => writes.find((w) => w.path === '/api/workspace/assignments')?.body).toEqual({memberId: 'n1', ccaId: 'a1'});
});

test('an Admin sees what a role grants before giving it', async ({page}) => {
  let body: unknown = null;
  await mockApi(page, {
    role: 'officer',
    overrides: {
      '/api/officer/responsibilities': {
        holders: [{member_id: 'g1', display_name: 'Gus GD', role: 'gd_logistics', title: 'GD Logistics', ends_on: '2027-05-31', expired: false, granted_by_name: 'Ada Admin'}],
        roles: {
          head_cca: {title: 'Head Class Candidate Advisor', grants: ['Appoint and remove Class Candidate Advisors'], notGranted: 'No Officer Portal'},
          cca: {title: 'Class Candidate Advisor', grants: ['See their assigned members’ names, photos and class'], notGranted: 'No Officer Portal'},
          gd_marketing: {title: 'GD Marketing', grants: ['Record Gladiator Dash calls'], notGranted: 'No Officer Portal'},
          gd_logistics: {title: 'GD Logistics', grants: ['Record Gladiator Dash calls'], notGranted: 'No Officer Portal'},
        },
      },
      '/api/members': [{id: 'n1', display_name: 'Nia New', role: 'member'}],
    },
    onWrite: (path, b) => { if (path === '/api/officer/responsibilities') body = b; return undefined; },
  });
  await page.goto('/officer/roles');
  const form = page.getByRole('form', {name: 'Give a responsibility'});
  await expect(page.getByRole('table', {name: 'Who holds a responsibility'}).getByText('GD Logistics', {exact: true})).toBeVisible();
  await form.getByLabel('Role', {exact: true}).selectOption('cca');
  await expect(form.getByRole('note', {name: 'What this role gives'})).toContainText('Class Candidate Advisor can:');
  await expect(form.getByRole('note', {name: 'What this role gives'})).toContainText('Not included: No Officer Portal');
  await form.getByLabel('Member').selectOption('n1');
  await form.getByRole('button', {name: 'Give role'}).click();
  await expect.poll(() => body).toEqual({memberId: 'n1', role: 'cca', hold: true, endsOn: null});
});
