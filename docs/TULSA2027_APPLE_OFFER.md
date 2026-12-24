# TULSA2027 Apple offer

The public code is pending App Store Connect configuration and device verification. The offer uses OnlyFast 2027 Pro Monthly (`app.onlyfast.2027.pro_monthly`) in the **OnlyFast Memberships** subscription group. The U.S. renewal is $7.99/month.

## Apple configuration and QA paywall

App Store Connect has the `TULSA2027` offer on Pro Monthly in all 175 storefronts. It provides one month free to new subscribers, renews automatically, and replaces the introductory offer on that subscription start. The separate U.S. 14-day introductory offer remains scheduled for January 1, 2027. Ten sandbox codes have been generated. Apple expires them at **12:00 a.m. Pacific on January 1, 2027**, so use them by the end of December 31 Pacific time. [Apple offer setup and expiration](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-subscription-offer-codes/)

RevenueCat published **Redeem Offer Code** on revision 13 of the **OnlyFast 2027 — QA** paywall. The button opens Apple's native redemption sheet. The QA offering is `onlyfast_2027_v1`, and the default offering is `onlyfast_monthly_v1`. [QA paywall](https://app.revenuecat.com/projects/79983fe3/paywalls/pwde662b1cfcff4d6c/builder) · [RevenueCat native redemption action](https://www.revenuecat.com/docs/tools/paywalls/creating-paywalls/supporting-offers)

## App Review handoff

