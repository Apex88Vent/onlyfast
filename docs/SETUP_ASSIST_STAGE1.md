# Setup Assist Stage 1 data accuracy repair

Implemented November 19, 2026 in the primary `main` checkout. Stage 1 replaces
the legacy dirt allowlist with class-aware, labelled inputs while preserving
the Setup Assist interface, numerical advice and five-field response contract.
No production deployment, push, database migration, billing change, quota change,
telemetry authorization change or document repository is part of this work.

## Serialization

`src/lib/setupAssistSchemas.ts` adapts the authoritative `CLASS_CONFIGS` and
`EXPANDED_CLASS_CONFIGS` used by the actual forms. It includes corner prefixes,
general/linkage/wing/drivetrain sections, schema units, input descriptions,
selected-option labels, conditional sections and populated retained legacy
fields. Legacy toe and Heat/Main crossweight controls come from the existing
compound-control definitions. It does not use `getClassConfig`'s Dwarf fallback
for an unknown class.

`scripts/prepare-setup-assist-schemas.mjs` generates the self-contained server
metadata in `_shared/setup-assist-schemas.generated.ts`. No frontend imports
are required by the deployed function. The regression suite compares this
artifact with the current form definitions, so later schema edits require
regeneration instead of silently dropping fields.

```powershell
node --experimental-strip-types scripts/prepare-setup-assist-schemas.mjs
node --experimental-strip-types scripts/prepare-setup-assist-schemas.mjs --check
```

`_shared/setup-assist-input.ts` sends only applicable populated fields. Each
entry carries its original key, label, section, value, unit when declared and
input/option description when available. Blank, null, undefined, object and
nonfinite values do not become settings; numeric zero and string zero remain
real settings. Missing keys and absent separate unit metadata are explicit.
Fractions and entered sign/direction strings retain their original precision.

All five registered disciplines use this representation, including pavement and
road classes that previously sent raw JSON. Road handling still uses its six
independent zones. The existing oval entry/mid/exit feedback remains unchanged.

### Specific repairs

- Dwarf toe magnitude and In/Out direction now travel together. Wheel offsets
  and populated crossweight-turn controls are included.
- Front and rear stagger retain independent keys/labels. A legacy stagger is
  neither invented nor substituted: it is included only when the actual class
  schema declares it and a value is present.
- Lightning Sprint uses its actual torsion/coil, block, turns-off-block, corner
  shock/tire, ladder, sprocket and front/rear wing keys. It no longer receives
  an older generic coil-spring/wing template.
- Modified, Late Model, Winged and Non-Wing Sprint use their own sections and
  retain distinct spring, torsion, mount-hole, linkage and aero descriptions.
- Micro Sprint includes `micro_configuration`. A retained `wing_angle` is
  excluded when the existing section is inactive, without deleting that value.
- Quarter Midget uses its existing `surface` selection to resolve dirt versus
  pavement, including requests from older clients that send the primary dirt
  category. An unspecified surface is reported as a gap.
- Custom Car decodes only the actual current custom sheet's section names,
  labels and populated values. UI IDs and ordering are excluded.
- Driver-defined custom fields use the existing dashboard definitions so
  `custom_<id>` values retain their human-readable names in both suggestions
  and What If. Definition changes participate in request identity.
- Current track name/date/shape/length, selected condition, ambient temperature,
  humidity, wind and current notes are included when present.
- Opaque library/dirt backups, unknown fields, saved names, unrelated lap/session
  metadata and raw timing blobs are excluded. No previous session is inferred.

### Input interpretation and response

Instructions retain specific approximate numerical changes when the available
configuration supports them. They require the current value and stated units,
separate adjustment direction from magnitude/result, preserve satisfactory
handling zones and explain trade-offs. They prohibit invented engineering
limits or claims of engineering validation.

No missing convention is manufactured. In particular, legacy `Spring (lbs)`
does not establish `lb/in`; torsion diameter is not a spring rate; a shock's
click number does not establish its datum or stiff/soft direction. A null unit
means the schema has no separate unit declaration; labels/descriptions/entered
text may still contain units. Material gaps belong in the existing cautions.

Unknown classes/disciplines and class/discipline or current-setup/class conflicts
return explicit HTTP 400 errors before usage reservation or the provider call.
Missing discipline can be resolved from a known authoritative class. Motorcycle
and RC are named correctly rather than silently treated as dirt oval.

The existing JSON fields remain exactly `summary`, `recommended_changes`,
`why_reasoning`, `expected_effect`, `notes_cautions`. Formatting, model
(`gpt-4o-mini`), sampling, provider timeout and numerical presentation remain.
The authenticated identity, membership/usage RPCs, reservation/finalization,
completed-response replay, provider-failure release and experimental telemetry
gate are unchanged. No raw telemetry loading was added.

## Field coverage

The before column exercises the original `buildSetupDetails` from starting
commit `0568dadb` against the same current local definitions as the after column.
This accounts for the separate dirt refinement already present in the checkout;
the denominators therefore differ from some November 19 audit examples.
Counts are unique declared primary plus retained legacy fields, excluding
shared track/notes and extra compound UI controls.

| Class | Before | After |
|---|---:|---:|
| Dwarf Cars | 28 / 32 | 32 / 32 |
| Modified | 27 / 119 | 119 / 119 |
| Late Model | 24 / 47 | 47 / 47 |
| Lightning Sprints | 5 / 52 | 52 / 52 |
| Winged Sprint Cars | 9 / 110 | 110 / 110 |
| Non-Wing Sprint Cars | 26 / 105 | 105 / 105 |
| Micro Sprint, Winged | 1 / 66 | 66 / 66 |
| Quarter Midget | 7 / 102 | 102 / 102 |

