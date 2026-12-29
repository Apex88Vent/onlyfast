// Root document requests only. Send no URL, cookies, identifiers, or headers
// from the visitor to the counter. Vercel continues normal routing.
export const config = { matcher: '/' };
export default function middleware(request, context) {
  const url = new URL(request.url);
  const h = request.headers;
  if (process.env.VERCEL_ENV === 'production' &&
    ['onlyfast.app','www.onlyfast.app'].includes(url.hostname) &&
    url.pathname === '/' && request.method === 'GET' &&
    !url.searchParams.getAll('nativeApp').includes('true') &&
    !/bot|crawler|spider|preview|facebookexternalhit|median\/|gonative/i.test(h.get('user-agent') || '') &&
    !/prefetch/i.test((h.get('purpose') || '')+(h.get('sec-purpose') || '')) &&
    (h.get('accept') || '').includes('text/html')) {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (key) {
      const write = fetch('https://thpyjvwtfvfxiufchrxn.supabase.co/rest/v1/rpc/of_home_request',{
        method:'POST',redirect:'error',body:'{}',
        headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'}
      }).then(response=>{if(!response.ok) console.warn('Homepage counter unavailable',response.status);})
        .catch(()=>console.warn('Homepage counter unavailable'));
      context?.waitUntil?.(write);
    }
  }
  return new Response(null,{headers:{'x-middleware-next':'1'}});
}
