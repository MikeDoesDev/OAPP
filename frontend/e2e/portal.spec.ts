import {test,expect,type Page} from '@playwright/test';
async function fixture(page:Page,role='member'){
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const value=path==='/api/me'?{id:'m',displayName:'Alex Member',role}:path==='/api/semesters'?[{id:'s',name:'Fall 2026'}]:path==='/api/me/progress'?{categories:{Service:{earned:4,required:6,remaining:2},Brotherhood:{earned:3,required:3,remaining:0},Leadership:{earned:2,required:4,remaining:2}},eligibility:'POLICY_NOT_CONFIGURED'}:path==='/api/csrf'?{headerName:'X-CSRF-TOKEN',token:'test-token'}:(path==='/api/me/attendance'||path==='/api/me/changes'||path==='/api/officer/members'||path==='/api/officer/roster')?[]:path==='/api/officer/events'?(route.request().method()==='POST'?{id:'new-event',token:'new-token'}:[]):path==='/api/check-ins/test-token'?(route.request().method()==='POST'?{status:'ACCEPTED'}:{id:'e',title:'Service workday',category:'Service',points:2,closes_at:'2030-12-01T20:00:00Z',closed:false}):{};
  if(path.endsWith('/qr'))return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"/>'});
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(value)});
 });
}
test('member progress is readable and has no officer controls',async({page})=>{
 await fixture(page);await page.goto('/');
 await expect(page.getByRole('heading',{name:'Keep showing up, Alex.'})).toBeVisible();
 await expect(page.getByText('2 more points needed')).toHaveCount(2);
 await expect(page.getByRole('link',{name:'Officer Portal'})).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`test-results/progress-${test.info().project.name}.png`,fullPage:true});
 // Phones reach attendance history from the Events tab; desktop keeps it in the sidebar.
 if(test.info().project.name==='mobile')await page.getByRole('link',{name:'Events',exact:true}).click();
 await page.getByRole('link',{name:'My attendance'}).first().click();
 await expect(page.getByRole('heading',{name:'Your first event starts here'})).toBeVisible();
});
test('QR landing confirms server acceptance exactly once',async({page})=>{
 await fixture(page);await page.goto('/check-in/test-token');
 await expect(page.getByRole('heading',{name:'Service workday'})).toBeVisible();
 await page.getByRole('button',{name:'Confirm my attendance'}).click();
 await expect(page.getByText('You’re checked in. Your points have been recorded.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Confirm my attendance'})).toHaveCount(0);
});
test('officer can create an event and receive a QR',async({page})=>{
 await fixture(page,'officer');await page.goto('/');
 await page.getByRole('link',{name:'Officer Portal'}).click();
 await page.getByRole('navigation',{name:'Officer sections'}).getByRole('link',{name:'Events'}).click();
 await page.getByRole('button',{name:'Create event',exact:true}).click();
 await page.getByLabel('Event name').fill('Service workday');
 await page.getByLabel('Check-in opens').fill('2026-12-01T12:00');
 await page.getByLabel('Check-in closes').fill('2026-12-01T14:00');
 await page.getByRole('button',{name:'Create event and QR'}).click();
 await expect(page.getByRole('heading',{name:'Your event is ready'})).toBeVisible();
 await expect(page.getByRole('img',{name:'Event check-in QR code'})).toBeVisible();
 // The QR is fetched by event id; the check-in token never appears in the image address.
 await expect(page.getByRole('img',{name:'Event check-in QR code'})).toHaveAttribute('src',/^\/api\/officer\/events\/[^/]+\/qr$/);
 await expect(page.getByRole('link',{name:'Download QR code'})).toHaveAttribute('download','service-workday-check-in.png');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('signed-out check-in preserves destination in sign-in link',async({page})=>{
 await page.route('**/api/**',r=>r.fulfill({status:401,contentType:'application/json',body:'{"message":"Sign in"}'}));
 await page.goto('/check-in/test-token');
 await expect(page.getByRole('link',{name:'Continue with Google'})).toHaveAttribute('href','/sign-in?next=%2Fcheck-in%2Ftest-token');
});
test('theme preference persists after reload',async({page})=>{
 // Desktop uses the header toggle; phones use Me > Appearance (the header toggle moves there).
 const mobile=test.info().project.name==='mobile';
 const choose=async(theme:'Dark'|'Light')=>{if(mobile){await page.getByRole('link',{name:'Me',exact:true}).click();await page.getByRole('region',{name:'Settings'}).locator('summary').click();await page.getByRole('radio',{name:theme}).click()}else{await page.getByRole('button',{name:theme+' mode',exact:true}).click()}};
 await fixture(page);await page.goto('/');await choose('Dark');
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');await page.reload();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await choose('Light');await expect(page.locator('html')).toHaveAttribute('data-theme','light');
});
test('check-in celebration respects reduced motion',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await fixture(page);await page.goto('/check-in/test-token');
 await page.getByRole('button',{name:'Confirm my attendance'}).click();await expect(page.getByRole("status").filter({hasText:"Your points have been recorded."})).toBeVisible();
 await expect(page.locator('.confetti')).toHaveCount(0);
});
