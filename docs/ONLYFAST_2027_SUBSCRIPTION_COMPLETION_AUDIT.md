# OnlyFast 2027 — subscription completion audit

> The [November 30 Pro price audit](./ONLYFAST_2027_PRO_GRANDFATHERING.md) supersedes this checkpoint's fixed calendar term for Pro. It records the verified current prices, the local continuity changes and the outstanding release gates.

Audit date: **November 25, 2026, America/Los_Angeles**. Provider reads occurred on November 26 UTC. Target: OnlyFast 1.2 / 2027 rollout, with the existing specification's January 1, 2027 launch boundary.

> **Phase 4A implementation update:** the customer-facing subscription interface is now completed locally with purchase holds intact. See section 13 for the implementation, 947-test regression result, local preview and remaining provider dependencies. Sections 1–12 preserve the original audit checkpoint; their UI completion findings are superseded by section 13.

**Decision: substantial subscription policy work is complete in isolated testing; the 2027 purchase and subscriber rollout is not release-ready.** The correct prices, tier limits, retention rules, migration engine and eight native acquisition mappings exist. Provider ingestion deployment, a verified 2027 stock paywall/purchase flow, consistent customer-facing screens, real store acceptance and production migration preparation remain outstanding.

This was an audit only. The only new repository deliverable is this report. No subscription implementation, archive integration, Track Trace source, billing configuration, customer record, environment setting or production database was changed. No commit, staging, push, deployment, purchase, restore, subscriber sync, cohort capture or migration was performed. Standalone OnlyLaps was not accessed or edited.

## 1. Evidence and boundaries

| Evidence | Current observation | Boundary |
| --- | --- | --- |
| Git | Primary checkout; `develop/onlyfast-2027`; HEAD `0ff43881de7b06b2f71e9654c1e2d58422c9e5e4`; remote `Apex88Vent/onlyfast` | Read-only `git ls-remote` returned the same branch HEAD. No branch/worktree switch, fetch, commit or push. |
| Specifications | Phase 1, Phase 1B correction, Phase 3B implementation/hosted acceptance, Phase 3D and Phase 3E reports; current catalog and policy source | Phase 1's original two scans/month is superseded by **two per race weekend**. Dated reports are not current deployment authority. |
| RevenueCat | Actual discovered OnlyFast project `proj79983fe3`; complete apps/products/entitlements/offerings/webhooks and entitlement-product lists; fresh store reads for all eight 2027 products; three credential validations | No customer profiles, individual subscriptions, receipt histories, secrets, writes or transactions. A stale connector hint named another project; discovery resolved the correct project. |
| Supabase | Only **testing account**, project `mfzajhnfonrfuiwxgvhe`, organization `wxswxtsewczfijycqnwi`, `ACTIVE_HEALTHY`; environment marker agrees | Read-only management/catalog/configuration and aggregate queries. Primary/production Supabase was not used. |
| Hosted testing state | Phase 3B, compatibility repair and Phase 3E migrations installed; limits, registry, private RLS and public RPC grants inspected | No hosted fixture writes or provider calls through Edge Functions. Installation history is not proof that provider routes are deployed. |
| Local regression | Fresh **922 passed, 0 failed, 0 skipped** | Synthetic unit/mounted tests and disposable local PostgreSQL engines; no physical-device or genuine store acceptance. |
| Production release state | Repository safeguards and RevenueCat routing inspected | Production Vercel environment values, installed mobile binaries, production Supabase schema, live Stripe catalog/portal and customer renewal prices were not re-audited. |

Canonical implementation references: `src/lib/membership.ts`, `src/lib/subscription2027Catalog.ts`, `src/lib/billing2027State.ts`, `src/lib/subscription2027Billing.ts`, `src/lib/subscription.ts`, `supabase/functions/_shared/subscription-catalog-2027.ts`, `billing2027-handlers.ts`, `revenuecat-sandbox-2027.ts`, and the reviewed artifacts under `supabase/testing-2027/`.

## 2. Working tree inventory — before the audit document

The initial tree contained **21 uncommitted paths: 16 modified and 5 untracked**, with no staged changes. All are listed below; this report adds one further untracked document.

| Group | Exact paths | Meaning / checkpoint treatment |
| --- | --- | --- |
| Regression corrections | `.gitattributes` (untracked); `tests/nativeAdSettings.mjs`; `tests/setupAssistTrackUpdates.mjs`; `docs/ONLYFAST_2027_REGRESSION_FAILURE_AUDIT.md` | Narrow LF rules, mounted loader/cleanup repairs and preserved diagnostic/correction evidence. Keep as a reviewable correction group. |
| Archive artifact byte corrections | `supabase/testing-2027/phase2-archives.sql`; `phase2-archives-install.sql`; `track-trace-history-access.sql` | All three reside in the same testing directory. Each working file is **byte-for-byte equal to its HEAD blob**. Status reflects prior checkout line-ending correction, not new archive logic. |
| Subscription artifact byte corrections | `supabase/testing-2027/phase3b-products.plan.json`; `phase3b-subscriptions-install.sql`; `phase3b-subscriptions-retention.sql`; `phase3b-subscriptions-verify.sql` | Also byte-for-byte equal to HEAD, including reviewed SHA-256 values. No pending semantic subscription SQL change in this diff. |
| Lap-driven review source | `src/features/track-trace/views/SessionDetailPage.tsx`; `src/features/track-trace/views/RecordedLapReview.tsx` (untracked); `tests/trackTraceLapDrivenReview.test.ts` (untracked) | Existing uncommitted review implementation and its focused regression test; preserve together. |
| Track Trace QA | `qa/automation/build-track-trace-beta-preview.mjs`; `qa/automation/track-trace-beta-browser.mjs`; `qa/automation/track-trace-navigation.mjs`; `qa/previews/track-trace-beta/data.ts` | Preview/test updates accompanying the review. |
| Track Trace documentation | `docs/ONLYFAST_2027_TRACK_TRACE.md`; `docs/ONLYFAST_2027_TRACK_TRACE_LAP_DRIVEN_REVIEW.md` (untracked); `docs/ONLYFAST_2027_TRACK_TRACE_LAP_BLUEPRINT_UI.md` (untracked) | Retain the foundation update, review report and pre-existing Blueprint/menu report. Review historical coverage before grouping the latter. |

