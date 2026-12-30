# OnlyFast engineering repository · Phase 2

Phase 2 expands the private repository from **98 to 200 engineering drafts**. All 200 await technical review. The repository is disabled, and the expansion has no customer or production entry point.

| Measure | Result |
| --- | ---: |
| Canonical works / distinct original PDFs verified by hash and page count | 44 / 49 |
| Canonical pages examined by the corpus scan / pages with existing searchable text | 1,750 / 1,709 |
| Pages with extraction leads / private passage leads | 860 / 2,335 |
| Existing Phase 1 drafts preserved | 98 |
| New engineering drafts | 102 |
| Overlapping draft variants kept out of the claim count | 5 |
| Source-backed relationships / independent supporting relationships | 26 / 4 |
| Unresolved technical conflicts or disagreements | 2 |
| Deterministic calculations | 14 |
| Supplied and additional synthetic scenarios | 20 + 16 |
| Approved records | 0 |

## Corpus and evidence

The scanner visited every canonical page. It combined topic detection with conditional, adjustment, measurement, calculation and mechanism cues. The result is a private queue of page-linked passages, separate from the draft count. The indexed pages break down into 860 with leads, 800 with no rule hit and 49 held as catalog, unidentified or brochure material. The editorial pass reviewed the source passages for 102 distinct additions. A corpus scan is not a line-by-line technical review of every page.

All 49 original PDF hashes and physical page counts matched. Of 182 draft, supplemental, relationship and calculation anchor checks, 169 matched the PDF text layer and 13 were checked against the rendered originals. All 14 supplemental candidate anchors matched original PDF text. Eleven became new drafts, two were routed to existing drafts, and one enriched a same-publication mechanism without adding a vote. Three additional corpus overlaps were retained as review links to Phase 1 claims. Printed page numbers are recorded where visually verified, separately from one-based PDF pages. Credited author or organization fields were added where identifiable. Unknown values remain open.

The original index leaves 41 pages without text and flags 16 indexed pages for extraction quality. Two independent PDF text readers, local Windows OCR and a visual pass accounted for all 41 gaps. They contain 30 blank or essentially blank scans and 11 cover or photo pages. OCR returned sparse marks or labels on three pages and recovered no substantive technical text. Its results are private and separate from the searchable evidence. The affected references include *Dynamic Load Transfer*, *Tune to Win*, *Bob Bondurant on Race Kart Driving*, Katz’s *Race Car Aerodynamics*, *Going Faster* and *The Karting Manual*. The Engineer to Win materials excerpt and the Bolles excerpt still have collection-level gaps. Contents-only scans, the unidentified chassis chart and a brochure remain on hold.

## Engineering structure and review

- The Phase 2 schema adds six levels from universal physics through vehicle configuration and components. It stores structured effects, units, eligibility conditions, incompatible facts, evidence classification and technical provenance where the reference supports them. The existing applicability and revision ledger supplies class, manufacturer, chassis, symptom, action, evidence, review and withdrawal.
- The private review queue filters by class, engineering topic, manufacturer, source, family and decision. Record inspection returns revision history, scopes, related entries, conflicts and source metadata. Editorial users can inspect the local supporting text and original PDF. Correcting scope creates a new revision. Approval, rejection and withdrawal use the existing authenticated ledger.
- Independent roots, same-work copies, same-publisher guidance, complementary evidence, conditional reversals, hardware exceptions and historical assumptions are recorded separately. The Shaw LR lower pickup reversal is conditioned on grip. The Hyper winged Lightning and X4–X7 bump-stop directions stay on their respective chassis and hardware. Driver61’s opposite damping directions remain blocked, and its explanation of squat versus steady load transfer is flagged for review.
- PostgreSQL retains draft texts and OCR in the private schema with RLS and no customer or reader table grants. An approved reader gets bounded citations and metadata for eligible revisions only. The evaluation harness has no provider transport or credential configuration. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)

## Calculations and diagnosis

The calculation library takes named, explicit inputs and returns units, evidence class and physical page provenance. It covers front/rear weight percentages, RF+LR cross weight, signed rear bite, rollout stagger, spring-travel ratio, wheel rate, spring frequency, equal-spring roll stiffness, longitudinal and lateral transfer, CG relocation, brake force split, aerodynamic force and gearing speed.

The library explicitly handles spring/wheel and wheel/spring ratio conventions. Static split quantities, spring frequency and other derived relationships are marked inferred where the reference presents context rather than the exact calculation. Rear bite and rollout are named conventions. They do not estimate grip. The simplified models state their assumptions and reject missing inputs, bad units expressed as strings, zero denominators and invalid ratios. See [calculations.mjs](../qa/engineering-repository/phase2/calculations.mjs) for formulas, limits and citations.

The diagnostic path can associate initial steering, braking and release, rotation, throttle pickup, exit, straightaway and surface transitions with a known corner. It keeps independent road-form zones separate. An entry push followed by exit looseness prompts a sequencing check before a rear-grip change. The reader checks domain, class, installed hardware, phases, track conditions and technical status before ranking. Reversibility, known setup settings, protected phases and the earlier symptom help prioritize a short list. Per-item DIRECT and INFERRED citations come from approved records. GENERAL remains uncited. Invalid attribution, a withdrawn source or unsupported numeric advice fails validation.

