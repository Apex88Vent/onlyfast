> **Superseded December 28, 2026.** The guarded Tulsa cutover completed at 11:40 a.m. Pacific. All three January jobs remain disabled. Do not replay the January schedule. See the [Tulsa manifest](ONLYFAST_TULSA_2027_RELEASE_MANIFEST.json).
>
> The activation baseline was fc12f55e. The only public source change since activation was disabling the enrollment solicitation in useCampaign.ts. Production and beta now serve d753d1e1. The worker checks this exact live commit and its entry, with the original activation SHA as the baseline. Before the next web deployment, coordinate both pins, the asset inventory, and protected beta access. Keep ONLYFAST_2027_RELEASE_CANDIDATE enabled for production.
>
> Use authenticated live-preflight and manifest-preflight for read-only verification. The scheduled mode can hold purchases on failure. Keep ingestion and restoration available. Legacy receipt evidence retains its original cutoff for qualifying accounts and in-flight trials. Apple TULSA2027 is for new subscribers only, with two 1,000-redemption batches expiring January 5 and January 31. Verify native redemption on device before advertising. Device purchase and restore checks remain separate.

# OnlyFast January 2027 activation

The release clock is January 1, 2027 at 12:00 a.m. Pacific, or 08:00 UTC. Production Supabase runs the schedule and the `billing-2027-launch` Edge Function.

| Web deployment | Vercel deployment ID | Commit SHA |
| --- | --- | --- |
| Approved January artifact serving `onlyfast.app` and `beta.onlyfast.app` | `dpl_2yyVcbemoPGjaaGnvaM2udEW1boG` | `fc12f55e46a1b41ba6bcd3752c240186ca34eb8a` |
| Prior public deployment, available for rollback | `dpl_63zriPHKEVPcXjgukHR2cdQZJVxa` | `52608d487295a16e9de4bf1f63c7e77201b7a677` |

The [release manifest](ONLYFAST_JANUARY_2027_RELEASE_MANIFEST.json) records the approved artifact and served asset hashes. The production build verified 111 static files, including 14 retained assets. All 110 paths in the independent hosted inventory matched `onlyfast.app` byte-for-byte after promotion. The two protected beta executable assets also matched.

| Pacific time | Scheduled action |
| --- | --- |
| December 31 at 11:45 p.m. | Verify both store catalogs, the approved public app and receipt routes. Reconcile existing native subscriber accounts through the authorized production endpoint. |
| December 31 at 11:55 p.m. | Run final Rookie capture through the existing database procedure. Retry through 11:59 p.m. if needed. The signup trigger continues capturing eligible signups until midnight. |
| January 1 from midnight through 12:59 a.m. | Run the launch worker once per minute. The database lease excludes overlapping attempts. |

The worker checks the promoted source, Apple storefront visibility, the recorded Android production publication, Rookie capture, native subscriber continuity, the provider catalogs and both authenticated receipt TEST routes. After the checks pass, it enables `january_activation`, `new_product_ingestion` and `offering_selection` with checkout held. It changes the RevenueCat default once and reads it back. It then enables membership enforcement, onboarding, Track Trace and checkout in one database transaction and reads back all controls.

An upstream failure before cutover leaves the legacy flow in place. Once cutover has started, retries read the provider's actual default before attempting a write. After activation, a billing failure holds only checkout and latches the worker in its held state. Keep the new offering, restore and both ingestions available for valid subscriptions already sold. Investigate the recorded reason before reopening checkout. Existing App Store and Play legacy product terms, Tulsa, Stripe and the January 2 campaign timer retain their existing configuration.

The worker stores the latest failure code in `onlyfast_private.billing2027_launch_state` and logs failures in Edge Functions. Use `catalog-preflight` for a read-only release rehearsal using the provider's actual store credentials. A receipt TEST request uses the existing no-ledger branch. First production transaction and physical restoration remain separate acceptance evidence.

## December 25 rehearsal and promotion

- The exact US Apple API lookup returned `app.onlyfast` version `1.0.3` before promotion. Android's recorded production build is `73`.
- Vercel promoted the existing approved artifact at 22:22 UTC. The live `onlyfast.app/app` entry serves the corrected full SHA and uses production Supabase. The production `BILLING2027_LAUNCH_DEPLOYMENT_SHA` matches the live bundle. After promotion, the authenticated read-only worker rehearsal returned HTTP `200` with `status: preflight`.
- The production catalog rehearsal passed with the legacy RevenueCat offering current and both authenticated no-ledger receipt probes acknowledged. Track Trace and Setup Assist policies are installed. The four eligible native continuity accounts are below the worker's cap of 30 and reconciliation authorization is configured. Final reconciliation and Rookie capture run in their scheduled windows.
- All 1,043 regression tests passed at the concurrency used by CI. One timing-sensitive membership test failed on the initial run at default concurrency and passed in isolation and on the full rerun.
- All three cron jobs are active in GMT. The worker is `pending`, legacy `ingestion` is on, and the seven January controls are off. Launch email credentials are absent. Check the worker state and logs for the result if email delivery has yet to be configured.

Before any subsequent production change, verify the public alias, its served SHA, the worker's expected SHA, and the protected beta alias. If public verification fails and rollback is needed, verify the beta alias separately after restoring the prior public deployment. Keep the worker pinned to the approved SHA so activation remains held if the older deployment serves the public domain.

The candidate pins beta to an immutable full-app Preview and its reviewed JavaScript entry. Its gateway and production build reject the legacy entry and the standalone screen test. The OnlyFast project's Vercel Ignored Build Step skips new production Git builds without the reviewed Preview and entry pin. The older `main` source was tested and skipped, while the corrected candidate and Preview builds were allowed. Carry the isolated gateway fix into any production source line before rebuilding from it. When intentionally changing the reviewed private Preview, update and verify both the gateway pin and the Vercel build guard. For promotion of already-built deployments, use the exact deployment ID from the manifest and check the beta alias after promotion.

The scheduled worker handles activation and retries automatically once the preconditions pass. No manual activation step is planned. If a gate fails, review the recorded reason and correct it through the normal release process. The owner visually accepted the signed-in Android Track Trace recorder. Field acceptance still covers physical GPS and motion, rotation, wake lock and saving, plus the first real purchase and restore checks on the target store builds.

## Resend

Use a verified sender domain and a domain-restricted Sending access key. Store the key under `BILLING2027_LAUNCH_RESEND_API_KEY` and the full verified sender address under `BILLING2027_LAUNCH_RESEND_FROM` in production Edge Function Secrets. The destination is `admin@onlyfast.app`. The worker records notification failures separately from successful billing or release operations.

Invoke the worker's `test-notification` mode through the same authenticated Vault transport and verify receipt in the destination inbox before relying on email notifications.

```sql
select net.http_post(
  url := 'https://thpyjvwtfvfxiufchrxn.supabase.co/functions/v1/billing-2027-launch',
  body := '{"mode":"test-notification"}'::jsonb,
  headers := jsonb_build_object('Content-Type','application/json','Authorization',decrypted_secret)
) as request_id
from vault.decrypted_secrets where name='onlyfast_2027_launch_authorization';
```