The committed branch already contains the subscription and archive foundations. A status line alone must not be interpreted as a new migration. Raw HEAD-byte comparisons passed for all seven artifact paths above; their content is absent from the semantic `git diff --numstat`.

### Safe checkpoint recommendation — not executed

1. Preserve a recovery copy of the current binary diff and copy the five original untracked files separately, with this audit document added separately. A normal Git diff does not include untracked files. Retain existing stashes, worktrees, branches and backups.
2. After review/commit authorization, checkpoint the regression harness fixes and narrow `.gitattributes` policy using explicit paths. Include the correction report. Review the seven artifacts with raw hashes and the staged diff; do not regenerate SQL or rewrite manifests just to clear status.
3. Checkpoint the lap-driven review source, its new test, the four QA paths and its documentation as a cohesive Track Trace change. Review the Blueprint/menu report separately for the appropriate documentation checkpoint.
4. Checkpoint this subscription audit as documentation only. Keep any later subscription implementation in a distinct change, after its scope is approved. Keep pending archive integration distinct from subscription completion.
5. Before every eventual commit, inspect `git diff --cached --name-status`, `git diff --cached --stat`, the actual staged patch and whitespace checks. Run the relevant checks against that staged scope. Use explicit paths/hunks; avoid `git add .`, `git add -A`, repository-wide normalization, stash pop, reset or force operations.
6. Preserve ignored QA evidence, credentials and preview output outside commits. The checkout also has a large pre-existing tracked `.pnpm-store`; it must not enter a cleanup or unrelated dependency change. Do not add `tmp/`, `output/` or private QA material.
7. **Do not push these checkpoints under the present instruction.** A push may trigger a Vercel deployment, including a Preview deployment. Commit review and any later push/deployment authorization are separate decisions. No new branch or worktree is needed.

## 3. Sportsman / Pro / Factory specification parity

The current client catalog and installed testing limit table agree with the corrected 2027 contract. These are new-acquisition terms, not replacements for existing subscribers' provider prices.

| Contract | Sportsman | Pro | Factory | Audit status |
| --- | --- | --- | --- | --- |
| Monthly USD | $4.99 | $7.99 | $14.99 | Matches code and fresh US Apple/Google store prices. |
| Annual USD | No annual product | $60/year | No annual product | Pro annual is P1Y; unsupported annual tiers rejected. |
| Provider introductory offer | None configured | 14 days, eligible new subscribers, monthly or annual | None configured | Store configuration present; actual eligibility/transactions unproven. |
| Active racing classes | 1 | 1 | Unlimited | Server class guards; explicit class selection on Factory downgrade. |
| Active base setup slots | 2 | Unlimited | Unlimited | Server-enforced. |
| Active regular race setup slots | 5 | Unlimited | Unlimited | Retained locked active saves count; archive work releases active slots under its separate policy. Sessions are not extra slots. |
| Race setup edit window | 48 hours | Unlimited | Unlimited | Authoritative immutable creation clock. Viewing survives the lock; base templates do not use this timer. |
| Timing scans | 2 per race weekend | Unlimited | Unlimited | Not the legacy Rookie two/month allowance. |
| Setup Assist | 1 per race weekend | Unlimited | Unlimited | Existing reservation/usage enforcement reused. |
| Advertising | None | None | None | All three tier flags false. Testing build also disables native ads. |
| Full Track Trace / new recording / telemetry Setup Assist | Locked | Included | Included | Current server permission gate explicitly allows Pro/Factory. History is treated separately below. |
| Setup export, leaderboard contribution/badges, advanced profile | Disabled | Enabled | Enabled | Shared tier flags match. |
| Archives | Permanent retention; content/restoration requires upgrade | Access and restoration | Access and restoration | Implemented/testing-covered, separate archive release integration still must be preserved. |

Completed: catalog, shared limits, server usage/class/edit guards, no deletion to satisfy downgrade quotas, testing tier overrides protected by server grants, and canonical permission projection.

Partial: the production-facing plan selector still uses legacy `PLANS`; the complete 2027 plan/management component is added only in the testing Preview. Correct policy constants do not establish that every purchase or account screen is ready.

## 4. RevenueCat and stores — current read-only findings

RevenueCat contains three apps: Apple `app82192c9834`, Google `appd348665a60`, and Test Store `app589cba2036`. Both native apps identify `app.onlyfast`. The saved Apple App Store Connect key, Apple subscriptions key and Google service account all returned **valid** for the available credential checks. This resolves the older Apple credential-read blocker; it does not prove App Review approval or supply testing Edge Function credentials.

### 2027 products and actual store state

Fresh reads at approximately `2026-11-26T02:40:54Z`:

