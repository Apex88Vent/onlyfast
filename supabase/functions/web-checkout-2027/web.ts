// Stripe API version pinned to the live OnlyFast webhook contract.
const prices: Record<string,{amount:number;interval:string}> = {
  "price_1UsWYWGEWZrPYXmKblWaOvIO": {
    "amount": 499,
    "interval": "month"
  },
  "price_1UsWYfGEWZrPYXmK3umyOGUX": {
    "amount": 799,
    "interval": "month"
  },
  "price_1UsWYiGEWZrPYXmKoOXNCJxg": {
    "amount": 6000,
    "interval": "year"
  },
  "price_1UsWYcGEWZrPYXmK51A03u3i": {
    "amount": 1499,
    "interval": "month"
  }
};
export const portalConfig='bpc_1UsWZ4GEWZrPYXmKetl7kveM';
export async function stripeCall(path:string, body?:Record<string,string>, key?:string) {
  const response=await fetch('https://api.stripe.com/v1/'+path,{
    method:body?'POST':'GET',
    headers:{Authorization:'Bearer '+Deno.env.get('STRIPE_SECRET_KEY'),'Stripe-Version':'2024-06-20',
      ...(key?{'Idempotency-Key':key}:{}),...(body?{'Content-Type':'application/x-www-form-urlencoded'}:{})},
    body:body?new URLSearchParams(body):undefined,signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) throw Error('Stripe request failed '+response.status);
  return response.json();
}
export function checkPrice(p:any){
  const expected=prices[p?.id];
  if (!expected || !p.livemode || p.currency!=='usd' || p.unit_amount!==expected.amount ||
    p.recurring?.interval!==expected.interval || p.recurring.interval_count!==1) throw Error('Invalid Stripe terms');
}
export async function preflight(){
  const list=await stripeCall('prices?active=true&limit=100');
  for(const id of Object.keys(prices))checkPrice(list.data.find((p:any)=>p.id===id));
  const portal=await stripeCall('billing_portal/configurations/'+portalConfig);
  if(!portal.active||!portal.features.subscription_cancel.enabled||portal.features.subscription_update.enabled)throw Error('Portal unavailable');
}
export async function syncWeb(db:any,subId:string,event:string,attempt?:string){
  const observed_at=new Date().toISOString();
  if (!/^sub_[a-zA-Z0-9]+$/.test(subId))throw Error('Invalid subscription');
  const s=await stripeCall('subscriptions/'+subId);
  const id=s.metadata?.onlyfast_web2027;
  if (!id || !s.livemode || s.id!==subId || (attempt && id!==attempt) || s.items.data.length!==1 || s.items.data[0].quantity!==1)
    throw Error('Invalid web subscription');
  const price=s.items.data[0].price;
  checkPrice(price);
  if(s.status==='incomplete')return 'pending';
  const status=['active','trialing'].includes(s.status)?s.status:'expired';
  const date=(n:number)=>new Date(n*1000).toISOString();
  const result=await db.rpc('web2027_apply',{payload:{
    attempt:id,subscription:s.id,customer:s.customer,event,observed_at,price:price.id,amount:price.unit_amount,
    status,started_at:date(s.start_date),expires_at:date(s.current_period_end),
    trial_end:s.trial_end?date(s.trial_end):null,renews:status!=='expired'&&!s.cancel_at_period_end&&!s.cancel_at
  }});
  if(result.error)throw Error('Web sync failed');
  return status==='expired' && !['canceled','incomplete_expired'].includes(s.status)?'pending':status;
}
export async function handleWebEvent(db:any,event:any){
  const o=event.data.object;
  const invoice=o.object==='invoice';
  const meta=invoice?(o.parent?.subscription_details?.metadata??o.subscription_details?.metadata):o.metadata;
  const price=invoice?(o.lines?.data?.[0]?.price?.id??o.lines?.data?.[0]?.pricing?.price_details?.price):o.items?.data?.[0]?.price?.id;
  if(!meta?.onlyfast_web2027 && !prices[price])return false;
  if(!event.livemode)return true;
  const sub=o.object==='subscription'?o.id:o.subscription??o.parent?.subscription_details?.subscription;
  await syncWeb(db,typeof sub==='string'?sub:sub?.id,event.id,meta?.onlyfast_web2027);
  return true;
}
