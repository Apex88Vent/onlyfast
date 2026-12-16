# OnlyFast 2027 — private existing-account beta

November 26, 2026 (Pacific). Primary checkout, `develop/onlyfast-2027`. This supersedes the earlier preparation-only status.

The full local 2027 application is deployed to **https://onlyfast-geylve9sy-apex88vents-projects.vercel.app** as Vercel Preview `dpl_9BA8tMibZ9DPuPBDSqJf8TcN9A61`. Existing Vercel authentication protection remains enabled. A deployment-specific, expiring share link opens the application login without requiring a second Vercel login; it does not authorize racing data. The share-link secret is deliberately absent from this document.

**Remaining interactive verification:** the owner must sign into the new Preview using the existing OnlyFast credentials. Production sign-in was observed and the account identified; a complete normal-login exchange on this new origin has not yet been observed. Physical-device GPS, motion and background behavior are not certified by the backend checks.

## Account and authentication

- Production UUID verified from the signed-in account: `05d41970-fc36-406a-a5ca-8ff92fd3ed8f`.
- Source production project: `thpyjvwtfvfxiufchrxn`, read-only data access.
- Testing project: `mfzajhnfonrfuiwxgvhe`, all new data, Auth representation, grants and function writes.
- A credential-free technical identity was created through testing Auth Admin APIs with the same UUID. No production password, identity-provider secret or refresh token was copied, and no new customer password or registration is requested. Testing Auth may internally create an unknown random password hash; no usable password was supplied or retained. Its internal undeliverable email alias avoids changing an older, different testing UUID that already uses the real email.
- The owner explicitly approved the testing-only single-account broker after the cross-project security boundary was identified.
- `onlyfast-2027-account-bridge` independently validates the production access token at the fixed production Auth `/auth/v1/user` endpoint and checks the immutable UUID. It accepts the exact new Preview origin only, and denies unready, revoked or expired configuration.
- The broker uses supported testing Auth `generateLink` / `verifyOtp` APIs to issue a genuine testing session. The SDK-issued session's user ID is checked again. Service-role credentials remain inside the testing Edge Function. The gateway's testing-JWT verifier is disabled for this endpoint because the function validates a production token itself; this does not make exchange anonymous.
- The one-time provisioning route was removed in deployed function version 2. There is no browser-callable import endpoint.
- The frontend validates testing Auth and the server beta lease before mounting the existing complete application. Production Auth runs in a separate memory-only client. Ordinary data requests retain the existing testing client, project isolation and RLS.
- Factory access uses the existing server beta-tester/feature-flag mechanism, scoped to this UUID. The lease expires December 26, 2026. No provider subscription or product was changed.

## Personal data copied

| Data | Records |
| --- | ---: |
| Setups | 36 |
| Schedule entries | 16 |
| Original setup-weekend containers | 11 |
| Circuit track maps | 4 |
| Eligible circuit sessions | 12 |
| Lap times | 4 |
| Lap sector times | 8 |
| Telemetry samples | 690 |
| Analysis records | 2 |
| Exact setup/session links | 1 |
| Saved track associations | 3 |
| Track sector defaults | 3 |
| **Total** | **790** |

No owner user-sector overrides or sensor-calibration rows existed. The existing circuit restrictions exclude two `gumball_closed` sessions and ten `demo` sessions and their dependent telemetry. Production contains 24 sessions and 2,085 samples in total; those larger totals must not be represented as the beta's eligible circuit inventory.

All original IDs, ownership, setup/weekend/session relationships, map versions, geometry, timing lines, corners, source fields and original telemetry values were retained. Only the active racing-class preference was copied into a default testing account row; production billing history, prices, provider identifiers and share codes were excluded.

The initial authenticated import correctly rolled back when the setup guard required private weekend containers. The final copy used the approved database-operator maintenance path through a private, invoker, owner-pinned importer. Normal client RLS was never disabled and no authentication claims were spoofed. Source creation dates remained original. Derived map revision/timestamp recalculation caused by importing existing sector defaults was corrected in testing, with those non-security triggers restored in the same transaction. The final importer suspends only derived sector revision invalidation during its operator transaction; ownership, publication, subscription and RLS rules remain installed. Verified zero disabled track/map/sector triggers afterward.