| Plan | Apple SKU | Google SKU/base plan | US price | Apple state | Google state |
| --- | --- | --- | --- | --- | --- |
| Sportsman monthly | `app.onlyfast.2027.sportsman` | `onlyfast2027sportsman:monthly` | $4.99/month | READY_TO_SUBMIT | monthly DRAFT |
| Pro monthly | `app.onlyfast.2027.pro_monthly` | `onlyfast2027promonthly:monthly` | $7.99/month | READY_TO_SUBMIT | monthly DRAFT |
| Pro annual | `app.onlyfast.2027.pro_annual` | `onlyfast2027proannual:annual` | $60/year | READY_TO_SUBMIT | annual DRAFT |
| Factory monthly | `app.onlyfast.2027.factory` | `onlyfast2027factory:monthly` | $14.99/month | READY_TO_SUBMIT | monthly DRAFT |

Apple returns `needs_action`; Google returns aggregate `ok` while its base plans are explicitly DRAFT. Neither proves public purchasability. Apple pricing covers 175 territories and Google 21 in these reads; launch-market coverage/localization still needs review. US availability flags are true, but do not override submission/base-plan state.

Apple Pro offers are FREE_TRIAL P2W, one period, scheduled from **January 1, 2027**. Google Pro offers `pro14day2027` are P14D free, one period, **DRAFT**, with `anySubscriptionInApp` acquisition targeting. Existing subscribers can be ineligible; changing interval/account/reinstall does not establish a new trial. Sportsman/Factory returned no introductory offers. Catalog `trial_duration:null` is not evidence that these store offers are absent.

Apple review screenshot records exist. Several review notes still say a screenshot is to be supplied. Review actual assets/notes and build consistency before submission; this audit did not certify screenshot content. No additional warnings field was returned by the eight reads.

### Entitlements, offering and paywall

| Area | Verified configuration | Remaining work |
| --- | --- | --- |
| Sportsman | `OnlyFast Sportsman` (`entlee92734805`), exactly the two Sportsman products | Preserve separation from Pro/Teams; verify real receipt to server projection. |
| Pro | `OnlyFast Pro` (`entl73664a0fc7`), four new Pro products plus seven retained legacy/Test Store attachments | Full list read with limit 100; no pagination gap. |
| Factory | `OnlyFast Teams` (`entlcd6b151566`), two new Factory products plus three retained legacy/Test Store attachments | Compatibility identifier is intentional. Customer-facing label must be Factory. |
| 2027 offering | `onlyfast_2027_v1` (`ofrng8a104c3869`), noncurrent; four packages, two correctly paired native products each | Select/deliver it through a reviewed tester-only stock Median flow; do not change global current during this audit. |
| 2027 packages | `$rc_custom_sportsman_monthly`, `$rc_monthly`, `$rc_annual`, `$rc_custom_factory_monthly` | Verify all four in the actual paywall, including annual selection and localized terms. |
| Current offering | Legacy `onlyfast_monthly_v1` remains current, with legacy Pro/Teams and attached paywall ID | No rollout switch occurred. Noncurrent offerings can still be enumerated; noncurrent is not an authorization control. |
| 2027 paywall | Offering response returned `paywall_id:null` | A correctly associated, published 2027 stock paywall was **not confirmed**. Null alone does not certify the absence of every dashboard paywall. No design publication audit or render was performed. |
| Test Store | Three legacy/general products; none dedicated to the four 2027 plans in the current catalog | Existing shared Test Store is not an isolated billing project or real native acceptance. Its “Yearly” product reports P1M and must not validate Pro annual. |
| Web app | No RC Billing app in the three-app list | Existing web architecture is Stripe; an RC web app is not required merely to complete that chosen path. |

### Current routing and testing backend

The sole returned webhook integration is `whintgrd6b6ff2503`, active, pointing to production Supabase's legacy `revenuecat-webhook`. **Its current environment filter is `production`**, with app/event filters null. This supersedes Phase 3E's dated observation of an unfiltered destination. No SANDBOX destination for `billing-2027-revenuecat-webhook` is configured in the returned list.

The filter is progress toward isolation, not end-to-end validation. Before any genuine testing purchase, verify sandbox delivery, retries and all sync entry points remain confined to testing, and supply a separate testing authorization secret. Do not invoke production sync as a sandbox test. The legacy Apple review sandbox exception is limited to its exact legacy products and is not the 2027 acceptance path.

Testing Supabase currently has:

- Phase 3B versions `20261115052857` and `20261115054325` installed.
- **Phase 3E installed as version `20261118005219`**, name `onlyfast_2027_phase3e_sandbox_billing_testing`.
- **20 registry entries**: 12 preserved legacy/history references plus all eight 2027 native mappings, enabled and duration-verified **for sandbox**. No new production acquisition registry rows or 2027 Stripe sandbox rows.
- Claims, provider states, provider events and protection records each count **0** in testing. These are testing aggregates, not production customer counts.
- RLS enabled on all nine inspected private billing tables; snapshot application, registry, cohort capture and trial evidence RPCs service-only. Own-account status/claim RPCs allow authenticated callers and deny anon.
- `billing2027_now()` returns real `now()`; no fixture clock remains installed.
- Active functions: `claim-2027-sportsman-trial` v1, `track-trace-setup-context` v2, `track-trace-overall-assist` v4. The claim route uses handler-level authentication despite gateway JWT verification being false.
- **Undeployed**: `billing-2027-sync`, `billing-2027-revenuecat-webhook`, `billing-2027-stripe-webhook`, `billing-2027-reconcile`.

Do not reinstall Phase 3E because a local artifact says “prepared_not_installed.” The local Phase 3E manifest/report and Phase 3D catalog-install status describe older preparation checkpoints; a current operational runbook must distinguish those immutable review artifacts from subsequently installed state. Provider credentials and function runtime environment were not exposed/verified by this audit, so “unverified,” not “definitely absent,” is the correct credential status.

