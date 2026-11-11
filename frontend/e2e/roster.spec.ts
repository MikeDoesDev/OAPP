import {test,expect} from '@playwright/test';
test('nonmember joins through limited onboarding',async({page})=>{
 await page.route('**/api/**',r=>r.fulfill({json:r.request().url().endsWith('/csrf')?{headerName:'X-CSRF-TOKEN',token:'x'}:{status:'pending'}}));
 await page.goto('/join/test-invite');await page.getByRole('button',{name:'Continue / request membership'}).click();
 await expect(page.getByRole('status')).toContainText('pending officer approval');await expect(page.getByRole('button',{name:'Officer Portal'})).toHaveCount(0);
});
test('join sign-in preserves invitation destination',async({page})=>{
 await page.route('**/api/**',r=>r.fulfill({status:401,json:{message:'Sign in'}}));await page.goto('/join/test-invite');await page.getByRole('button',{name:'Continue / request membership'}).click();
 await expect(page.getByRole('link',{name:'Continue with Google'})).toHaveAttribute('href','/sign-in?next=%2Fjoin%2Ftest-invite');
});
