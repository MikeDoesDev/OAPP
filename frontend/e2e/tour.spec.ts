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
  await nav('Events');
  await shot('events');
  await page.getByRole('link',{name:'My attendance'}).last().click();
  await shot('attendance');
  await nav('My Group');
  await shot('group');
  await page.getByRole('link',{name:'Leadership Portal'}).click();
  await shot('leadership');
  await nav('Me');
  await shot('me');
  await page.getByRole('link',{name:'Member directory'}).click();
  await shot('members');
  await page.getByRole('link', {name: /Ben Hardy/}).click();
  await shot('member-profile');
  await nav('Officer Portal');
  await shot('officer-events');
  for (const tab of ['Member points', 'Roster', 'Absences', 'Requests']) {
    await page.getByRole('link',{name:new RegExp(`^${tab}`)}).first().click();
    await shot(`officer-${tab.toLowerCase().replace(' ', '-')}`);
  }
});