## 5. Existing subscribers, migration and grandfathering

| Cohort / event | Implemented contract | Completion status |
| --- | --- | --- |
| Existing Rookie | Server-observed prelaunch eligibility; retain Rookie during transition, with an optional 30-day Sportsman claim | Testing engine installed. Production eligibility inventory/capture and launch communications not performed. |
| Claim window | `[2027-01-01T08:00:00Z, 2027-01-31T08:00:00Z)` | Exact half-open boundary; client cannot supply entitlement dates/eligibility. |
| Sportsman promotion | 720 hours from successful claim; retry returns original dates; no payment or automatic billing | SQL, authenticated handler and UI exist. No claims activated by this audit. |
| Unclaimed Rookie after window / expired promotion | Historical read-only unless another verified grant applies | Tested; not permission to delete data or silently start billing. |
| Existing paid Pro | Retain Pro functionality and original provider subscription | Exact legacy identifiers retained; do not move customers to Sportsman because an old price resembles $4.99. |
| Existing Team/Teams | Map functional access to Factory | Preserve original SKU/subscription/entitlement identity and renewal terms. Production conversion not activated here. |
| Twelve-month protection | January 1, 2027 through January 1, 2028; private evidence ledger | Engine implemented/testing-covered; no production subscriber reconciliation or individualized rate certification performed. |
| Incomplete grandfather evidence | Candidate/pending reconciliation, not fabricated original price | RevenueCat subscriber snapshots can lack original lineage and paid currency/amount; corroborated provider evidence is needed. |
| Cancel auto-renewal | Keep valid paid/trial access until verified paid-through/expiration | Source/test-covered; real renewal/cancel/grace/refund acceptance still required. |
| Protection end | Does not terminate a valid paid subscription or schedule an automatic price increase | No automatic price-change/cancellation operation exists in the prepared 2027 engine. Notices/consent and later pricing decisions remain separate work. |
| Multiple paid sources | Highest verified functional access; do not cancel losing source | Cross-provider conflict handling tested; prevent duplicate purchases in final UI. |
| Alias / account transfer | Quarantine conflicting ownership and TRANSFER events | Deliberate fail-closed behavior. Operational ownership-resolution workflow remains incomplete. |
| Factory downgrade | Require one class selection; retain other classes/setups with write restrictions | Implemented and tested; provider-effective-date/device UX still needs acceptance. |

Production migration is **not complete or activated**. Testing installation must not be represented as a production subscriber migration. A separately scoped read-only production cohort reconciliation is needed before release: provider/source, exact legacy SKU/Price, original lineage, currency/amount/unit, paid-through period, existing promotions, unresolved history and overlapping subscriptions. This audit did not inspect individual paid subscribers.

Legacy Stripe history includes two disabled unresolved archived Teams Price mappings (`stripe_historical_teams_8` and `_10`). Resolve whether subscribers use them before changing access ingestion. A nominal catalog price or UI label cannot establish a customer's protected renewal amount.

Rookie eligibility depends on **prelaunch server evidence**. Reconcile and preserve that evidence before January 1; the code refuses to manufacture prelaunch observations after the cutoff. This is a calendar-sensitive release dependency, not authorization to capture production cohorts now.

## 6. Track Trace entitlement and historical-data audit

| Requirement | Evidence / result | Release boundary |
| --- | --- | --- |
| Sportsman locked | Landing entry uses verified `can_record` to show lock/upgrade; paid menu route remains gated | Saved-history link remains available intentionally. A visible lock does not erase owned history. |
| Pro and Factory full access | Installed `track_trace_enabled()` explicitly checks current server tier in `('pro','factory')` | Includes session preparation/independent recording, saved/community circuit selection and review; exact setup links preserved. |
| Downgrade/expiration retains history | Separate owner-scoped read policy and paid write/record policy | Existing circuit history remains readable where parent/archive permissions allow it. Archives remain a separate paid-access rule. |
| Unauthorized writes blocked | RLS, write triggers and current-tier checks on create/modify/link/provider actions | UI/localStorage/metadata does not grant permission. |
| Subscription changes reflected | Membership refresh/resume/expiry lifecycle; query keys include account/membership revision; permission polling; database rechecks every protected operation | Real webhook-to-device propagation cannot be certified while provider routes remain undeployed. UI cache is not the security boundary. |
| Ownership / circuit-only | Cross-account and Gumball/open-route denials retained | Community track readability does not expose private session telemetry or give another user edit rights. |
| Existing calculations/UI | Review and recorder work preserved | No Track Trace changes made by this audit; physical GPS validation remains outside synthetic subscription tests. |

Relevant regression sources include `trackTraceDatabase.test.ts`, `trackTraceTelemetryReadDatabase.test.ts`, `trackTraceOverallSecurity.test.ts`, `archive2027Security.test.ts`, `billing2027Permissions.test.ts` and the navigation/isolation tests. Sportsman history access is an explicit distinction from access to new recording and from access to archived parent contents.

## 7. Subscription UI completion

