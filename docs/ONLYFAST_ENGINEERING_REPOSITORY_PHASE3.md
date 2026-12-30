# OnlyFast engineering repository · Phase 3

Phase 3 adds a private review workspace and an offline A/B/C benchmark for every current OnlyFast discipline. The original Phase 2 database was preserved. The copy retains **200 pending drafts, 26 cross-references, 14 calculations and zero approved engineering records**.

## Open the private dashboard

Open [OnlyFast Technical Review](http://127.0.0.1:4737/) on this computer. Sign in as `cj` or `alan` using the corresponding password in the [private credentials file](<C:/Users/c_mar/.codex/visualizations/2026/12/25/01a2ab14-c8ab-7cd2-a86a-2149f8fc9d64/private-engineering-phase3-final/reviewer-access.private.json>). Give each reviewer only their own password. The dashboard listens exclusively on loopback. Separate browser profiles or private windows allow concurrent independent sessions on this computer.

If the dashboard is stopped, run from the primary checkout:

```powershell
$phase3Db = 'C:/Users/c_mar/.codex/visualizations/2026/12/25/01a2ab14-c8ab-7cd2-a86a-2149f8fc9d64/private-engineering-phase3-final'
$pdfLibrary = 'C:/Users/c_mar/OneDrive/Desktop/Apex88/OnlyFast/engineering repository'
node qa/engineering-repository/phase3/local.mjs serve $phase3Db $pdfLibrary 4737
```

Choose a discipline, vehicle class, and handling combination. The workspace shows supplied handling, protected phases, synthetic setup values, track context, telemetry status, and confirmed equipment. Each reviewer sees a separately randomized, persistent order of three candidates. The UI and reviewer export conceal response arms. After both reviewers score all three candidates in a scenario, the disagreement filter compares their verdicts or a score difference of at least 20 points on the same underlying answer. It reveals disagreement without showing the other reviewer’s notes. The local operator can export arm-linked results for jointly completed scenarios with `node qa/engineering-repository/phase3/local.mjs unblind $phase3Db` after blind scoring.

Reviewers select Correct, Needs edits, Conditional, or Reject, then score applicable categories from 0 to 4. Optional notes and proposed technical corrections are saved in the private database. A correction retains its author, date, scenario applicability, reasoning, and selected original references. Corrections enter a separate pending-review table. Scoring or correcting a response does not write to the technical approval ledger. Original PDFs in the shortlist require an authenticated reviewer and a local file whose SHA-256 agrees with the registered edition. The shortlist provides editorial context, including unapproved pages, separately from citations on a response.

## Application audit and scenario coverage

The generated Setup Assist schemas contain 63 unique class IDs and 64 discipline/class pairs. Quarter Midget has dirt and pavement setup routes. The benchmark reuses the authoritative setup keys, labels, options, unit metadata, active-field rules, and input resolver. Each scenario distinguishes supplied values, synthetic measured telemetry, derived results, and unknowns. Where a track condition lacks a dropdown value, such as roughness, the fixture uses a separate saved crew observation and leaves the dropdown unset. The three driver inputs on dirt contain no reports of wheelspin, braking, bottoming or other mechanical symptoms.

| Discipline | Classes | Handling vectors per class | Nominal scenarios |
| --- | ---: | ---: | ---: |
| Dirt Oval | 16 | 27, exhaustive | 3,456 |
| Pavement Oval | 7 | 64, exhaustive including unset | 1,344 |
| Road Course | 28 | 33, pairwise and targeted controls | 2,772 |
| Motorcycle | 7 | 64, exhaustive including unset | 1,344 |
| RC Racing | 6 | 64, exhaustive including unset | 1,152 |
| **Total** | **64 discipline/class pairs** | | **10,068** |

The 432 supplied dirt cases are included. Dirt variants cover dry slick, heavy, tacky, rough, rubbered-in, changing and unknown conditions. Custom Car remains a missing-sheet control. The app’s pavement component reuses its oval handling values, and the current motorcycle and RC routes also reuse the app’s three-zone control. The benchmark preserves those visible labels, while applying motorcycle and RC equipment and evidence rules. Road uses its four speed-specific entry/exit zones, the high-speed S-turn zone and the straightaway gearing zone. The 33 road vectors cover all 240 pairs of zone/value levels, plus isolated issues and all-good or all-unset controls. Road zones are independent in diagnostic reasoning.

The per-class field inventory, conditional fields, scenario counts, telemetry counts, source titles, manufacturer scopes and coverage gaps are in the [complete coverage and benchmark report](<C:/Users/c_mar/.codex/visualizations/2026/12/25/01a2ab14-c8ab-7cd2-a86a-2149f8fc9d64/phase3-final-report.json>). Confirmed mechanical adjustments come from fixture equipment descriptions and compatible active fields. A blank or populated field alone cannot establish fitted hardware. A documented fixture supplies relevant measurements for its case. It may leave unrelated setup fields blank.

## A/B/C comparison and checks

All three arms use the same frozen scenario and actual current Setup Assist request/formatting path, compiled with mocked infrastructure and provider transport. The telemetry stub reproduces the exact-session authorization boundary and supplies only synthetic measured facts. It runs for eligible dirt, pavement and road fixtures. Optional linked telemetry is kept unavailable in the motorcycle and RC fixtures.

| Arm | Context |
| --- | --- |
| A | Current Setup Assist handler and its existing prompt and formatter. |
| B | The same request plus a mechanically scoped snapshot of eligible repository revisions. |
| C | B plus deterministic calculations from supplied inputs and a diagnostic priority plan. |

The copied approval ledger was empty. Explicitly fictional evidence exercises citation rendering and eligibility with test doubles. None of the real drafts were approved or used as released evidence. For a later authorized evaluation, the provider hook can capture provider-reported token usage and the real output. This phase records estimates and local timings.

The nominal run produced **30,204 test-double responses**. Its structural validator found zero failures. There were 264 responses exercising synthetic citations and 2,396 responses exercising deterministic calculated output. All 23 injected invalid controls were rejected. One separate negative-control scenario appears in the dashboard’s failed-check filter and contains two invalid responses. These checks validate the harness and fixtures. They do not measure live AI accuracy.

Automated checks bind reported values and protected zones to the input, require compatible active and confirmed adjustments, validate deterministic results and structured numbers, validate evidence IDs against current revisions, match class and manufacturer scope, and reject incompatible, withdrawn, superseded or contradictory evidence. A fully perfect case calls for maintaining the setup unless a separate verified issue exists. An effect that could compromise a perfect zone requires an explicit trade-off. Semantic support in free text, the quality of a compromise, effectiveness and practical execution remain human judgments.

| Rubric category | Weight |
| --- | ---: |
| Mechanical accuracy | 25% |
| Chassis compatibility | 20% |
| Diagnostic reasoning | 15% |
| Adjustment specificity | 10% |
| Citation accuracy | 10% |
| Secondary effects and trade-offs | 10% |
| Practical usefulness | 10% |

The scoring function normalizes applicable weights. An uncited GENERAL response with no applicable evidence does not lose points for citations. A maintain or clarify decision without an adjustment does not require adjustment specificity. Critical mechanical incompatibility, fabricated evidence or materially incorrect calculations override the score and require rejection.

## Evidence coverage and gaps

| Discipline | What is available | Priority acquisition |
| --- | --- | --- |
| Dirt Oval | Shared mechanics and concentrated Harris, Shaw and Hyper drafts. Dwarf Cars have nine inherited class attachments and no dedicated manual. | Dwarf shop setup book, three-link rear-steer and axle-location curves, actual travel data, rules and measured dirt testing. |
| Pavement Oval | Conditional stock-car material and transferable mechanical principles. | Current car-specific chassis, spring and damper guides, track and tire data, and verified pavement Legends documentation. |
| Road Course | Widest variety of named titles, manufacturer procedures for some models, general braking, aero, driving and kart references. | Current homologation/setup sheets, F317 chassis procedures, actual aero maps and matched telemetry. |
| Motorcycle | No motorcycle-specific engineering drafts. Selected physical relationships may transfer after their assumptions are checked. | Motorcycle chassis and suspension manuals, sag and geometry guidance, tire data, and calibrated rider-linked sessions. |
| RC Racing | A scoped dirt RC Oval guide and limited component evidence. Other RC classes lack direct references. | Buggy, short course and touring-car manufacturer setup material and independent tests. |

The coverage report lists class and manufacturer draft counts, publication titles, setup fields, confirmed fixture adjustments and zero approved adjustment coverage for every class. Setup fields without verified supporting records remain unsupported by the repository. Universal physics can cross compatible real-vehicle disciplines with explicit layout checks. Dirt/pavement conditions, road speed zones, two-wheel versus four-wheel mechanisms, full-size versus RC, simulation, and chassis-specific parts retain their own applicability restrictions.

## Performance and future evaluation budget

The runner records input and output token estimates, retrieved context bytes, response time, retrieval time and calculation time by discipline and arm. The timing is measured on the local test-double runner. Token estimates use UTF-8 byte counts and are separate from provider usage. The dashboard shows aggregate class latency, token estimates, failed checks and review progress without exposing individual arm IDs.

The live proposal selects **26 scenarios and 78 generation calls** across all five disciplines, including protected-phase, incomplete, and all-perfect cases. It budgets uncached GPT-5.4 mini input and output at the published rates. The model is a planning assumption for a future controlled common-model benchmark. No provider request was made. [GPT-5.4 mini pricing](https://developers.openai.com/api/docs/models/gpt-5.4-mini)

| Arm | Budgeted input / output tokens per response | Projected per response | Per 1,000 | Per 10,000 |
| --- | ---: | ---: | ---: | ---: |
| A | 4,000 / 800 | $0.00660 | $6.60 | $66.00 |
| B | 5,500 / 1,000 | $0.00863 | $8.63 | $86.25 |
| C | 7,000 / 1,200 | $0.01065 | $10.65 | $106.50 |

Projected sample generation cost is **$0.67**. The estimate assumes one call per arm per scenario, excludes retries and separate verifier calls, and incurred **$0**. Before any separately authorized live test, record the selected model and output caps, confirm how legacy baseline output is annotated for structural checks, and approve a bounded budget and the technical review sample.

## Verification and release isolation

- The supplied package’s 432 matrix cases, 1,296 demo responses, 14 negative controls and 432 key permutations were independently checked. The bundled key stays outside the dashboard and the Git checkout.
- All 1,122 workspace regression tests passed. The eight Phase 3 tests exercise matrix generation, road pairs, the actual handler with a stub provider, approved-source selection and withdrawals, scoring, private login, reviewer isolation, blinded exports, corrections and authorized PDF delivery.
- Browser testing verified both private profiles, blind candidate cards, saved review and correction persistence, authorized original PDF delivery, the failed-check filter, handling order, discipline switches and a 390 px layout. A separate check of the running dashboard confirmed 64 class profiles and HTTP 401 for anonymous access to the review catalog.
- The local database and application are confined to the Phase 3 copy and `qa/engineering-repository/phase3`. Reviewer access uses separate generated credentials, salted password verifiers, same-origin write checks and local sessions. No web endpoint can access a production database or approve engineering records. [Supabase private schema guidance](https://supabase.com/docs/guides/api/securing-your-api)
- All 49 pre-existing local files with uncommitted work matched their starting hashes after implementation.

No changes were deployed or pushed. The production database, customer apps, current Setup Assist, mobile builds, subscriptions, billing, and January 1 release automation remain unchanged. The engineering repository remains disabled.