## Coverage and gaps

Counts are explicit draft attachments. A draft can apply to more than one class. Wider discipline or universal rules still require verified mechanical fit.

| Scope | Drafts |
| --- | ---: |
| Dirt oval | 73 |
| Pavement oval | 11 |
| Road course | 62 |
| RC | 10 |
| Simulation across the applicable models | 4 |
| Real vehicle concepts eligible across compatible disciplines | 56 |

| Drafts per class | Classes |
| ---: | --- |
| 38 | Modified |
| 33 | Micro Sprint |
| 20 | Lightning Sprints, winged Formula, GT3 and its road alias, GT4 and its road alias, Production Track Car, Touring Car, Spec Miata, TCR |
| 13 | Prototype and `road_prototypes` |
| 10 | Physical Pavement Late Model, RC Oval |
| 9 | Dwarf Cars, dirt Late Model, Winged Sprint Cars, Non-Wing Sprint Cars |
| 7 | Pavement Legends, `road_karts` |
| 6 | Shifter Kart, Clutch Kart |
| 1 | iRacing Pavement Late Model variant |

By handling symptom, 151 entries are topic-led, 27 explicitly address loose handling, 18 address tight handling, and one each addresses instability, bottoming, braking or traction. The coverage JSON includes every supported class, work, topic, symptom and domain, with zero-count classes visible.

Modified, Micro Sprint and Lightning Sprint have the most explicit scoped drafts. Their coverage still clusters around particular manufacturers and configurations. Dirt Legends, most stock and grassroots classes, motorcycles and most RC classes lack class-specific reference coverage. The F317 is supported primarily by a specification sheet. iRacing has a separate scope and needs version-specific validation.

**Dwarf Cars** have nine inherited class attachments, mostly shared or conditional material. The library lacks a Dwarf-specific setup manual or a verified three-link tuning reference. Transferable load, roll and travel principles can inform diagnosis after the installed hardware is confirmed. Priority additions are a builder’s setup book and suspension drawings, current class rules, measured three-link rear-steer and axle-location curves, spring and damper specs, measured bump travel, and before/after testing on comparable dirt surfaces. Other useful additions are current chassis-specific F317, Legends and stock-car documentation, tire maker data, verified brake and diff guides, calibrated Track Trace examples and complete originals for excerpts.

## Location and validation

- [Phase 2 schema](../qa/engineering-repository/phase2/schema.sql), [catalog](../qa/engineering-repository/phase2/catalog.mjs), [private review commands](../qa/engineering-repository/phase2/local.mjs), [diagnostic adapter](../qa/engineering-repository/phase2/diagnosis.mjs), and [evaluation harness](../qa/engineering-repository/phase2/evaluation.mjs).
- [Private Phase 2 sandbox coverage](<C:/Users/c_mar/.codex/visualizations/2026/12/25/01a2ab14-c8ab-7cd2-a86a-2149f8fc9d64/phase2-coverage.json>). The populated database is in the adjacent `private-engineering-phase2-final` folder. It is outside the Git checkout. The original Phase 1 database was copied, and all 98 Phase 1 revision digests were checked before and after import.
- The [test suite](../tests/engineeringPhase2.test.ts) exercised 36 scenarios using synthetic approved fixtures, deterministic calculations, private grants, review revisions and the existing Setup Assist contract. The full workspace suite passed 1,114 checks. Test doubles exercised generation and independently supplied support responses. No real engineering draft was approved for testing, and no live OpenAI request or external API charge was incurred.

Run locally from the primary checkout with paths to the archive, review JSON, originals, and databases. The original Phase 1 database should be closed when making a copy.

```powershell
node qa/engineering-repository/phase2/local.mjs audit $archiveRoot $reviewJson $python $pdfLibrary
node qa/engineering-repository/phase2/local.mjs build $archiveRoot $reviewJson $python $pdfLibrary $phase1Db $newPhase2Db
node qa/engineering-repository/phase2/local.mjs coverage $phase2Db
node qa/engineering-repository/phase2/local.mjs queue $phase2Db '{"classId":"Dwarf Cars","status":"pending"}'
node qa/engineering-repository/phase2/local.mjs inspect $phase2Db p2-harris-pull-bar-launch
node qa/engineering-repository/phase2/local.mjs search-ocr $phase2Db 'wheel rate'
```

Private passage inspection requires the explicit `--private-passages` option and should remain local. Priority technical work is Dwarf-specific evidence, review and scope completion for the new drafts, repeated real-session evaluation with separate authorization, and a hosted staging access check before any activation proposal.

The January 1 release controls, production database, customer applications, mobile builds, existing Setup Assist, billing, subscriptions, RevenueCat and deployment controls remain unchanged. No push, deployment, remote database write or repository activation occurred.