| Surface | Completed | Partial or missing |
| --- | --- | --- |
| 2027 plan cards | Sportsman/Pro/Factory terms, monthly/annual Pro switch, eligible trial disclosure, renewal/cancel explanation | Purchase buttons intentionally disabled; displayed USD is not a localized store quote. |
| Own-account management | Provider, interval, verified expiration/trial billing date, promo dates, grandfather/candidate status, store management links | Testing-only component; no complete 2027 account Settings integration or actionable production purchase/restore flow. |
| Onboarding / plan selection | Existing authentication, selection persistence, duplicate submission/account-switch protections | `PlanSelection.tsx` adds the 2027 component in Preview **alongside** its legacy selector/test gate. It is not a finished replacement rollout. |
| `/upgrade`, `/pricing`, `/checkout` | Existing routes reuse `Upgrade.tsx`; locks lead to this pathway | Signed-out copy still says Teams/Pro/Rookie. Production selector uses `PLANS` ($5 Pro, $8 Teams, free Rookie); these must not be mistaken for 2027 acquisition prices. |
| Comparison | Existing reusable comparison UI | `MembershipComparison.tsx` still compares legacy `PLANS`. |
| Account Settings | Existing provider cancellation routing, store links, Stripe portal, deletion warning | Sportsman/Factory/read-only can fall through the legacy “free Rookie” explanatory copy. “Upgrade to Teams,” legacy feature summaries and expiry copy need 2027-aware treatment. |
| Native controls | Stock Median controller, authenticated UUID, serialization, timeout/account protection, explicit restore and authoritative server confirmation | Labels/preflight package selection still describe Pro/Teams. The running native sync calls legacy `sync-revenuecat-subscription`, not the undeployed 2027 flow. Four-plan/annual selection is not complete. |
| Web controls | Legacy Stripe upgrade/portal/success confirmation retained | No four-option 2027 checkout selection, acquisition Price registry or 2027 portal acceptance. Native builds must continue suppressing external web checkout. |
| Downgrade / restore | Server class restrictions, historical read access, provider management instructions, legacy restore controls | Real 2027 provider downgrade timing, class selection, restore and cross-account recovery still need complete UI/acceptance. |
| Preview copy | Permission inspector accurately disallows purchases | `subscription2027Catalog.ts` and `Phase2027Preview.tsx` retain “timing integration in progress”; the latter also retains an old testing-database-awaiting message. Update release copy only in a future implementation task. |

Do not blindly replace every legacy label globally: historic receipts/provider identity and legacy customer terms must remain accurate. Update acquisition and effective-access presentation deliberately while preserving provider identifiers.

## 8. Web / iOS / Android readiness

| Platform | Ready foundation | Remaining launch blockers | Verdict |
| --- | --- | --- | --- |
| iOS | Stock Median path; valid saved credentials; four correctly priced products/durations; scheduled two-week Pro offers | Products READY_TO_SUBMIT, review/build/assets and group change behavior unverified; 2027 paywall delivery, isolated backend sync, genuine TestFlight/device purchase/restore/trial/lifecycle acceptance | **Not ready** |
| Android | Stock Median path; valid service credentials; four correctly priced base plans; two-week Pro offers | All base plans/offers DRAFT; 21-market coverage review; 2027 paywall/annual selection, isolated sync/webhook, genuine Play license/internal-track acceptance | **Not ready** |
| Web | Existing Stripe checkout/portal/legacy sync preserved; sandbox 2027 lifecycle mapper and security tests | Decide/confirm 2027 acquisition scope; exact new test/live Price mapping, checkout and portal configuration, signed lifecycle/risk handling, end-to-end acceptance and production release adapter | **Not ready for 2027 purchases** |

RevenueCat readiness is **catalog/entitlement prepared, purchase rollout incomplete**. A valid store credential is not a deployed server subscriber-read credential. No dedicated RC Billing web app is required if Stripe remains the web provider.

The 2027 Stripe handler already checks signature age, refetches current subscriptions, accepts modern/legacy invoice references, verifies test account identity and deduplicates/stale-checks database events. It explicitly returns a review-required response for refunds, disputes and early fraud warnings; that operational policy remains missing. Its API-version pin (`2026-10-28.endive`) needs compatibility acceptance for the selected release version, not an unrelated upgrade during this audit. Legacy production handlers are separate and must not inherit sandbox fixes by assumption. Web launch review must also confirm tax behavior/registrations and displayed total/renewal terms; no tax configuration was inspected or changed here.

## 9. Holds and release safety

**Verified disabled in the 2027 build:** RevenueCat master/Android/iOS flags, public native keys, native advertising flag; external checkout hidden. Preview branch/target/exact testing URL and schema-marker checks remain. Production-target 2027 builds are rejected. Purchase cards remain disabled. The provider deployment plan defaults billing and isolation attestations to false, leaves the tester allowlist empty and records deployment/transactions as unauthorized. Four provider routes are in fact absent from testing.

**Important qualification:** `NATIVE_PURCHASES_READY` in the shared legacy controller is **true**, reflecting the earlier stock Median release work. It is not a global false hold. The effective 2027 purchase hold comes from the forced Preview flags and disabled UI. Several old documents/QA plans still mention a false source constant. Do not report every historical hold as false or change that shared constant to satisfy an audit checklist. Production environment flags and installed binaries were not inspected, so a blanket claim that all live purchasing/advertising is disabled would be unsupported.

Reviewed preparation artifacts still contain `installation_authorized:false` / `deployment_authorized:false`. These are inert safety/review records, not proof the testing schema was never installed; Phase 3B and Phase 3E are already installed. They do not authorize any fresh install or deployment. CI for this branch states no deployments/secrets/database/billing credentials. Existing build isolation is not a production release plan: do not merge Preview-only configuration or run a bulk `supabase db push` against production.

No production activation was attempted. The current user prohibition on deployment also excludes a Git push that would trigger one.

## 10. Testing and unverified acceptance

