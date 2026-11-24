# Existing Dirt Track Oval setup-sheet refinement

Implemented locally on the primary `main` checkout, based on production release commit `0568dadbe8c30457058eb7c7ef1984e2a08a9abe`. The initial refinement is now included in local commit `c6b85109`, together with separate Setup Assist work. The subsequent snapshot-preservation correction remains uncommitted. No push, deployment, hosted database write, class registration, billing change or release activation was performed by this refinement work.

The follow-up request was applied to this existing pending refinement. It adds separate optional `event_name` fields for Modified, Sport Mod, Midgets, Non-Wing and Winged; retains `session_name` and its complete saved value with the clearer label Session; and includes optional RR compression/rebound settings on Modified for the requested applicable rear damper adjustments. No combined historical event/session text is guessed or split. Pure Stock and Sport Compact retain Date and Session without adding an unrequested Event input. The follow-up changes only the schema file, refinement test, browser QA script, this report and the generated field inventory; the complete cumulative refinement file list appears below.

## Canonical identities and schema metadata

| Requested class | Existing canonical `race_class` (unchanged) | Schema ID |
|---|---|---|
| Dirt Modified | `Modified` | `dirt_modified_v1` |
| B-Mod / SportMod | `Sport Mod` | `sport_mod_v1` |
| Pure Stock / Factory Stock | `Pure Stock` | `pure_stock_v1` |
| Pony / 4-cylinder Dirt Stock | `Sport Compact` | `sport_compact_v1` |
| Dirt Midget | `Midgets` | `dirt_midget_v1` |
| Non-Wing Sprint | `Non-Wing Sprint Cars` | `non_wing_sprint_v1` |
| Winged Sprint | `Winged Sprint Cars` | `winged_sprint_v1` |

None of these seven production-baseline configurations previously declared an explicit `schemaId`. These IDs were added in the pending refinement and remain unchanged in this follow-up; they do not replace a prior production schema identity, rename a canonical class, or change a stored snapshot version. Winged retains its existing `onlyfast_setup_library_v1`, version 1 envelope. The six column-based classes gain additive `onlyfast_dirt_oval_v1`, version 1 snapshots in the existing `custom_fields` JSONB column, with `schema_id` metadata. No SQL migration or allowlist change is needed; there is no new migration filename.

The separate envelope for those six classes is essential: the current production RLS treats the existing setup-library envelope as gated content. Reusing it for Modified, for example, would accidentally restrict existing customers. The disposable database test verifies the six production classes still save without that marker, while Winged retains its existing gate.

## Complete section lists

| Canonical class | Primary sections in order |
|---|---|
| Modified | General Chassis; Four Corners; Rear End / Linkage / Drivetrain |
| Sport Mod | General Chassis; Four Corners; Rear Suspension / Drivetrain |
| Pure Stock | General Chassis; Four Corners; Drivetrain / Rear End |
| Sport Compact | General Chassis; Four Corners; Drivetrain / Differential |
| Midgets | General Chassis; Four Corners; Rear Geometry / Drivetrain |
| Non-Wing Sprint Cars | General Chassis; Suspension Linkage / Roll Centers; Four Corners; Engine / Fuel / Drivetrain |
| Winged Sprint Cars | General / Aero Platform; Top Wing; Nose Wing; Four Corners; Drivetrain / Fuel Injection |

Each sheet also shows **Previous sheet values** when historical-only fields contain saved values. These remain editable under their original keys. Existing custom fields and notes remain available. Blank new sheets do not show the historical-only section.

## Preserved, repositioned and new fields

The complete [field inventory](DIRT_OVAL_SETUP_FIELD_INVENTORY.md) lists every preserved original key, previous/current label, new optional key, type, unit and section for each class. All old configured keys remain in either a primary section or the retained historical section. No old machine key was deleted or renamed.

Examples of same-concept reuse include Modified `lr_trailing_arm` / `rr_trailing_arm` for lower trailing-arm angle or hole; `panhard_bar` for J-Bar angle; Sport Mod `third_link` for top-link angle; Pure Stock `sc_track`, `sc_date`, `toe_out`, four `*_shock_brand`, `*_spring_rate`, `*_air_pressure` and `*_weight` keys; Midgets `*_spring` for bar or spring specification; Winged `*_shock_setting`, `*_torsion_bar`, `*_turns_off_block`, `*_cold_pressure`, `top_wing_position`, `top_wing_angle`, `nose_wing_angle` and `final_drive`.

The schema includes class-specific rear geometry, front geometry, damper, tire, weight, drivetrain and fuel fields from the request. Midgets retains its own bar/spring and axle geometry. Non-Wing has no wing fields. Winged has independent top-wing and nose-wing sections. Sport Compact explicitly supports optional FWD or RWD, flexible transmission/differential values, and rear camber.

## Generalizations and compatibility decisions

