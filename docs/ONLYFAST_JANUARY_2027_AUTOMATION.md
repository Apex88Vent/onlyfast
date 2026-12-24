# OnlyFast January 2027 activation

The release clock is January 1, 2027 at 12:00 a.m. Pacific, or 08:00 UTC. Production Supabase runs the schedule and the `billing-2027-launch` Edge Function. The approved web artifact is Vercel deployment `dpl_63zriPHKEVPcXjgukHR2cdQZJVxa`, commit `52608d487295a16e9de4bf1f63c7e77201b7a677`.

| Pacific time | Scheduled action |
| --- | --- |
| December 31 at 11:45 p.m. | Verify both store catalogs, the approved public app and receipt routes. Reconcile existing native subscriber accounts through the authorized production endpoint. |
| December 31 at 11:55 p.m. | Run final Rookie capture through the existing database procedure. Retry through 11:59 p.m. if needed. The signup trigger continues capturing eligible signups until midnight. |
| January 1 from midnight through 12:59 a.m. | Run the launch worker once per minute. The database lease excludes overlapping attempts. |

The worker checks the promoted source, Apple storefront visibility, the recorded Android production publication, Rookie capture, native subscriber continuity, the provider catalogs and both authenticated receipt TEST routes. After the checks pass, it enables `january_activation`, `new_product_ingestion` and `offering_selection` with checkout held. It changes the RevenueCat default once and reads it back. It then enables membership enforcement, onboarding, Track Trace and checkout in one database transaction and reads back all controls.

An upstream failure before cutover leaves the legacy flow in place. Once cutover has started, retries read the provider's actual default before attempting a write. After activation, a billing failure holds only checkout and latches the worker in its held state. Keep the new offering, restore and both ingestions available for valid subscriptions already sold. Investigate the recorded reason before reopening checkout. Existing App Store and Play legacy product terms, Tulsa, Stripe and the January 2 campaign timer retain their existing configuration.

The worker stores the latest failure code in `onlyfast_private.billing2027_launch_state` and logs failures in Edge Functions. Use `catalog-preflight` for a read-only release rehearsal using the provider's actual store credentials. A receipt TEST request uses the existing no-ledger branch. First production transaction and physical restoration remain separate acceptance evidence.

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