Fresh command: `node --experimental-strip-types qa/automation/runner.mjs regression --env local`.

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Unit | 805 | 0 | 0 |
| Mounted | 94 | 0 | 0 |
| Database | 23 | 0 | 0 |
| **Total** | **922** | **0** | **0** |

Evidence: `tmp/qa-automation/2026-11-26T02-41-48.099Z-57b1be77-928f-415b-8398-6ffa9cb24557/report.json`, with TAP files alongside it. Finished November 25, 2026 at 6:43 PM Pacific. This matches the requested clean baseline. Runner removes remote/provider credentials for local regression; database checks use disposable engines.

Coverage reviewed includes tier/quota/edit limits and legacy preservation; isolation/production-build rejection; private grants and ownership; Rookie atomic claim/date boundaries; account switching and cached grant expiry; exact eight-product mapping; wrong entitlement/base-plan/environment denial; trials, restore, cancellation, conversion, grace, refund/expiry fixtures; accelerated trial evidence and callback corroboration; signature/replay/dedup/stale events; grandfather evidence; downgrade class choice; archives/retention; Track Trace read/write/circuit security; and existing native/store navigation.

Tests inspect inert hash-pinned installation artifacts; they do not reinstall hosted migrations. Prior hosted/mobile browser results are dated supporting evidence in Phase 3B/3D and Track Trace reports, not new checks claimed by this audit. No additional source tests were added for this documentation-only task.

Still required: real Apple/Google transaction and restore; eligible/ineligible introductory offers and first paid conversion; genuine webhook fields for accelerated trials; renewals/grace/refund/revocation; provider-effective upgrade/downgrade; app restart/resume/offline/account switching; localized pricing/legal/restore visibility; mobile/desktop onboarding and Settings with canonical 2027 states; end-to-end entitlement propagation and denied stale writes. Physical GPS, store binaries and individual protected renewal amounts were not validated.

## 11. Release blockers and recommended implementation order

| Priority | Blocker | Concrete completion criterion |
| --- | --- | --- |
| P0 | Production migration/evidence plan absent | Reviewed production cohort inventory, exact legacy identifier/price/lineage reconciliation, retention baseline, notice/consent plan and reversible permission rollout; no customer moved to a new SKU. |
| P0 | Provider ingestion not deployed/validated | Approved testing credentials/isolation; four individually reviewed testing routes and sandbox destination; genuine events reach testing only and server-confirmed access follows. |
| P0 | Purchase UI still legacy / 2027 paywall unconfirmed | Stock Median four-plan flow, annual option, localized terms and correct canonical sync; customer-facing 2027 onboarding/upgrade/Settings, with no disabled placeholder presented as a purchase. |
| P0 | Store approval/activation and device acceptance outstanding | Apple submission/review and Google base-plan/offer release preparation plus approved sandbox acceptance; no activation merely to clear this audit. |
| P0 for web acquisition | 2027 Stripe checkout/portal/catalog and risk policy incomplete | Exact acquisition mappings and real sandbox lifecycle/portal/risk acceptance; protect legacy customer Prices and provider ownership. |
| P1 | Migration operations incomplete | Candidate evidence reconciliation, unresolved Stripe legacy Prices, aliases/transfers, overlapping providers, billing failure support and monitoring runbooks. |
| P1 | Dated state artifacts conflict with installed/current state | Current operational inventory names installed Phase 3E version, existing production-only webhook filter, genuine holds and deployment gaps without rewriting historical evidence. |
| P1 | Release packaging and retained data safety | Reviewed production-specific build/server plan, archive/Track Trace compatibility and explicit install/deploy/activation gates, plus independent rollback of frontend/ingestion without deleting billing/history. |

### Phased completion plan — future work, not authorization

1. **Checkpoint and reconcile documentation.** Review the groups in section 2. Establish one current readiness ledger distinguishing source, installed testing schema, deployed functions, provider configuration and real acceptance. Preserve the 922 baseline and existing archive/Trace work.
2. **Finish coherent 2027 customer UI locally.** Reuse the stock Median controller and existing routes; wire canonical plan/provider state through onboarding, comparison, upgrade, account, restore and downgrade presentation. Keep purchase holds. Preserve grandfathered labels/terms where historical identity matters.
3. **Complete isolated provider plumbing.** Do not reapply installed Phase 3B/3E. Review current testing fingerprints/permissions, approve minimal testing credentials and routing, deploy only credential-complete functions and establish the sandbox destination. Prove event/sync isolation before transactions.
4. **Complete provider catalog/paywall/web preparation.** Review the 2027 stock paywall association/publication plan, Apple/Google release metadata/markets/trial eligibility and native test profile. If web acquisition is in 1.2, finish four-option Stripe catalog/checkout/portal and risk policy in sandbox. No live edits without separately reviewed scope.
5. **Run genuine acceptance.** Approved synthetic accounts only, real iPhone/TestFlight and Android internal/license testing, plus web sandbox; validate all section 10 gaps, server permission revocation, history retention and provider price/interval evidence. Retain the full 922 regression baseline and perform focused mobile/desktop browser checks after UI changes.
6. **Prepare production migration before the evidence cutoff.** Separately authorize the read-only cohort reconciliation, then review preservation hashes, grandfather evidence, Rookie prelaunch capture, communications, operational exceptions and production-specific contracts. Do not copy the testing project wholesale or bulk-apply testing artifacts.
7. **Review release and activate in stages only when separately requested.** Approved production changes, releases and provider activation must follow demonstrated readiness and a rollback plan. Monitor subscription mismatch, webhook failure, purchase/restore failure, class restrictions and retention. Keep original subscriptions/provider renewal settings intact; protection expiry is not an automatic price-change job.

