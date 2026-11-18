import {test, expect, type Page} from '@playwright/test';

async function setup(page: Page, officer = true) {
  const writes: {path: string; body: any}[] = [];
  let voted=false;
  await page.route('**/api/**', route => {
    const p = new URL(route.request().url()).pathname;
    if (route.request().method()==='POST') {writes.push({path:p,body:route.request().postDataJSON()}); if(p.endsWith('/vote')) voted=true; return route.fulfill({json:{status:'SAVED',id:'new'}});}
    const json = p==='/api/me' ? {id:'a',displayName:'Alex',role:officer?'officer':'member'} : p==='/api/semesters' ? [{id:'s',name:'Fall'}] : p==='/api/csrf' ? {headerName:'X-CSRF-TOKEN',token:'t'} : p==='/api/community/summary' ? {memberId:'a',officer,unread:1,defaultAnonymous:false,defaultThreshold:67} :
      p==='/api/community/posts' ? [{id:'p',title:'Chapter update',body:'Meet at the MSC.',author:'Lee',created_at:'2026-11-15T18:00:00Z',pinned:true,unread:true,reactions:[],replies:[]}] :
      p==='/api/community/polls' ? [{id:'q',question:'Service day?',status:'open',opens_at:'2026-11-15T18:00:00Z',closes_at:'2026-11-20T18:00:00Z',anonymous:true,hide_until_close:true,resultsVisible:false,threshold:null,voted,options:[{id:'one',label:'Saturday'},{id:'two',label:'Sunday'}]}] :
      p==='/api/community/documents' ? [{id:'d',title:'Constitution',category:'Organization',url:'https://example.org/constitution'}] : [];
    return route.fulfill({json});
  });
  return writes;
}

test('officers publish posts and members can reply and react', async ({page}) => {
  const writes=await setup(page);
  await page.goto('/more/bulletin');
  await page.getByRole('button',{name:'New post',exact:true}).click();
  await page.getByLabel('Title',{exact:true}).fill('Volunteer day');
  await page.getByLabel('Post',{exact:true}).fill('Join us Saturday.');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes[0].body).toMatchObject({title:'Volunteer day',body:'Join us Saturday.'});
  await page.getByLabel('Reply to Chapter update').fill('See you there');
  await page.getByRole('button',{name:'Post reply',exact:true}).click();
  await expect(page.getByLabel('Reply to Chapter update')).toHaveValue('');
  await page.getByRole('button',{name:'Like (0)',exact:true}).click();
  await expect.poll(()=>writes.some(w=>w.path.endsWith('/reaction'))).toBe(true);
  expect(writes.find(w=>w.path.endsWith('/replies'))?.body).toEqual({body:'See you there'});
});

test('members vote once and cannot see hidden results or creation controls', async ({page}) => {
  const writes=await setup(page,false);
  await page.goto('/more/polls');
  await expect(page.getByRole('button',{name:'New poll'})).toHaveCount(0);
  await expect(page.getByText('Results are hidden until this poll closes.')).toBeVisible();
  await page.getByRole('radio',{name:'Saturday'}).check();
  await page.getByRole('button',{name:'Submit vote'}).click();
  await expect(page.getByText('Your vote is recorded.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Submit vote'})).toHaveCount(0);
  expect(writes.find(w=>w.path.endsWith('/vote'))?.body).toEqual({optionId:'one'});
});

test('documents expose safe external links and officer editing', async ({page}) => {
  const writes=await setup(page);
  await page.goto('/more/docs');
  await expect(page.getByRole('link',{name:'Constitution'})).toHaveAttribute('rel','noopener noreferrer');
  await page.getByRole('button',{name:'Edit link'}).click();
  await page.getByLabel('Title',{exact:true}).fill('Updated constitution');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(writes[0].body.title).toBe('Updated constitution');
});