- Four optional corner weights are present on each sheet so the existing explicit Calculate weights action can be reused. Pure Stock reuses its existing `*_weight` IDs; the other sheets use `*_corner_weight`. They are optional measurement inputs, not required chassis settings.
- Pure Stock's previous front/rear/left weight fields accepted combined lb/percent text. Those same keys remain text-capable so historical entries are not coerced or split destructively. Separate optional percentage fields hold new numeric percentages. Calculate weights updates the supported lb and percentage fields only after the explicit click.
- Mount holes, valving, bar/spring combinations, bypass sizes, gear pairs, puck stacks and manufacturer positions use text where appropriate. Compound records such as sideboard angle/Gurney configuration and hydraulic pressure/status remain flexible single fields, matching the requested combined concepts.
- Toe retains existing machine keys and supports fractions/text plus the existing direction convention. Axle offsets accept reference and left/right descriptions. Sport Mod nose height and spoiler height are separate optional measurements.
- Pure Stock's historical form keys differ from physical database columns. Compatibility aliases read and project air pressure, shock and spring values to their existing columns while retaining the original form keys in the snapshot. Modified flexible trailing-arm descriptions remain authoritative in the snapshot; only complete finite numeric values project to numeric legacy columns.
- Historical-only fields are retained rather than forced into a different new concept. For example, an old aggregate stagger or frame-height record is not guessed into new front/rear stagger or four-corner frame heights.
- Stagger remains manual. The optional Calculate Stagger action was not added. No automatic save-time recalculation overwrites measured values.

## Save/load evidence and limits

`tests/fixtures/dirtOvalPreRefinement.json` freezes the seven pre-change configurations and actual pre-change base/race serializer outputs from the source commit. Tests load both original formats, check every value actually present in those formats, leave new fields blank, save/reopen, edit, copy and rename, preserve notes and unknown nested custom data, and assert the source fixture remains unchanged. Unknown future snapshot values survive subsequent saves without being hydrated into row identity or application state.

Some fields shown by the old six column-based forms were never serialized by the previous implementation. A historical database row cannot contain a value that was never saved; the refinement does not fabricate or recover those absent values. All values present in the frozen persisted formats are retained. No customer rows were migrated or edited to perform these checks.

New all-field base setups, base-to-race copies, race sessions, subsequent sessions, edits and reopen paths pass through the actual component serializers and hydrators. PostgreSQL separately persists the actual payloads, checks its real column types, copies/renames rows, verifies notes and source-row preservation, and checks owner isolation and the existing Winged gate. All 42 cross-class snapshot combinations are rejected by the snapshot hydrator; copy/application/comparison compatibility now requires the same canonical class for these seven sheets. This intentionally prevents Modified data from being applied to Sport Mod.

The continuation review corrected an overwrite edge case: unsupported, malformed or class-mismatched snapshots now retain their complete original custom data separately without hydrating snapshot fields. Base and race saves reject these records before writing rather than silently replacing their unreadable data. A valid snapshot under the wrong storage envelope is also rejected, so column-based production classes cannot accidentally acquire the gated library marker. Valid historical records and supported snapshots continue to save normally.

## Unchanged scope and access

Normal and experimental selectable-class arrays match the frozen baseline. Every class outside these seven has an identical configuration hash, including Dwarf Car, Micro Sprint, Quarter Midget, Junior Sprint, Mini Dwarf, pavement, road-course, motorcycle and RC schemas. Existing release flags and `developmentOnly` values are unchanged for the seven refined classes. The production backend's existing Winged/experimental gate is preserved, including its distinction from the current frontend selection configuration.

No onboarding, class-selection routing, subscription, pricing, advertising, purchasing hold, OnlyLaps, Track Trace, telemetry, schedule, scan, authentication or Setup Assist recommendation logic was changed. The shared renderer, serializers, comparison and PDF paths were extended only to support the refined sheets. The normal initialization-to-Landing behavior remains covered by the mounted navigation suite.

That statement describes this refinement's scope. Separate Setup Assist changes appeared concurrently in the shared checkout and were left untouched; they are not part of the file list or implementation reported here.

### Explicit small-oval release and 2027 preservation

| Canonical ID | Preserved release state | Normal account | Authorized experimental account |
|---|---|---|---|
| `micro_sprint` | production | Allowed under normal class/subscription rules | Allowed |
| `quarter_midget` | test-only | Denied | Allowed |
| `junior_sprint` | test-only | Denied | Allowed |
| `mini_dwarf` | test-only | Denied | Allowed |

`SMALL_OVAL_RELEASE_STATUS` and the complete small-oval schema source are unchanged. Micro retains schema `micro_sprint_v1`, Dirt Track Oval membership, setup-level `micro_configuration` (`winged` / `non_winged`), native disabled/gray `wing_angle` behavior with retained values, and the existing Lightning Sprint icon mapping. The release migration `supabase/migrations/20261119182714_release_micro_sprint_production.sql` is unchanged. No already-applied migration, production setup-library wrapper or cooldown policy was modified. No blanket database push was run. These are source/local and disposable-database regression checks; no production data was changed to verify them.