## 12. Deliverable and preservation

Changed by this audit: **`docs/ONLYFAST_2027_SUBSCRIPTION_COMPLETION_AUDIT.md` only**. All 21 pre-existing uncommitted paths remain owned by their existing work. The final SHA-256 comparison verified **all 19,992 existing files unchanged, none missing**, and Git status added only this document. Evidence is retained under ignored `tmp/subscription-completion-audit/preservation.json`. No implementation was performed.

## 13. Phase 4A — customer subscription interface completion

Implemented locally November 25, 2026 Pacific, on `develop/onlyfast-2027`, preserving the pre-existing working tree. **No commit, push, deployment, migration, provider configuration change or real billing operation occurred.** This section records the separately authorized implementation after the audit above.

### Completed screens and behavior

| Surface | Phase 4A result |
| --- | --- |
| Plan selection | Exactly three acquisition choices: Sportsman, Pro and Factory. Uses `PLANS_2027`, `SUBSCRIPTION_2027` and shared tier limits. No second entitlement catalog. Sportsman $4.99/month; Pro $7.99/month or $60/year; Factory $14.99/month. |
| Pro interval and offers | Monthly/annual selection updates both amount and the card's actual period label. Trial wording is conditional on provider eligibility and actual authorization; selecting an interval never grants a trial. Existing renewal prices are not inferred from acquisition prices. |
| Features/comparison | Correct class, active-slot, edit-window, per-weekend scan/Assist, advertising and Track Trace differences. Additional export, leaderboard, profile, archive and historical-data restrictions remain visible through the canonical comparison. |
| Onboarding | Existing discipline → car class → subscription → landing callbacks and persistence are retained. The 2027 plan step replaces the old selector instead of adding cards above it. Continue rechecks server status and required class selection; it does not select a paid tier or save a Rookie preference. |
| Upgrade/pricing/checkout | Existing `/upgrade`, `/pricing` and `/checkout` routes reuse the 2027 selection. Official OnlyFast logo, colors and the Pro Track Trace benefit are present. Signed-out visitors can view the three plans without requesting account data. |
| Account Settings | The 2027 subscription section reads canonical own-account billing/access state. Effective tier, provider, verified interval/date/trial, protection status, plan-change guidance and provider management pathways replace the old free-Rookie fallback. Existing non-2027 UI remains separate. |
| Existing Pro/Teams | Original provider plan identity remains readable. Teams displays effective Factory functionality without changing its original SKU or `OnlyFast Teams` entitlement. Canonical current-provider facts take precedence over historical provider dates. Unknown intervals/dates/prices remain explicitly unknown. |
| Upgrades/downgrades | Sportsman↔Pro, Sportsman↔Factory and Pro↔Factory have comparison/guidance states. All provider change actions remain disabled. Factory downgrade guidance explains the required remaining class and retained history. Sportsman restrictions remain visible. |
| Required class selection | A selector appears only when the existing account-access RPC reports `selection_required`. It uses the existing authenticated class-change workflow, then verifies the server's returned class/selection state before allowing continuation. It does not initiate a downgrade or delete other classes. |
| Rookie transition | Existing server eligibility/window controls visibility. Optional 30-day Sportsman claim, January claim dates and no automatic billing remain unchanged. Duplicate clicks are guarded. Failed or stale responses never manufacture eligibility or success. |
| Preview inspector | Existing offline permission inspector retains its non-mutating inspection workflow; catalog copy is current and Pro annual inspection is available. It no longer says the already installed testing backend is still awaiting creation. |

Sportsman has no new Track Trace recording; Pro and Factory retain full Track Trace access. Saved telemetry follows existing ownership/archive rules. **No Track Trace recorder, analysis, Lap Blueprint, BETA badge, entitlement definition or archive integration file was modified in Phase 4A.**

### Client safety and integration boundaries

