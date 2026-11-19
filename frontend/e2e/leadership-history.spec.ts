import {expect, test} from '@playwright/test';

test('leadership history and opt-in group totals use separate views', async ({page}) => {
  await page.route('**/api/**', route => {
    const p = new URL(route.request().url()).pathname;
    const data = p === '/api/me' ? {id: 'a', displayName: 'Alex', role: 'member'} :
      p === '/api/semesters' ? [{id: 's', name: 'Fall'}] :
      p.endsWith('/access') ? {manager: true} :
      p === '/api/group/s' ? {assigned: true, memberId: 'a', group: {id: 'g', name: 'Alpha'}, members: [], goals: [], feed: []} :
      p.endsWith('/my-group') ? {assigned: true, memberId: 'a', group: {name: 'Alpha'}, members: [], goals: [], updates: []} :
      p.endsWith('/group-progress') ? {visible: true, members: [{id: 'a', display_name: 'Alex', service: 4, brotherhood: 2, leadership: 1}]} :
      p.endsWith('/results') ? [{id: 'c', title: 'Fall running', ends_on: '2026-10-01', standings: [{name: 'Alpha', score: 75, completed: 3, participants: 4}]}] :
      p.endsWith('/audit') ? [{id: 'h', action: 'publish', actor_name: 'Lee', subject_name: 'Fall running', detail: null, created_at: new Date().toISOString()}] : [];
    return route.fulfill({json: data});
  });
  await page.goto('/group');
  await expect(page.getByRole('region', {name: 'Group category progress'})).toContainText('Service 4/6');
  await expect(page.getByRole('heading', {name: 'Leadership activity'})).toHaveCount(0);
  await page.getByRole('link', {name: 'Challenges', exact: true}).click();
  await page.getByRole('button', {name: 'Show results history'}).click();
  await expect(page.getByRole('region', {name: 'Challenge history'})).toContainText('75%');
  await page.getByRole('link', {name: 'Leadership Portal', exact: true}).click();
  await expect(page.getByRole('region', {name: 'Leadership activity'})).toContainText('Published a challenge');
  await expect(page.getByRole('button', {name: 'Older activity'})).toBeDisabled();
});

test('group totals stay absent when sharing is disabled', async ({page}) => {
  await page.route('**/api/**', route => {
    const p = new URL(route.request().url()).pathname;
    return route.fulfill({json: p === '/api/me' ? {id: 'a', displayName: 'Alex', role: 'member'} : p === '/api/semesters' ? [{id: 's', name: 'Fall'}] : p.endsWith('/my-group') || p === '/api/group/s' ? {assigned: false, memberId: 'a'} : p.endsWith('/group-progress') ? {visible: false, members: []} : []});
  });
  await page.goto('/group');
  await expect(page.getByRole('heading', {name: 'Join a leadership group'})).toBeVisible();
  await expect(page.getByRole('region', {name: 'Group category progress'})).toHaveCount(0);
});