`develop/onlyfast-2027` remains at `448c16104faea37e6213aa69e0c60d1c5d05b9f5`; its existing remote-tracking ref remains at `9ec1000f7e9a3e5a35b049b74bf38e17ff0b39f9`. Neither branch/ref was switched, edited or updated by this work.

## Validation

- Latest full `npm test`: **679 passed, 0 failed**, including 25 refinement tests, the PostgreSQL refinement test and the current application/serialization/authorization suites. The total includes separate Setup Assist tests incorporated into the local checkout since the initial 604-test run.
- Mounted `tests/onboardingNavigation.mjs`: **51 passed**, including successful class initialization followed by Landing and unchanged pavement/small-oval behavior.
- `npx tsc --noEmit`: passed.
- Focused ESLint: new schema, storage, refinement tests, database test and browser script pass. Edited existing files have **84 pre-existing diagnostics (79 errors, 5 warnings)**, identical to their starting-commit diagnostic counts and messages; no new diagnostics. No broad lint cleanup or suppressions were added.
- Continuation-focused lint passes for both storage modules and the refinement test. Its modified existing files retain **11 baseline diagnostics, 11 current**, with no new diagnostics. Repository-wide lint is not claimed to pass.
- `npm run build`: passed. Existing bundle-size advisory remains.
- Actual `ChassisSetupForm` browser rendering: **14/14 combinations**, seven classes at **390px** and **1440px**. No document horizontal overflow, clipped visible labels, broken corner groups or page exceptions. Each combination checks disabled calculation with incomplete weights, uses the save/reopen controls, preserves separate Event/Session inputs and a manual total, then verifies the explicit Calculate action. No hosted Supabase calls were made by the isolated review.
- At both widths, the actual Micro form also verifies normal production access, Winged → Non-Winged → save/reload/reopen → Winged, retained angle `24`, native disabled input semantics and reactivation. Each of Quarter Midget, Junior Sprint and Mini Dwarf is denied in the normal browser context and renders for the authorized experimental context. Existing small-oval tests additionally check all four experimental selections and Lightning icon identity; disposable PostgreSQL tests check the released normal Micro save/copy behavior and unchanged peer gates.
- Representative mobile Modified and desktop Winged corner screenshots were inspected visually. All screenshots are under `tmp/dirt-oval/`.
- PDF export includes the refined sections and populated historical fields while omitting reserved snapshot metadata. Existing comparison and shared-page regression tests pass.
- React review: preserved component identities, unconditional hooks, explicit event-driven calculation, existing accessible labels/fieldsets, stable machine keys, and existing changed-value highlighting. No new network effect or broad component refactor.

Reproduce browser QA with a locally installed Playwright module and Chrome: set `ONLYFAST_PLAYWRIGHT_MODULE` to its module path, set `ONLYFAST_LAYOUT_BUILT=1`, then run `node qa/automation/dirt-oval-layout.mjs`. This builds an isolated local review entry and serves it only on loopback. The built-review mode was used because the local Vite development server accepted connections but stalled responding to requests in this environment. Screenshots and QA entry files stay in ignored `tmp/` output, outside the production app routes.

## Exact changed/new files

1. `src/lib/dirtOvalSetupSchemas.ts` — dedicated optional field schemas and metadata; retained original fields.
2. `src/lib/dirtOvalSetupStorage.ts` — additive storage, aliases, original custom-data retention and column projections.
3. `src/lib/classConfigs.ts` — refine the existing six column-based class entries.
4. `src/lib/setupLibrary.ts` — refine the existing Winged entry and isolate the seven class sheets.
5. `src/lib/setupLibraryStorage.ts` — integrate refined hydration and save behavior while preserving unrelated behavior.
6. `src/components/ChassisSetupForm.tsx` — existing section/corner renderer, explicit calculation and historical values.
7. `src/components/CreateBaseSetupView.tsx` — base persistence and compatible draft reset.
8. `src/components/SetupDashboard.tsx` — race persistence and metadata-only draft handling.
9. `src/components/SetupComparison.tsx` — refined section groups and class-safe comparison selection.
10. `src/lib/setupPdf.ts` — refined/historical fields and reserved metadata exclusion.
11. `tests/fixtures/dirtOvalPreRefinement.json` — frozen pre-change schemas and serialized base/race fixtures.
12. `tests/dirtOvalRefinement.test.ts` — contracts, compatibility, serialization, isolation, PDF, real forms/calculation.
13. `tests/dirtOvalDatabase.test.ts` — real disposable PostgreSQL persistence and existing access gates.
14. `tests/setupLibrary.test.ts` — update the intended Modified/Sport Mod isolation expectation.
15. `tests/rookieAdPages.test.ts` — supply the actual class-config dependency to the existing comparison harness.
16. `qa/automation/dirt-oval-layout.mjs` — repeatable isolated mobile/desktop browser verification.
17. `docs/DIRT_OVAL_SETUP_FIELD_INVENTORY.md` — complete old/new field inventory.
18. `docs/DIRT_OVAL_SETUP_REFINEMENT.md` — this report.
