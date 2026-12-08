import {expect, test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const theme of ['light', 'dark']) test(`new feature screens are accessible in ${theme}`, async ({page}) => {
  test.setTimeout(120000);
  await page.addInitScript(t => localStorage.setItem('theme', t), theme);
  await page.route('**/api/**', route => {
    const p = new URL(route.request().url()).pathname;
    const json = p === '/api/me' ? {id: 'a', displayName: 'Alex Officer', role: 'officer'} :
      p === '/api/semesters' ? [{id: 's', name: 'Fall 2026', starts_on: '2026-08-01', ends_on: '2026-12-31'}] :
      p === '/api/officer/dashboard' ? {atRisk: [{id: 'b', display_name: 'Blake', unexcused: 1}], pendingAbsences: 2, pendingRequests: 1, pendingJoins: 0, upcoming: [{id: 'e', title: 'Chapter meeting', opens_at: '2026-12-01T00:00:00Z', location: 'MSC'}], lastEvent: null} :
      p === '/api/officer/roles' ? [{id: 'a', display_name: 'Alex Officer', role: 'officer', active: true, leadership: true}, {id: 'b', display_name: 'Blake', role: 'member', active: true, leadership: false}] :
      p === '/api/officer/storage' ? {databaseBytes: 104857600, limitBytes: 1073741824, percentUsed: 10, photoBytes: 52428800, retentionDays: 0, photos: {Proof: {count: 10, bytes: 52428800}}} :
      p === '/api/officer/audit' ? {rows: [{source: 'general', id: '1', action: 'OFFICER_GRANTED', detail: 'Officer access granted.', member_name: 'Blake', officer_name: 'Alex', created_at: '2026-11-15T20:00:00Z'}], total: 1, page: 0, size: 25, actions: ['OFFICER_GRANTED']} :
      p === '/api/community/summary' ? {officer: true, memberId: 'a', unread: 0, defaultAnonymous: false, defaultThreshold: 67} :
      p === '/api/community/posts' ? [{id:'p', title:'Chapter update', body:'Our next service day is Saturday. Meet at the MSC.', author:'Lee', pinned:true, unread:true, created_at:'2026-11-15T18:00:00Z', reactions:[], replies:[{id:'r',author:'Blake',author_id:'b',body:'See you there!',created_at:'2026-11-15T18:05:00Z'}]}] :
      p === '/api/community/polls' ? [{id:'q',question:'Which service day works best?',status:'open',anonymous:true,hide_until_close:true,resultsVisible:false,voted:false,threshold:null,opens_at:'2026-11-15T18:00:00Z',closes_at:'2026-11-20T18:00:00Z',options:[{id:'one',label:'Saturday'},{id:'two',label:'Sunday'}]}] :
      p === '/api/community/documents' ? [{id:'d',title:'Constitution',category:'Organization',url:'https://example.org/constitution'}] :
      p === '/api/me/notifications' ? {items: [{key: 'event:e', type: 'MANDATORY_EVENT', title: 'Chapter meeting', href: '/events/e', occurredAt: '2026-12-01T00:00:00Z', read: false}], unreadCount: 1} : [];
    return route.fulfill({json});
  });
  for (const path of ['/officer/dashboard', '/officer/roles', '/officer/audit', '/more', '/more/bulletin', '/more/polls', '/more/docs', '/notifications']) {
    await page.goto(path);
    await expect(page.getByRole('heading', {level: 1})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'Page not found'})).toHaveCount(0);
    await expect(page.getByRole('heading', {name: 'Something went wrong'})).toHaveCount(0);
    if (path === '/officer/dashboard') await expect(page.getByRole('heading', {name: 'Decisions waiting'})).toBeVisible();
    await expect(page.locator('[aria-label="Loading audit history"]')).toHaveCount(0);
    const scan = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(scan.violations, `${path}: ${JSON.stringify(scan.violations.map(v => ({id:v.id, nodes:v.nodes.map(n=>n.target)})))}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), path + ' horizontal overflow').toBe(true);
    if (process.env.TOUR_OUT) await page.screenshot({path: `${process.env.TOUR_OUT}/${test.info().project.name}-${theme}-${path.replaceAll('/', '-')}.png`, fullPage: true});
    const create = path === '/more/bulletin' ? 'New post' : path === '/more/polls' ? 'New poll' : path === '/more/docs' ? 'Add document link' : null;
    if (create) {
      await page.getByRole('button', {name:create, exact:true}).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('dialog').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
      expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
      await page.keyboard.press('Escape');
    }
  }
});

// T15: every recap card and the share card, in both themes. TOUR_OUT=<dir> also saves a screenshot of each.
for (const theme of ['light', 'dark']) test(`semester recap cards are accessible in ${theme}`, async ({page}) => {
  const {expectCardShown, mockRecap} = await import('./support/recap');
  await mockRecap(page, {theme});
  await page.goto('/recap');
  const slides = page.locator('[aria-roledescription="slide"]');
  await expect(slides.first()).toContainText('you showed up');
  const count = await slides.count();
  for (let i = 0; i < count; i++) {
    await page.getByRole('button', {name: new RegExp(`^Card ${i + 1}:`)}).click();
    await expectCardShown(page, i);
    await slides.nth(i).evaluate((el) => Promise.all(el.getAnimations({subtree: true}).map((a) => a.finished)));
    if (i === count - 1) await expect(page.getByRole('img', {name: /One Army/})).toBeVisible();
    const scan = await new AxeBuilder({page}).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(scan.violations, `card ${i + 1}: ${JSON.stringify(scan.violations.map(v => ({id: v.id, nodes: v.nodes.map(n => n.target)})))}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `card ${i + 1} horizontal overflow`).toBe(true);
    if (process.env.TOUR_OUT) await page.locator('.recap-story').screenshot({style: '.tabbar,.topbar,.sidebar{visibility:hidden}', path: `${process.env.TOUR_OUT}/recap-${test.info().project.name}-${theme}-${i + 1}.png`});
  }
});
