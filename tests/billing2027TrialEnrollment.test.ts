import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(new URL('../supabase/production-2027/005-production-trial-enrollment.sql', import.meta.url), 'utf8');
const owner = '64fc0f88-7000-413b-a192-f1a77eaffe01';
const enrollment = '2026-12-29T08:00:00Z';
const trialEnd = '2027-01-05T08:00:00Z';
const paidEnd = '2027-02-05T08:00:00Z';
const trialObserved = '2026-12-30T08:00:00Z';
const paidObserved = '2027-01-05T08:01:00Z';
const apple = { id: 'apple_pro_production', store: 'app_store', sku: 'app.onlyfast.pro.monthly', amount: 5 };
const play = { id: 'play_pro_production', store: 'play_store', sku: 'pro:pro', amount: 4.99 };

test('production grandfathering uses exact trial continuity and only records observed prices', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema onlyfast_private;
      create function onlyfast_private.assert_billing2027_production() returns void language sql as 'select null::void';
      create function onlyfast_private.billing2027_feature_enabled(text) returns boolean language sql as 'select true';
      create table onlyfast_private.billing2027_products(id text,provider text,store text,environment text,
        product_id text,interval text,tier text,legacy boolean,enabled boolean);
      create table onlyfast_private.billing2027_protection(user_id uuid,provider text,provider_key text,
        legacy_plan text,product_id text,lineage_id text,price_amount numeric,price_unit text,currency text,
        ends_at timestamptz,status text,evidence jsonb,observed_eligible_at timestamptz,verified_through timestamptz,
        updated_at timestamptz,primary key(user_id,provider,provider_key));
      create table onlyfast_private.billing2027_verified_trial_terms(user_id uuid,registry_id text,lineage_id text,
        trial_transaction text,enrolled_at timestamptz,trial_end timestamptz,accepted_at timestamptz,
        monthly_cents integer,currency text,store_sha256 text,revenuecat_sha256 text,
        primary key(registry_id,lineage_id), unique(registry_id,trial_transaction),
        constraint billing2027_verified_trial_terms_check3 check (monthly_cents in (499,500)),
        constraint billing2027_verified_trial_terms_currency_check check (currency='USD'));
      create table onlyfast_private.billing2027_receipt_owners(provider text,store text,receipt_id text,user_id uuid);
      create table onlyfast_private.billing2027_events(user_id uuid,provider text,event_id text,event_type text,
        outcome text,observed_at timestamptz,evidence jsonb);
    `);
    await db.exec(migration);
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const { rows } = await db.query<{ usable: boolean }>(
        "select has_function_privilege($1,'public.billing2027_record_apple_trial_terms(uuid,text,jsonb)','execute') usable", [role]);
      assert.equal(rows[0].usable, role === 'service_role');
    }
    for (const store of [apple, play]) {
      await db.query("insert into onlyfast_private.billing2027_products values($1,'revenuecat',$2,'production',$3,'month','pro',true,true)",
        [store.id, store.store, store.sku]);
    }
    for (const [index, scenario] of [
      { store: apple, trialTerms: true, expected: 'protected' },
      { store: play, expected: 'protected' },
      { store: play, currency: 'CAD', amount: 6.49, country: 'CA', expected: 'protected' },
      { store: apple, trialTerms: true, amount: 7.99, expected: 'review_required' },
      { store: play, amount: 7.99, expected: 'review_required' },
      { store: play, missingEnrollment: true, expected: 'candidate' },
      { store: play, missingMarker: true, expected: 'candidate' },
      { store: play, lapse: true, expected: 'review_required' },
      { store: play, wrongLineage: true, expected: 'lapsed' },
    ].entries()) {
      const { store } = scenario;
      const uid = owner.slice(0, -2) + String(index + 1).padStart(2, '0');
      const lineage = 'trial-' + index;
      const transaction = 'paid-' + index;
      const trial = {
        registry_id: store.id, provider_key: store.store + ':' + store.sku, lineage_id: lineage,
        transaction_id: lineage, status: 'trialing', started_at: enrollment, period_started_at: enrollment,
        expires_at: trialEnd, trial_ends_at: trialEnd, price_amount: 0, price_unit: 'major', currency: 'USD',
      };
      const apply = (item: object, observed: string) => db.query(
        'select onlyfast_private.billing2027_record_pro_continuity($1,p,$2,$3,$3) from onlyfast_private.billing2027_products p where id=$4',
        [uid, JSON.stringify(item), observed, store.id]);
      const protection = async () => (await db.query<{ status: string; price: string | null; currency: string | null; ends_at: string | null }>(
        'select status,price_amount::text price,currency,ends_at from onlyfast_private.billing2027_protection where user_id=$1',
        [uid])).rows[0];
      await apply(trial, trialObserved);
      assert.deepEqual(await protection(), { status: 'candidate', price: null, currency: null, ends_at: null });
      await db.query("insert into onlyfast_private.billing2027_receipt_owners values('revenuecat',$1,$2,$3),('revenuecat',$1,$4,$3)",
        [store.store, lineage, uid, 'lineage:' + lineage]);
      if (!scenario.missingEnrollment) {
        await db.query("insert into onlyfast_private.billing2027_events values($1,'revenuecat',$2,'INITIAL_PURCHASE','applied',$3,$4)",
          [uid, 'initial-' + index, trialObserved, { verified_subscriptions: [trial] }]);
      }
      if (scenario.trialTerms) {
        const terms = {
          lineage_id: lineage, trial_transaction: lineage, enrolled_at: enrollment, trial_end: trialEnd,
          monthly_cents: 500, currency: 'USD', store_sha256: 'a'.repeat(64), revenuecat_sha256: 'b'.repeat(64),
        };
        const save = async (event: string) => (await db.query<{ saved: boolean }>(
          'select public.billing2027_record_apple_trial_terms($1,$2,$3) saved', [uid, event, terms])).rows[0].saved;
        assert.equal(await save('wrong-event'), false);
        assert.equal(await save('initial-' + index), true);
        assert.equal(await save('initial-' + index), true);
      }
      if (scenario.lapse) {
        await apply({ ...trial, status: 'expired', billing_retry: true }, paidObserved);
      }
      const amount = scenario.amount ?? store.amount;
      const currency = scenario.currency ?? 'USD';
      const paid = {
        ...trial, status: 'active', transaction_id: transaction, lineage_id: scenario.wrongLineage ? 'other' : lineage,
        period_started_at: scenario.lapse ? paidObserved : trialEnd, expires_at: paidEnd,
        trial_ends_at: null, price_amount: amount, confirmed_trial_conversion: !scenario.missingMarker,
        currency, reported_country_code: scenario.country ?? 'US',
      };
      await apply(paid, paidObserved);
      const record = await protection();
      assert.equal(record.status, scenario.expected, JSON.stringify(scenario));
      assert.equal(record.ends_at, null);
      if (scenario.expected === 'protected') {
        assert.equal(Number(record.price), amount);
        assert.equal(record.currency, currency);
        await apply({ ...paid, confirmed_trial_conversion: false, period_started_at: paidEnd,
          expires_at: '2027-03-05T08:00:00Z' }, '2027-02-05T08:01:00Z');
        assert.equal((await protection()).status, 'protected');
      } else {
        assert.equal(record.price, null);
      }
    }
  } finally {
    await db.close();
  }
});
