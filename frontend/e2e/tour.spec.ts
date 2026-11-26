import {test} from '@playwright/test';
import {mockApi} from './support/demo';

// Visual tour: screenshots every screen with realistic demo data, for design review.
// Skipped in normal runs. Run with:  TOUR=1 TOUR_OUT=<folder> npx playwright test e2e/tour.spec.ts
test.skip(!process.env.TOUR, 'visual tour runs only with TOUR=1');

const theme = process.env.TOUR_THEME === 'dark' ? 'dark' : 'light';

test('visual tour', async ({page}) => {
  test.setTimeout(120000);
  const out = process.env.TOUR_OUT ?? 'tour';
  const project = test.info().project.name;
  let n = 0;
  const shot = async (name: string) => {
    await page.waitForTimeout(300);
    await page.screenshot({path: `${out}/${project}-${theme}-${String(++n).padStart(2, '0')}-${name}.png`, fullPage: true});
  };
  const nav = (name: string) => page.getByRole('link', {name, exact: true}).first().click();
  await page.addInitScript(t => { try { localStorage.setItem('theme', t); localStorage.setItem('install-hint-dismissed', '1'); } catch { /* ignore */ } }, theme);

  await mockApi(page, {signedIn: false});
  await page.goto('/');
  await shot('sign-in');
  await page.unroute('**/api/**');
  await mockApi(page);
  await page.goto('/');
  await page.getByRole('heading', {level: 1}).first().waitFor();
  await shot('progress');
  await page.goto('/check-in/demo');
  await page.getByRole('heading', {name: 'Ring Dunk Support'}).waitFor();
  await shot('check-in');
  await page.getByLabel('Event password').fill('demo');
  await page.emulateMedia({reducedMotion: 'reduce'});
  await page.getByRole('button', {name: 'Confirm my attendance'}).click();
  await shot('check-in-done');
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.goto('/progress');
  await nav('Events');
  await shot('events');
  await page.getByRole('radio', {name: 'Calendar'}).click();
  await shot('events-calendar');
  await page.goto('/events/u1');
  await page.getByRole('heading', {name: 'Firesides', level: 1}).waitFor();
  await shot('event-detail');
  await page.goto('/events/u3');
  await page.getByRole('heading', {name: 'Semi Formal', level: 1}).waitFor();
  await shot('event-restricted');
  await page.goto('/attendance');
  await page.getByRole('heading', {name: 'My attendance', level: 1}).waitFor();
  await shot('attendance');
  await nav('My Group');
  await shot('group');
  await page.getByRole('link', {name: 'Activity', exact: true}).click();
  await shot('group-activity');
  await page.getByRole('link', {name: 'Challenges', exact: true}).click();
  await shot('group-challenges');
  await page.getByRole('link', {name: 'Goals', exact: true}).click();
  await page.getByRole('link',{name:'Leadership Portal'}).click();
  await shot('leadership');
  await nav('Me');
  await shot('me');
  await page.getByRole('main').getByRole('link',{name:/^People/}).click();
  await shot('members');
  await page.getByRole('link', {name: /Ben Hardy/}).click();
  await shot('member-profile');
  for (const [path, name] of [['/more', 'more'], ['/more/bulletin', 'bulletin'], ['/more/polls', 'polls'], ['/more/docs', 'documents'], ['/notifications', 'notifications']]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await shot(name);
  }
  await page.goto('/officer');
  await page.getByRole('heading', {name: 'Officer Portal', level: 1}).waitFor();
  await page.waitForLoadState('networkidle');
  await shot('officer-overview');
  for (const screen of ['events', 'members', 'requests', 'absences', 'roster', 'roles', 'semester', 'settings', 'audit']) {
    await page.goto('/officer/' + screen);
    await page.waitForLoadState('networkidle');
    await shot('officer-' + screen);
  }
  await page.goto('/officer/events/e3');
  await page.getByRole('button', {name: 'See who qualifies'}).click();
  await page.waitForLoadState('networkidle');
  await shot('officer-event-requirement');
  await page.goto('/officer/events/e2');
  await page.getByRole('heading', {name: 'Chapter Meeting', level: 1}).waitFor();
  await shot('officer-event');
  await page.goto('/officer/members/x0');
  await page.getByRole('heading', {name: 'Ben Hardy', level: 1}).waitFor();
  await shot('officer-member');
});