Micro Non-Winged intentionally omits its inactive wing field: 65 / 65 applicable
fields. These are populated-field request coverage results, not claims of
engineering accuracy. Custom Car has no fixed field count; populated user
definitions are exercised separately.

## Validation

- Full `npm test`: 679 passed, zero failed. The final post-review full-suite
  rerun also passes.
- All 63 class schemas are exercised through the actual Edge handler and final
  provider request with mocked infrastructure, including every class requested
  for Stage 1, all road/pavement variants, motorcycles and RC.
- Focused regression cases cover zero/missing values, toe direction, stagger,
  Lightning keys, Micro wing activity, Quarter Midget surfaces, Custom Car,
  custom names, existing conditions/notes and untrusted text escaping.
- Actual UI action bodies are exercised for both suggestions and What If.
- Existing telemetry ownership/fallback/sign conventions, authorization,
  quotas, retries, response parsing and numerical text remain covered.
- Application and Node TypeScript checks pass; Deno checks the actual Edge
  entry point with `--no-config --no-lock`.
- New implementation/test helpers pass focused ESLint. Repository-wide lint is
  not claimed to pass; existing files retain unrelated baseline diagnostics.
- Local production build passes with the existing bundle-size advisory.
- The prepared patch passes `git apply --reverse --check`; its file inventory
  excludes authorization, usage helpers, telemetry loaders and unrelated work.

These checks do not spend OpenAI credits or mutate hosted customer data.
Model output in the handler tests is a fixture. Real recommendation quality
and authenticated hosted acceptance still require preview testing.

## Existing preview workflow and deployment handoff

No new branch/worktree is created and no existing one is switched or edited.
The task started on `main` at `0568dadb`; a concurrent external commit later
included part of the shared checkout. That commit is preserved. This task does
not push it. `vercel.json` enables deployment of `main`, so a push would violate
the production hold.

Read-only inspection confirmed the existing Vercel `onlyfast` project and its
`develop/onlyfast-2027` preview history. The separate testing Supabase project is
`mfzajhnfonrfuiwxgvhe`; its function list currently contains
`claim-2027-sportsman-trial` and `track-trace-setup-context`, with no
`get-suggestions` deployment. The 2027 source also has Sportsman/Factory
membership support and different Track Trace context/auth handling. Replacing
those files wholesale with `main` would change systems outside Stage 1.

Prepare the scoped review patch in ignored local `tmp/`:

```powershell
node --experimental-strip-types scripts/prepare-setup-assist-review.mjs
```

The resulting `stage1.patch` and hash manifest include the Stage 1 files and only
the custom-field prop hunk from the already-dirty dashboard. They exclude the
separate dirt refinement, migrations, secrets, production configuration and
unchanged billing/auth/usage/telemetry helpers. The generated class metadata
does depend on the current authoritative schema versions; coordinate the
separate schema carry-forward before regenerating it on the destination.

For the existing preview integration:

1. Reconcile only the serializer/routing/prompt/custom-definition hunks into the
   reviewed 2027 source. Preserve its membership types, quota messages, context
   reader, Track Trace loader and authorization code. Do not wholesale replace
   its Edge entry point or shared response helper.
2. Reconcile the separately maintained setup schemas, regenerate the artifact
   there and run the schema parity and final-provider-request tests there.
3. Run that destination's existing billing/Track Trace/usage tests as well as
   the Stage 1 checks. No database migration is required by Stage 1.
4. Deploy only the reviewed `get-suggestions` bundle to the testing backend,
   retaining its existing JWT/auth configuration. Verify existing required
   server secrets are configured; do not copy production secrets. The frontend
   must point to the same approved testing backend.
5. Use the existing non-production Vercel/GitHub preview flow. Do not push `main`,
   promote a deployment or assign production domains.
6. In authorized preview sessions, verify a normal suggestion, What If, retry,
   conditions/notes/custom inputs and linked/unlinked telemetry. Confirm one
   usage charge per successful request and unchanged access/quotas.

The hosted preview has not been updated by this task and must not be represented
as testing the repaired backend yet. The existing isolated UI review environment
does not run AI; it cannot substitute for the paired frontend/Edge acceptance.

## Files changed for Stage 1

- `src/components/HandlingFeedback.tsx`
- `src/components/SetupDashboard.tsx`: one custom-definition prop only
- `src/lib/setupAssistSchemas.ts`
- `scripts/prepare-setup-assist-schemas.mjs`
- `scripts/prepare-setup-assist-review.mjs`
- `supabase/functions/get-suggestions/index.ts`
- `supabase/functions/_shared/setup-assist-input.ts`
- `supabase/functions/_shared/setup-assist-schema-types.ts`
- `supabase/functions/_shared/setup-assist-schemas.generated.ts`
- `supabase/functions/_shared/setup-assist-response.ts`
- `tests/setupAssistDataAccuracy.test.ts`
- `tests/setupAssistInputHarness.ts`
- `tests/setupAssistTrackUpdates.test.ts`
- `tests/usageAuthorization.test.ts`
- `docs/SETUP_ASSIST_STAGE1.md`

## Stage 2 follow-up only

Session-wide condition propagation is deliberately unchanged. Weather and the
dirt-condition selector still update every in-memory slot. Observation timing,
per-session condition history, changing dirt surfaces, wet-pavement semantics
and provenance remain future work. The serializer reports the existing context
without asserting that it is a session-specific observation.

Other remaining limits: incomplete legacy measurement metadata, unstructured
custom conventions, dependence on correctly hydrated current form values,
model-generated engineering magnitudes, and the existing model lifecycle risk.
No engineering reference repository, retrieval/search, model migration or
Stage 2/3 feature is implemented here.
