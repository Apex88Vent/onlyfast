# TULSA2027 Apple offer

The public code is pending App Store Connect configuration and device verification. The offer uses OnlyFast 2027 Pro Monthly (`app.onlyfast.2027.pro_monthly`) in the **OnlyFast Memberships** subscription group. The U.S. renewal is $7.99/month.

## Create the offer and sandbox codes

1. In [App Store Connect](https://appstoreconnect.apple.com/apps/6792149373/distribution), open **OnlyFast → Monetization → Subscriptions → OnlyFast Memberships → OnlyFast 2027 Pro Monthly**. Confirm the product ID before making changes.
2. Under **Subscription Prices**, open **+ → Create Offer Codes**. Enter `TULSA2027` as the reference name, select **New subscribers** only, leave auto-renewal enabled, and select **No** for combining with the introductory offer. Choose **United States → Free → 1 month** and confirm. Leave the separate 14-day introductory offer scheduled for January 1, 2027.
3. Open the offer and select **Sandbox Codes → Create Sandbox Codes**. Generate 10 codes. Use the existing internal TestFlight route and synthetic OnlyFast accounts. Each test uses a separate U.S. Sandbox Apple Account where the outcome depends on subscription history. [Apple offer setup](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-subscription-offer-codes/) · [Apple TestFlight sandbox](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testing-subscriptions-and-in-app-purchases-in-testflight/)

## App Review handoff

The monthly product was `READY_TO_SUBMIT` and already had a review screenshot. Review only this product for the campaign. Use **Add for Review** on the product and include it in the planned submission. OnlyFast already has an approved auto-renewable subscription in this group. If App Store Connect requires the app version or group in the review, use the existing planned draft and check the complete item list before submitting. [Apple submission instructions](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase)

Suggested review note to append to the existing notes for this product after completing sandbox acceptance:

> OnlyFast 2027 Pro Monthly (`app.onlyfast.2027.pro_monthly`) is a U.S. $7.99/month auto-renewable subscription. Sign in with the review account supplied in App Review Information, then open Upgrade and select Pro Monthly in the Apple checkout. Pro includes Track Trace and the applicable Setup Assist features. Checkout also provides Restore Purchases. Apple manages the scheduled 14-day introductory offer for eligible subscribers and the separate Tulsa offer-code terms. The Tulsa offer is one month free, followed by standard monthly renewal unless canceled, and cannot be combined with the introductory offer on the same subscription start.

## Device acceptance

| Account or action | Evidence to collect |
| --- | --- |
| Fresh U.S. sandbox customer | Tap **Redeem Offer Code** in the RevenueCat paywall and redeem one sandbox code. Apple displays one month free and then $7.99/month. Verify the exact SKU, `OnlyFast Pro` in RevenueCat, a successful sandbox webhook, authenticated sync, Track Trace and applicable Setup Assist. |
| Previously subscribed Apple account | Try a fresh sandbox code on an account with a prior subscription in **OnlyFast Memberships**. Apple should reject it under the new-subscriber rule. Apple documents one redemption per offer in production. Sandbox omits its per-account redemption cap, so this test cannot establish that cap. |
| Separate fresh account without a code | After the January 1 start, use ordinary Pro Monthly checkout. Confirm the separate 14-day introductory offer and monthly renewal terms. |
| Renewal and cancellation | With separate eligible accounts, let the sandbox term renew and cancel before renewal. Confirm the normal paid renewal event in the first case. In the second, confirm access through Apple’s verified expiry and loss of Pro afterward. Verify Restore Purchases after an external redemption. |
| Legacy account | Verify its existing Apple product, price and access without changing its subscription or purchase history. |

The sandbox Edge Functions need the same offer-verification implementation and an authorized App Store Server API key in the sandbox secret store. The existing RevenueCat integration already routes Apple sandbox events separately. Keep the TestFlight app on the isolated testing project. Use the native paywall draft containing the **Redeem Offer Code** action after it is cleared for the QA audience. [Apple sandbox offer codes](https://developer.apple.com/documentation/storekit/supporting-offer-codes-in-your-app) · [RevenueCat native redemption action](https://www.revenuecat.com/docs/tools/paywalls/creating-paywalls/supporting-offers)

## Supabase deployment handoff

The source of record is `supabase/functions/` on `main`. The reconciler, RevenueCat webhook and authenticated sync each supply the Apple offer verifier. Their `verify_jwt = false` settings in `supabase/config.toml` match production and leave authentication to the existing handlers. Use these entrypoints from the committed checkout for subsequent deployments. Compare each target's live source before uploading so changes outside the requested deployment stay in place. [Supabase function configuration](https://supabase.com/docs/guides/local-development/cli/config)

Production readback matched the three bundles uploaded for TULSA2027. The deployed bundles retain pre-existing differences from the checkout outside the campaign. All three retain the previously deployed shared RevenueCat helper. Sync and reconciliation also retain their earlier production handler baseline and use its corresponding verifier argument position. The webhook carries the legacy trial enrollment path. Keep those differences in view when reviewing a later full production deployment.

| Production function | Verified version |
| --- | --- |
| `billing-2027-sync` | 6 |
| `billing-2027-revenuecat-webhook` | 10 |
| `billing-2027-reconcile` | 6 |

For the isolated testing project, run the following command from the checkout. It writes an offline plan with source and per-file SHA-256 fingerprints for the same three functions.

```sh
node scripts/prepare-tulsa2027-sandbox-functions.mjs
```

After access is restored, verify the testing project ref `mfzajhnfonrfuiwxgvhe` and review the live versions before using `tmp/tulsa2027-sandbox-functions.plan.json`. Use only the three listed entrypoints and their source files with the existing handler authentication and synthetic-account allowlist. Verify that the testing secret store has `BILLING2027_APPLE_SERVER_KEY_ID`, `BILLING2027_APPLE_SERVER_ISSUER_ID`, and `BILLING2027_APPLE_SERVER_PRIVATE_KEY_B64` for the approved App Store Server API key. Read back the three functions after deployment and confirm unauthorized requests are rejected before an authorized TestFlight transaction.

## Release the public batch

Wait for Apple product approval, successful device acceptance, and the scheduled January rollout controls for new-product ingestion and 2027 access. In App Store Connect, open **View All Subscription Pricing → Offer Codes → TULSA2027 → Create Custom Codes**. Create one custom batch with code `TULSA2027`, **25,000** redemptions, and an expiration of **February 1, 2027**. Apple expires the code at **12:00 a.m. Pacific** on that date. The custom batch may become redeemable shortly after creation, so create it at the approved campaign release time.

Compare the App Store Connect link with the [expected Apple URL](https://apps.apple.com/redeem?ctx=offercodes&id=6792149373&code=TULSA2027). Verify it on an eligible iPhone before distributing it in ads or QR codes. An Apple landing page alone cannot verify redemption, eligibility or access. [Apple distribution instructions](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-subscription-offer-codes/)