- `readSubscription2027Account` combines the existing own-account billing contract, raw provider identity and account-access RPC. It verifies authenticated identity around reads and rejects foreign legacy rows. Session verification continues to use the existing [Supabase getUser contract](https://supabase.com/docs/reference/javascript/auth-getuser).
- Account-owned render state, request generations and auth-change invalidation reject late responses, including A → B → A. Sign-out clears account management immediately. A browser-discovered signed-out null-state crash was corrected and is covered by a new test.
- The existing promotion request now explicitly carries its initiating account's captured JWT. The body remains empty. An SDK identity change during the request cannot cause it to use the new account's token, and a changed account cannot receive a success display.
- The class selector calls the existing `changeActiveClass` client with its expected account ID. No class or subscription policy was reimplemented.
- All acquisition, paid plan-change and native restore controls remain held. There is no new payment controller, store SDK, provider purchase call, legacy sync workaround or web checkout activation. Actual wrapper context is distinguished from the Preview's forced external-payment visibility flag.
- Apple/Google original-provider management links remain available. Existing web billing is still managed through Stripe's original portal pathway; its missing testing connection is honestly described. The 2027 UI does not invoke a production portal or pretend to supply a working testing portal.
- After claim/class confirmation only, the existing membership read refreshes display permissions. No new paid grant is inferred from a native callback or plan selection.

### Native/web purchase readiness and remaining dependencies

The **customer interface is prepared; real purchase integration remains incomplete**. Phase 4A did not change the provider/deployment state recorded by the audit.

| Dependency for the next integration phase | Remaining work |
| --- | --- |
| 2027 provider endpoints | Approved testing credentials and deployment of the four existing billing sync/webhook/reconciliation routes. No Edge Function was deployed here. |
| RevenueCat routing | Confirm end-to-end sandbox isolation and supply the separate testing webhook destination/authorization. The audited production-only webhook filter is not a complete testing delivery path. |
| Stock Median paywall/restore | Verify the 2027 offering delivery and associated paywall, four package choices, actual localized pricing/intro eligibility and restoration through the existing controller. Connect its completion to the 2027 server verification contract, not legacy production sync. |
| Web acquisition/management | Complete the separately reviewed 2027 Stripe catalog/checkout/portal and lifecycle/risk policy in testing. Keep native store billing separated from external web checkout. |
| Store readiness | Apple submission/review and Google draft base-plan/offer release preparation, followed by approved genuine sandbox purchase/restore/lifecycle acceptance. |
| Existing subscriber migration | Production cohort/lineage/price reconciliation, grandfather evidence, Rookie prelaunch evidence and communications/operational exceptions. The UI can display verified states; no migration or renewal change was activated. |

Provider management destinations and existing subscriber identities are preserved. Missing provider evidence is displayed as unavailable rather than supplied from nominal USD pricing. No production customer was inspected or changed during Phase 4A.

### Verification results

| Check | Result / boundary |
| --- | --- |
| Full regression | **947 passed, 0 failed, 0 skipped**: 830 unit, 94 mounted and 23 database checks. Original 922 baseline retained; 25 new UI/client safety cases added. |
| New focused cases | Plan names/prices/annual period, conditional offers, feature differences, canonical comparison, Pro/Teams identity, expiry/protection, cross-provider historical dates, Rookie visibility/claim failure/duplicate click, all six change directions, class confirmation/rejection, account switching, purchase/checkout isolation, onboarding, upgrade, Settings, public signed-out pricing and captured claim JWT. |
| Browser | **6/6 viewport suites passed:** 320, 360, 390, 430, 768 and 1280px desktop. Three acquisition routes, actual onboarding sequence, annual selection, comparison, Settings/internal scrolling, legacy Factory presentation, class selection, promotion/trial/error states, native/web distinction, account switching and sign-out. |
| Browser isolation/layout | **0 external requests, 0 page errors, 0 failed local responses**, no page horizontal overflow and no internal Settings horizontal overflow. Screenshots inspected at narrow mobile and desktop sizes. |
| TypeScript | App and Node configurations passed with `--noEmit`. |
| Focused production-source lint | Eight changed files: **0 errors, 0 warnings**. Settings has **10 pre-existing `no-explicit-any` findings**, confirmed identical to its HEAD source by rule and source-line fingerprints; no new Settings lint finding. No lint rule was disabled. |
| Full testing Preview build | Passed with existing large-chunk warning. Output remains under ignored `tmp/phase4a/app-build`; no deployment. |
| Preservation | SHA-256 comparison of **19,993 pre-existing files** found only the nine intended interface/client source edits plus this report; no unexpected changes or missing files. Git index remains unstaged. |

Latest regression evidence: `tmp/qa-automation/2026-11-26T05-35-58.351Z-890e3572-92fd-4122-9009-9a9a5f661b01/report.json` (TAP files alongside). UI/browser/build/lint/preservation evidence: `tmp/phase4a/`, including `browser/results.json`, screenshots, `focused.tap`, `build.log`, `lint-clean.json`, `settings-lint-baseline.json` and `preservation.json`.

The browser runs use **actual interface components with explicitly labelled local synthetic Auth/RPC/provider states**. They validate UI and client contract behavior, not genuine store acceptance, hosted database changes, real renewals or physical device behavior. Existing database regression suites continue to verify retention and server authorization using disposable local engines.

### Local preview and files changed

Running preview: **http://127.0.0.1:4214/upgrade**. Existing routes can also be reviewed at `/pricing`, `/checkout`, `/onboarding` and `/account`. The synthetic-state toolbar supports Pro, Factory, legacy Pro/Teams, Rookie eligibility, trial/protection, expiration, required class selection, unavailable status and sign-out. It is QA-only and is not imported into the application entry.

To rebuild/restart this local review after generating the testing Preview CSS, use `node qa/automation/build-subscription-2027-phase4a.mjs --serve`. This starts a localhost-only server; it is not a deployment. No real login or provider transaction is performed by the review.

Phase 4A changed **15 paths**, distinct from the pre-existing dirty tree:

- `src/lib/subscription2027Catalog.ts`
- `src/lib/subscription2027Billing.ts`
- `src/components/Subscription2027Plans.tsx`
- `src/components/PlanSelection.tsx`
- `src/components/MembershipPlanCard.tsx`
- `src/components/MembershipComparison.tsx`
- `src/components/SettingsModal.tsx`
- `src/pages/Upgrade.tsx`
- `src/pages/Phase2027Preview.tsx`
- `tests/subscription2027Ui.test.ts` (new)
- `qa/previews/subscription-2027/Preview.tsx` (new)
- `qa/previews/subscription-2027/fixtures.ts` (new)
- `qa/automation/build-subscription-2027-phase4a.mjs` (new)
- `qa/automation/subscription-2027-phase4a-browser.mjs` (new)
- `docs/ONLYFAST_2027_SUBSCRIPTION_COMPLETION_AUDIT.md`

`membership.ts`, `billing2027State.ts`, `subscription.ts`, `OnboardingFlow.tsx`, the existing stock native controller, database/Edge Function source, RevenueCat/Stripe configuration, and all pre-existing Track Trace/archive work remain unchanged by Phase 4A. The original Git checkpoint advice still applies; no files were staged or committed.
