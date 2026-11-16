import {test,expect,type Page} from '@playwright/test';
const event={id:'e',semester_id:'s',title:'Service workday',category:'Service',points:2,opens_at:'2026-01-01T12:00:00Z',closes_at:'2030-12-01T20:00:00Z',closed:false,password_required:true,attendee_count:0};
const member={id:'m',display_name:'Alex Member',email:'alex@example.com',active:true,service:2,brotherhood:0,leadership:0};
const progress={categories:{Service:{earned:2,required:6,remaining:4},Brotherhood:{earned:0,required:3,remaining:3},Leadership:{earned:0,required:4,remaining:4}}};
async function fixture(page:Page,role='officer'){
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  let data:unknown={};
  if(path==='/api/me')data={id:'m',displayName:'Alex Member',role};
  else if(path==='/api/semesters')data=[{id:'s',name:'Fall 2026'}];
  else if(path==='/api/me/progress')data=progress;
  else if(path==='/api/csrf')data={headerName:'X-CSRF-TOKEN',token:'test-token'};
  else if(path==='/api/officer/events')data=[event];
  else if(path==='/api/officer/roster')data=[member];
  else if(path==='/api/officer/members')data=[member];
  else if(path==='/api/officer/members/m')data={member,progress,attendance:[],changes:[]};
  else if(path==='/api/officer/events/e/attendance')data={event,attendance:[],validCount:0};
  else if(path==='/api/check-ins/test-token')data=event;
  else if(path==='/api/me/attendance'||path==='/api/me/changes')data=[];
  return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
 });
}
test('protected check-in sends password and rejects wrong password before credit',async({page})=>{
 await fixture(page,'member');
 let received='';
 await page.route('**/api/check-ins/test-token',route=>{
  if(route.request().method()==='GET')return route.fulfill({json:event});
  received=route.request().postDataJSON().password;
  return route.fulfill({status:received==='correct-secret'?200:422,json:received==='correct-secret'?{status:'ACCEPTED'}:{message:'The event password is incorrect.'}});
 });
 await page.goto('/check-in/test-token');await page.getByLabel('Event password').fill('wrong');
 await page.getByRole('button',{name:'Confirm my attendance'}).click();await expect(page.getByRole('alert')).toContainText('incorrect');
 await page.getByLabel('Event password').fill('correct-secret');await page.getByRole('button',{name:'Confirm my attendance'}).click();
 await expect(page.getByRole('status')).toContainText('points have been recorded');expect(received).toBe('correct-secret');
});
test('officer event view refreshes new check-ins without a reload',async({page})=>{
 await page.clock.install();await fixture(page);let count=0;
 await page.route('**/api/officer/events/e/attendance',r=>r.fulfill({json:{event,validCount:count,attendance:count?[{id:'a',member_id:'m',display_name:'Alex Member',email:'alex@example.com',category:'Service',awarded_points:2,recorded_at:'2026-11-10T18:00:00Z',source:'member',revoked:false}]:[]}}));
 await page.goto('/');await page.getByRole('link',{name:'Officer Portal',exact:true}).click();await page.getByRole('navigation',{name:'Officer sections'}).getByRole('link',{name:'Events'}).click();await page.getByRole('link',{name:'View attendance'}).click();
 await expect(page.getByText('0 valid attendees', {exact:false})).toBeVisible();count=1;await page.clock.fastForward(5100);
 await expect(page.getByText('1 valid attendees',{exact:false})).toBeVisible();await expect(page.getByRole('cell',{name:'Alex Member alex@example.com',exact:false})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`test-results/officer-${test.info().project.name}.png`,fullPage:true});
});
test('officer can preview and submit an audited point adjustment',async({page})=>{
 await fixture(page);let request:Record<string,unknown>|undefined;page.on('dialog',d=>d.accept());
 await page.route('**/api/officer/adjustments',r=>{request=r.request().postDataJSON();return r.fulfill({json:{status:'APPLIED'}})});
 await page.goto('/');await page.getByRole('link',{name:'Officer Portal',exact:true}).click();await page.getByRole('link',{name:'Member points',exact:true}).click();await page.getByRole('link',{name:'View / adjust'}).click();
 await page.getByLabel('Point change').fill('-1');await page.getByLabel('Reason',{exact:true}).fill('Duplicate credit correction');
 await expect(page.getByText('Before:',{exact:false})).toContainText('After: 1');
 await page.getByRole('button',{name:'Confirm point adjustment'}).click();await page.getByRole('dialog').getByRole('button',{name:'Confirm point adjustment'}).click();await expect(page.getByText('Point adjustment saved.')).toBeVisible();
 expect(request).toMatchObject({memberId:'m',semesterId:'s',category:'Service',delta:-1,reason:'Duplicate credit correction'});expect(request?.requestId).toMatch(/^[a-f0-9-]{36}$/);
});
test('ordinary member does not see or request officer data',async({page})=>{
 await fixture(page,'member');const requests:string[]=[];page.on('request',r=>{if(r.url().includes('/api/officer/'))requests.push(r.url())});
 await page.goto('/');await expect(page.getByRole('heading',{name:'Keep showing up, Alex.'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Officer Portal'})).toHaveCount(0);expect(requests).toEqual([]);
});
test('live view preserves last data and warns when refresh fails',async({page})=>{
 await page.clock.install();await fixture(page);let failed=false;
 await page.route('**/api/officer/events?*',r=>r.fulfill(failed?{status:503,json:{message:'Connection unavailable'}}:{json:[event]}));
 await page.goto('/');await page.getByRole('link',{name:'Officer Portal',exact:true}).click();await page.getByRole('navigation',{name:'Officer sections'}).getByRole('link',{name:'Events'}).click();await expect(page.getByRole('cell',{name:'Service workday Password protected'})).toBeVisible();
 failed=true;await page.clock.fastForward(5100);await expect(page.getByText('Updates paused or delayed:',{exact:false})).toBeVisible();await expect(page.getByRole('link',{name:'View attendance'})).toBeVisible();
});
