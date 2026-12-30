import assert from 'node:assert/strict';
import test from 'node:test';
import {mapRevenueCat2027, type RegistryProduct} from '../supabase/functions/_shared/subscription-catalog-2027.ts';

const start = Date.parse('2026-12-29T22:31:27.373Z');
const day = 86400000;
for (const store of ['play_store','app_store'] as const) {
  for (const interval of ['month','year'] as const) {
    const plan = interval === 'month' ? 'monthly' : 'annual';
    const google = store === 'play_store';
    const sku = google ? 'onlyfast2027pro'+plan+':'+plan : 'app.onlyfast.2027.pro_'+plan;
    const row: RegistryProduct = {
      id:'fixture', provider:'revenuecat', environment:'production', app_id: google ? 'appd348665a60':'app82192c9834',
      store, product_id:sku, base_plan:google ? plan : '', interval, tier:'pro', entitlement:'OnlyFast Pro',
      legacy:false, enabled:true, intro_days:14, duration_verified:true,
    };
    function check(offset:number, startTime = start, owner = "PURCHASED") {
      const start = startTime;
      const expires_date = new Date(start + 14*day + offset).toISOString();
      const sub = { store, is_sandbox:false, period_type:'trial', ownership_type:owner,
        purchase_date:new Date(start).toISOString(), expires_date, store_transaction_id:'fixture' };
      const body = { request_date_ms:start+30000, subscriber:{ subscriptions:{[sku]:sub},
        entitlements:{'OnlyFast Pro':{product_identifier:sku,expires_date}} } };
      const result = mapRevenueCat2027(body,[row],body.request_date_ms,null,'production').subscriptions[0];
      assert.equal(result.status,'trialing');
      assert.equal(result.expires_at,expires_date);
      assert.equal(result.trial_ends_at,expires_date);
    }
    test(store+' '+interval+' preserves provider expiry with small timestamp differences',()=>{
      for (const offset of [-2546,-60000,0,60000]) check(offset);
    });
    test(store+' '+interval+' limits Tulsa terms to verified Play monthly purchases in the campaign',()=>{
      const open = Date.parse('2026-12-30T01:00:00Z');
      const close = Date.parse('2027-02-01T08:00:00Z');
      if (google && plan === 'monthly') {
        check(16*day-2000, open);
        check(16*day, close-1);
        assert.throws(()=>check(16*day, open, 'UNKNOWN'));
        assert.throws(()=>check(16*day+60001, open));
      } else assert.throws(()=>check(16*day, open));
      for (const when of [open-1,close]) assert.throws(()=>check(16*day, when));
    });
    test(store+' '+interval+' rejects materially different trial terms',()=>{
      for(const offset of [-60001,60001,-7*day,16*day]) assert.throws(()=>check(offset),/UNEXPECTED_INTRODUCTORY_TRIAL_TERMS/);
    });
  }
}