The provenance ledger stores source and target hashes. Three repeat checks skipped every original record, and divergent beta rows cause an import conflict rather than being overwritten. Original source content was re-read and compared, including all 690 paginated samples and 11 private weekend containers: unchanged. Temporary database import staging was removed. The private operator snapshot remains outside the repository and deployment artifact.

## Verification

- Standard testing Auth `/user`: exact owner UUID confirmed.
- Real owner-JWT requests: Factory permissions, `can_record=true`, all 36 setups, 12 sessions and 690 samples readable through existing RLS.
- Separate authenticated testing account: beta access denied, zero owner setup rows returned, its testing JWT rejected by the production-token broker (401). No tier or racing data belonging to that account was modified.
- Lease revocation: recording permission became false immediately while retained history stayed readable. Factory access restored afterward.
- Backend recording: prepared an independent session, began recording, saved two explicitly synthetic GPS-input samples, retried without duplication, rejected an incomplete completion, completed successfully, and reopened both samples through the review APIs. The disposable test session was removed through normal owner-authorized APIs. **This is backend persistence verification, not physical GPS validation.**
- Browser: the deployed, protected HTTPS page renders the real private login and official branding. No horizontal overflow at 320, 360, 390, 430, 768 or 1280 px. Authenticated mobile recording/review awaits owner login on this Preview.
- Full regression: **966 passed, 0 failed, 0 skipped** (953 baseline plus 13 broker tests). Report: `tmp/qa-automation/2026-11-26T16-26-40.906Z-f2c931af-0331-4be1-8046-9a8e8529aba4/report.json`.
- One earlier concurrent run hit the unchanged 65 ms expiration test's timer race (965/1). Its focused rerun and the complete final rerun passed; no test expectation or subscription implementation was changed.
- App/Node TypeScript, strict broker/test TypeScript, focused lint and Preview build passed. Existing large-bundle warning remains.
- Security advisors were reviewed. New private owner configuration intentionally has RLS with no client policy, and the guarded current-user lease RPC is a deliberate authenticated definer. No broad client grant or foreign-owner read was added.
- Production deployment remains `dpl_FSafXdWrtH8kWP5BVLy8uKR6tFAF`, main commit `647a99d380415c2272299773d6645febb874c8a4`. No production domain, Auth configuration, database, billing or advertising activation changed. No commit or push occurred.

## Files for this increment

- `src/accountBetaEntry.tsx`
- `src/testingEntry.tsx`, `src/vite-env.d.ts`, `vite.config.ts`
- `src/components/Header.tsx` (beta email presentation and typed nickname metadata)
- `supabase/testing-2027/account-beta/{access.sql,broker.ts,bridge.ts,import.sql,deployment.plan.json,data-copy.plan.json}`
- `tests/accountBetaBroker.test.ts`
- This deployment status document. Prior Track Trace, Phase 4A, archive work and earlier identity preflight files are preserved.

Build/deployment scripts and sanitized verification results are in ignored `tmp/account-beta-approved/`. The prebuilt Vercel artifact contains only the full Vite application and public assets, not source snapshots, credentials or synthetic fixture screens. Repository changes are uncommitted.

## Phone checks after sign-in

Open the private share link and use the existing OnlyFast login. Confirm the copied setups and circuit sessions, then reopen a historical session and check its actual stored path, speed/G-force, laps, sectors, analysis and Lap Blueprint. Select a circuit or independent session, grant browser location and supported motion permissions, calibrate orientation, and check live GPS accuracy, speed and trace before recording. Save, leave review and reopen the new session. Test network interruption/retry, app foreground/background recovery and wake-lock behavior. Record device/browser, permissions and observed results. A desktop synthetic check cannot prove phone sensor behavior.