All four 2027 subscriptions were submitted for App Review. App Store Connect reported `WAITING_FOR_REVIEW` for Pro Monthly on December 22. The sandbox codes support testing while Apple reviews the product. [Apple sandbox product availability](https://developer.apple.com/documentation/technotes/tn3186-troubleshooting-in-app-purchases-availability-in-the-sandbox)

Suggested review note to append to the existing notes for this product after completing sandbox acceptance:

> OnlyFast 2027 Pro Monthly (`app.onlyfast.2027.pro_monthly`) is a U.S. $7.99/month auto-renewable subscription. Sign in with the review account supplied in App Review Information, then open Upgrade and select Pro Monthly in the Apple checkout. Pro includes Track Trace and the applicable Setup Assist features. Checkout also provides Restore Purchases. Apple manages the scheduled 14-day introductory offer for eligible subscribers and the separate Tulsa offer-code terms. The Tulsa offer is one month free, followed by standard monthly renewal unless canceled, and cannot be combined with the introductory offer on the same subscription start.

## Device acceptance

Complete the testing deployment below before using a sandbox code. Then follow these steps on a dedicated iPhone.

1. In [App Store Connect](https://appstoreconnect.apple.com/apps/6792149373/testflight), use **OnlyFast → TestFlight → Internal Testing**. Install the signed **OnlyFast 2027 isolated QA** build assigned to the tester. Verify the build opens `onlyfast-apple-qa-apex88vents-projects.vercel.app` inside the OnlyFast app and connects to testing project `mfzajhnfonrfuiwxgvhe`. A build that opens the production site is unsuitable for this test. [Apple internal testing](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/)
2. Install the build while signed in to **Media & Purchases** with the Apple account that accepted the TestFlight invitation. On the iPhone, go to **Settings → [your name] → Media & Purchases → Sign Out**. Open **Settings → Developer → Sandbox Apple Account → Sign In** with a fresh U.S. Sandbox Apple Account from **App Store Connect → Users and Access → Sandbox → Testers**. If **Developer** is missing, enable **Settings → Privacy & Security → Developer Mode**. [Apple TestFlight sandbox sign-in](https://developer.apple.com/documentation/storekit/testing-in-app-purchases-with-sandbox)
3. Sign in to OnlyFast with the designated synthetic QA account. In **Upgrade → Verify store access**, confirm that server verification succeeds and there is no active store subscription. In RevenueCat, check the exact synthetic customer and confirm `onlyfast_2027_v1` is its offering override. If the customer is new, have it sign in and verify store access before assigning the override to that individual customer. Reopen OnlyFast to load the offering. [RevenueCat customer offering overrides](https://www.revenuecat.com/docs/tools/paywalls/testing-paywalls#3-override-a-customers-default-offering)
4. Go to **Upgrade → Open sandbox store plans → Redeem Offer Code**. Enter one unused one-time code from App Store Connect's **Sandbox Codes** batch. Confirm the Apple sheet identifies the sandbox environment, Pro Monthly, one month free, and U.S. renewal at $7.99/month. The offer reference name `TULSA2027` is used in the server record. For a separate external redemption test, use **Settings → Developer → Sandbox Apple Account → Manage → Initiate Transaction → Offer Codes** and a different eligible sandbox account with a different unused code. [Apple sandbox redemption](https://developer.apple.com/documentation/storekit/supporting-offer-codes-in-your-app)
5. Return to OnlyFast under the same synthetic QA account. Tap **Verify store access**. If Apple shows redemption but access is pending, tap **Restore sandbox purchases**, then verify again. Confirm Pro access and open Track Trace and Pro Setup Assist. In RevenueCat, check that the transaction was recorded as `SANDBOX` for `app.onlyfast.2027.pro_monthly` with the synthetic account. In the sandbox webhook delivery and testing subscription status, match the same transaction and Apple expiry. Keep codes, complete transaction payloads, credentials, and receipts out of shared evidence.

| Account or action | Evidence to collect |
| --- | --- |
| Fresh U.S. sandbox customer | Tap **Redeem Offer Code** in the RevenueCat paywall and redeem one sandbox code. Apple displays one month free and then $7.99/month. Verify the exact SKU, `OnlyFast Pro` in RevenueCat, a successful sandbox webhook, authenticated sync, Track Trace and applicable Setup Assist. |
| Previously subscribed Apple account | Try a fresh sandbox code on an account with a prior subscription in **OnlyFast Memberships**. Apple should reject it under the new-subscriber rule. Apple documents one redemption per offer in production. Sandbox omits its per-account redemption cap, so this test cannot establish that cap. |
| Separate fresh account without a code | After the January 1 start, use ordinary Pro Monthly checkout. Confirm the separate 14-day introductory offer and monthly renewal terms. |
| Renewal and cancellation | With separate eligible accounts, let the sandbox term renew and cancel before renewal. Confirm the normal paid renewal event in the first case. In the second, confirm access through Apple’s verified expiry and loss of Pro afterward. Verify Restore Purchases after an external redemption. |
| Legacy account | Verify its existing Apple product, price and access without changing its subscription or purchase history. |

### Signed transaction evidence

Use the initial sandbox transaction ID from the same RevenueCat event with Apple's sandbox **Get Transaction Info** endpoint. Verify the returned `signedTransactionInfo` and confirm the bundle is `app.onlyfast`, the environment is `Sandbox`, the product is `app.onlyfast.2027.pro_monthly`, the offer type is `3`, the offer identifier is `TULSA2027`, and the discount type is `FREE_TRIAL`. Match the signed transaction ID, purchase time and expiry to the RevenueCat entry. If RevenueCat reports a regular access period and OnlyFast grants Pro through its normal receipt path, record a successful signed lookup separately. [Apple Get Transaction Info](https://developer.apple.com/documentation/appstoreserverapi/get-transaction-info) · [Apple offer types](https://developer.apple.com/documentation/appstoreserverapi/offertype)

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

The authenticated Supabase dashboard can open the testing project `mfzajhnfonrfuiwxgvhe`. Its Edge Function secret list did not contain `BILLING2027_APPLE_SERVER_KEY_ID`, `BILLING2027_APPLE_SERVER_ISSUER_ID`, or `BILLING2027_APPLE_SERVER_PRIVATE_KEY_B64` as of December 22. Provision the approved Apple In-App Purchase key in this project's **Edge Functions → Secrets**. Use the key ID and issuer ID, and base64-encode the complete `.p8` text for the third value. Check the separate `BILLING2027_RECONCILE_AUTHORIZATION` worker credential if testing reconciliation.

Before using `tmp/tulsa2027-sandbox-functions.plan.json`, review the live versions. The QA sync bundle has an older sandbox handler and catalog, and its sandbox trial evidence helper differs from the checkout. Preserve those QA-specific differences when applying the TULSA2027 changes. Update only the three listed functions and keep the existing handler authentication and synthetic-account allowlist. Read back the three functions after deployment and confirm unauthorized requests are rejected before an authorized TestFlight transaction.

## Release the public batch

Wait for Apple product approval, successful device acceptance, and the scheduled January rollout controls for new-product ingestion and 2027 access. In App Store Connect, open **View All Subscription Pricing → Offer Codes → TULSA2027 → Create Custom Codes**. Create one custom batch with code `TULSA2027`, **25,000** redemptions, and an expiration of **February 1, 2027**. Apple expires the code at **12:00 a.m. Pacific** on that date. The custom batch may become redeemable shortly after creation, so create it at the approved campaign release time.

Compare the App Store Connect link with the [expected Apple URL](https://apps.apple.com/redeem?ctx=offercodes&id=6792149373&code=TULSA2027). Verify it on an eligible iPhone before distributing it in ads or QR codes. An Apple landing page alone cannot verify redemption, eligibility or access. [Apple distribution instructions](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-subscription-offer-codes/)
