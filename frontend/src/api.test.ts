import {describe,it,expect,vi} from 'vitest';
import {createApi} from './api';
describe('API boundary',()=>{
 it('fetches a CSRF token and sends it on a mutation',async()=>{
  const requests:Array<{url:string;init?:RequestInit}>=[];
  const api=createApi(async(url,init)=>{requests.push({url,init}); return new Response(JSON.stringify(url==='/api/csrf'?{headerName:'X-CSRF-TOKEN',token:'server-token'}:{status:'ACCEPTED'}),{status:200});});
  await api.post('/api/check-ins/event',{});
  expect(requests.map(r=>r.url)).toEqual(['/api/csrf','/api/check-ins/event']);
  expect(new Headers(requests[1].init?.headers).get('X-CSRF-TOKEN')).toBe('server-token');
  expect(requests[1].init?.credentials).toBe('same-origin');
 });
 it('reports authorization failure without attempting the write',async()=>{
  const fetcher=vi.fn(async()=>new Response(JSON.stringify({message:'Sign in to continue.'}),{status:401}));
  await expect(createApi(fetcher).post('/api/officer/events',{})).rejects.toMatchObject({status:401,message:'Sign in to continue.'});
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('returns a useful error for a non-JSON upstream failure',async()=>{
  await expect(createApi(async()=>new Response('<html>Unavailable</html>',{status:502})).get('/api/me')).rejects.toMatchObject({status:502,message:'The server could not complete the request. Try again.'});
 });
});
