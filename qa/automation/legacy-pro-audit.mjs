// Offline comparison only. Supply complete production subscription and event
// histories from the authenticated RevenueCat reader. Never log the inputs.
// No individual receipt, customer ID or event payload goes into generated SQL.
import { createHash } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest('hex');

export function trialAudit(records, hash = digest) {
  const cutoff = Date.parse('2027-01-01T08:00:00Z');
  const accounts = new Set(), receipts = new Set(), states = [], events = [], owners = [];
  const summary = { active: 0, renewing: 0, nonrenewing: 0, crossesCutoff: 0, localCurrency: 0 };
  const requireMatch = ok => { if (!ok) throw Error('Review incomplete or conflicting production trial evidence'); };
  requireMatch(records.length > 0);
  for (const { id, s, e, more } of records) {
    const start = Date.parse(s.starts_at), end = Date.parse(s.current_period_ends_at);
    const receipt = s.store_subscription_identifier;
    requireMatch(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) &&
      typeof receipt === 'string' && receipt.trim() && !accounts.has(id) && !receipts.has(receipt) &&
      s.customer_id === id && s.original_customer_id === id && s.ownership === 'purchased' &&
      s.product_id === 'proda39dd87405' && s.store === 'app_store' && s.environment === 'production' &&
      s.status === 'trialing' && s.gives_access === true && !s.pending_changes && !s.pending_payment &&
      s.entitlements.items.some(t => t.lookup_key === 'OnlyFast Pro') &&
      Date.parse(s.current_period_starts_at) === start && start < cutoff && end > start && more === false);
    accounts.add(id);
    receipts.add(receipt);
    const initial = e.filter(x => x.type === 'PURCHASES_INITIAL_PURCHASE');
    const cancelled = e.filter(x => x.type === 'PURCHASES_CANCELLATION');
    requireMatch(initial.length === 1 && e.length === 1 + cancelled.length &&
      (s.auto_renewal_status === 'will_renew' && !cancelled.length ||
       s.auto_renewal_status === 'will_not_renew' && cancelled.length === 1 &&
       cancelled[0].body.cancel_reason === 'UNSUBSCRIBE'));
    for (const { type, body: b, app_id } of e) {
      requireMatch(app_id === 'app82192c9834' && b.environment === 'PRODUCTION' &&
        b.store === 'APP_STORE' && b.product_id === 'app.onlyfast.pro.monthly' &&
        b.app_user_id === id && b.original_app_user_id === id && b.is_family_share === false &&
        b.original_transaction_id === receipt && b.transaction_id === receipt &&
        b.period_type === 'TRIAL' && b.entitlement_ids.includes('OnlyFast Pro') &&
        b.purchased_at_ms === start && b.expiration_at_ms === end && Number.isSafeInteger(b.event_timestamp_ms));
      events.push([id, type.slice('PURCHASES_'.length), b.event_timestamp_ms]);
    }
    const b = initial[0].body;
    requireMatch(b.price_in_purchased_currency === 0 && /^[A-Z]{3}$/.test(b.currency));
    states.push([id, b.product_id, end]);
    owners.push([id, receipt, b.original_transaction_id, start, end]);
    summary.active++;
    summary[cancelled.length ? 'nonrenewing' : 'renewing']++;
    if (end >= cutoff) summary.crossesCutoff++;
    if (b.currency !== 'USD') summary.localCurrency++;
  }
  // Match sets, including multiplicity, independently of provider row order.
  const fingerprint = rows => {
    const result = hash(rows.map(row => hash(row.join('|'))).sort().join(''));
    requireMatch(/^[0-9a-f]{64}$/.test(result));
    return result;
  };
  const sql = `begin isolation level repeatable read read only;
select onlyfast_private.assert_billing2027_production();
set local search_path = pg_catalog, onlyfast_private;
with live as (
  select user_id, revenuecat_product_id sku, revenuecat_expires_at expiry,
    (revenuecat_app_user_id=user_id::text and revenuecat_store='app_store'
     and 'OnlyFast Pro'=any(revenuecat_entitlement_ids)
     and plan='pro' and status='active') ok
  from public.user_subscriptions
  where revenuecat_status='active' and (revenuecat_plan='pro'
    or revenuecat_product_id in ('app.onlyfast.pro.monthly','pro:pro'))
    and revenuecat_expires_at>now()
), evidence(kind, row_key) as (
  select 'accounts', user_id||'|'||sku||'|'||(extract(epoch from expiry)*1000)::bigint
  from live
  union all
  select 'webhooks', user_id||'|'||event_type||'|'||(extract(epoch from event_at)*1000)::bigint
  from live join public.revenuecat_webhook_events using(user_id)
  where event_at >= '2026-12-01 08:00+00'
  union all
  select 'owners', user_id||'|'||transaction_id||'|'||lineage_id||'|'||
    (extract(epoch from started_at)*1000)::bigint||'|'||(extract(epoch from trial_ends_at)*1000)::bigint
  from live join billing2027_provider_state p using(user_id)
  where p.registry_id='apple_pro_production' and p.status='trialing'
    and p.provider_key='app_store:'||sku and p.trial_ends_at=expiry
    and p.provider='revenuecat' and p.expires_at=expiry
    and p.observed_at>=p.started_at and p.observed_at<p.trial_ends_at
    and 2=(select count(*) from billing2027_receipt_owners r
      where r.user_id=p.user_id and r.provider=p.provider and r.store='app_store'
        and r.receipt_id in (p.transaction_id,'lineage:'||p.lineage_id))
), hashes as (
  select kind, count(*) n, encode(sha256(convert_to(string_agg(h,'' order by h collate "C"),'UTF8')),'hex') fp
  from (select kind, encode(sha256(convert_to(row_key,'UTF8')),'hex') h from evidence) q
  group by kind
)
select label, coalesce(n,0) actual, expected,
  case when n=expected and fp=ref then 'MATCH'
       when label='owners' and n is null and not exists
         (select 1 from billing2027_provider_state where provider='revenuecat')
         and not exists (select 1 from billing2027_receipt_owners where provider='revenuecat')
         then 'NO CAPTURE' else 'REVIEW' end result
from (values
  ('accounts',${states.length},'${fingerprint(states)}'),
  ('webhooks',${events.length},'${fingerprint(events)}'),
  ('owners',${owners.length},'${fingerprint(owners)}')
) v(label,expected,ref) left join hashes on kind=label
union all select 'access gaps',count(*),0,'COUNT' from live where ok is not true
union all select 'controls held',count(*),8,'COUNT' from billing2027_release_controls
  where not enabled and starts_at is null
union all select 'trial terms',count(*),null,'COUNT' from billing2027_verified_trial_terms
union all select 'applied events',count(*),null,'COUNT' from billing2027_events
  where provider='revenuecat' and outcome='applied'
union all select 'protection '||status,count(*),null,'COUNT' from billing2027_protection
  where legacy_plan='pro' group by status
order by 1;
commit;`;
  return { summary, sql };
}
