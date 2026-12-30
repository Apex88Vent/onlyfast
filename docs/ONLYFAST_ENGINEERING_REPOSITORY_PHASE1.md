# OnlyFast engineering repository · Phase 1

The backend runs in an isolated PostgreSQL sandbox. The private corpus contains **44 works, 49 distinct PDF files, 1,709 searchable pages and 98 engineering drafts**. Of the drafts, 70 came from the v3 evidence module and 28 are new original-language summaries. All 98 await technical review. The customer-facing query path is disabled and has no application entry point.

## Location and operation

| Deliverable | Location |
| --- | --- |
| Database schema and review rules | [schema.sql](../qa/engineering-repository/schema.sql) |
| Isolated Setup Assist adapter and model request contracts | [assist.mjs](../qa/engineering-repository/assist.mjs) |
| Private intake, audit and local operator commands | [intake.mjs](../qa/engineering-repository/intake.mjs), [archive.mjs](../qa/engineering-repository/archive.mjs), [sandbox.mjs](../qa/engineering-repository/sandbox.mjs) |
| New page-linked engineering drafts | [additional-drafts.mjs](../qa/engineering-repository/additional-drafts.mjs) |
| Automated functional, access and integration tests | [engineeringRepository.test.ts](../tests/engineeringRepository.test.ts) |
| Populated private database | `C:/Users/c_mar/.codex/visualizations/2026/12/25/01a2ab14-c8ab-7cd2-a86a-2149f8fc9d64/private-engineering-db` |

The populated database is local to this computer and outside the OneDrive checkout. Original PDF bytes stay in the local OnlyFast engineering library. The database holds indexed text, page provenance and draft summaries. The code uses the workspace’s pinned PGlite dependency and Node 24. The optional PDF intake and original-file verifier use Python with `pypdf`. A corrected OCR sidecar can be supplied as a directory of one-based physical page numbers such as `17.txt`. The parser retains extraction quality and page labels for review.

Run these commands from the primary checkout. Replace the variable values with local paths as needed.

```powershell
node qa/engineering-repository/sandbox.mjs audit $archiveRoot
node qa/engineering-repository/sandbox.mjs originals $archiveRoot $python $pdfLibrary
node qa/engineering-repository/sandbox.mjs build $archiveRoot $newPrivateDb
node qa/engineering-repository/sandbox.mjs coverage $privateDb
node qa/engineering-repository/sandbox.mjs search $privateDb 'rear steer'
node qa/engineering-repository/sandbox.mjs pdf $pdfFile $python 'Verified title'
node qa/engineering-repository/sandbox.mjs import-pdf $privateDb $pdfFile $python 'Verified title'
node --experimental-strip-types --test tests/engineeringRepository.test.ts
```

`audit` rebuilds the corpus twice in a disposable database to check replay. `build` requires a new directory. `pdf` tests a single intake in memory, while `import-pdf` adds it to a private sandbox. New PDFs initially have unknown scope and produce keyword leads for editorial review. The intake API also accepts verified publication details, edition, domain, authors and a private object-store callback. Search returns bibliographic locations and extraction status to the local operator.

## Inventory and source checks

| Measure | Result |
| --- | ---: |
| Manifest upload records | 54 |
| Local PDF files found | 52 |
| Distinct SHA-256 values matched between manifest and library | 49 of 49 |
| Page counts matched against original PDFs | 49 of 49 |
| Canonical works | 44 |
| Canonical PDF pages | 1,750 |
| Searchable canonical pages | 1,709 |
| Pages without index text | 41 |
| OCR-tagged indexed pages | 483 |
| Indexed pages flagged by the extraction-quality check | 16 |
| Keyword leads across the stated topics | 3,101 on 1,144 pages |
| Draft source anchors confirmed in the original PDF text layer | 90 |
| Additional draft anchors confirmed visually on the original PDF pages | 8 |
| Draft engineering entries awaiting technical review | 98 |
| Approved entries | 0 |

SQLite integrity passed. The 44 coverage rows in the archive index matched the canonical page counts and the draft counts calculated from the files. The v3 class and discipline pairs matched the 63 class IDs in the current Setup Assist schema. The repository reserves a verified dirt Legends scope independently of the app’s pavement Legends setup sheet.

The manifest and index disagree on the batch number for two duplicate Penske filenames, with batch 3 in the manifest and batch 2 in SQLite. The underlying bytes, work and page count agree. Reuploads by another filename retain an alias. Distinct PDFs with matching normalized page text keep their own edition and page numbering, with a duplicate candidate flagged for comparison.

The original-file check used physical PDF pages. The four Bolles pages, the Katz aero example, the Elkholy lecture’s motion-ratio slide and the two Bondurant karting pages required visual comparison. An anchor confirms a passage exists at that location. Technical scope, conclusions, exceptions and measures still require reviewer sign-off. Bibliographic fields that could not be confirmed are left incomplete. The legacy Node catalog supplied 41 hypotheses for regression testing and none were imported into the evidence ledger.

## Database and applicability

- Works, ordered contributors and editions carry publication information, source domain, page count and file identity. Upload aliases and pages preserve provenance and extraction quality. The private page index supports full-text search and keeps a queue of topic leads and source issues.
- Stable principle IDs hold immutable revisions with basis, mechanism, expected effects, trade-offs, evidence quality, confidence and adjustment direction. Each applicability row represents one allowed configuration. It supports discipline, class, manufacturer, model, phase, symptom, surface, condition and required mechanical or observational facts.
- The query checks class and domain first, then manufacturer, chassis, hardware, scope and configured adjustments. It evaluates earlier same-corner complaints, protects phases reported to handle correctly and ranks eligible results by specificity, keyword relevance and evidence ratings. Neutral or topic-only principles require a search match. RC, simulation and real-car evidence use distinct domains. Manually confirmed universal mechanics can span compatible real classes.
- Authenticated technical reviewers record decisions and rationale against a revision. Approval requires explicit inspection of each cited PDF page tied to the matching edition hash. The database saves citation metadata at approval. Reviewed scope and citations are frozen. Editing creates a new revision. Conflicts withhold affected revisions pending resolution, and withdrawal prevents an older approval from silently returning.
- The private schema uses dedicated database roles, revoked client and service-role grants, RLS and a fixed-search-path retrieval function. The reader gets only bounded approved summaries and citation metadata. It has no table or raw text access. The hosted object-store callback is intentionally unconfigured. The local commands do not need credentials or an internet connection. [Supabase Data API access controls](https://supabase.com/docs/guides/api/securing-your-api)

## Setup Assist handoff

The existing edge handler validates input against generated class schemas, checks the exact saved session and user access, reserves and finalizes usage, then builds a structured model request. It loads observed OnlyLaps data through the Track Trace authorization path and formats a five-section suggestion. The isolated adapter reuses Setup Assist’s input resolver and response formatter. Its future caller must supply the saved setup and independently verified vehicle and equipment facts. Form field names alone cannot confirm installed hardware.

The adapter handles entry, middle and exit, named road speed zones, throttle and braking observations, track surface and condition, tire context and available adjustments. It can accept measured telemetry and prior changes after the caller verifies access and exact session identity. It uses earlier phase feedback as a diagnostic lead and preserves reported good phases. The existing road speed zones remain independent unless the caller explicitly supplies a common corner.

| Output | Release check in the isolated adapter |
| --- | --- |
| DIRECT | A single applicable approved action supports the item. The semantic reviewer must confirm that the advice and limitations are faithful to it. |
| INFERRED | Each cited principle must be applicable and materially support the proposed action and its explanation. The separate semantic reviewer must confirm the reasoning connects the sources to the verified vehicle. |
| GENERAL | An empty eligible result starts a clean general request with no repository summaries or citations. |

The flag `ONLYFAST_ENGINEERING_REPOSITORY_ENABLED` defaults off. Lookup failures, timeouts, invalid model output or a withdrawal during reasoning return the original Setup Assist result through the baseline callback. Rejected grounded output never becomes a GENERAL item. Numerical tuning proposals are outside the Phase 1 grounded contract. The live provider and private vehicle, telemetry and history adapters remain unwired. Synthetic generation and semantic-review callbacks exercised the full PostgreSQL-to-citation path.

## Class coverage

Counts below are pending entries with explicit class attachments. One draft may attach to multiple classes. Conditional entries still require their documented hardware and track context. Additional discipline-wide and universal drafts are kept outside these counts.

| Drafts per class | Classes |
| ---: | --- |
| 25 | Modified |
| 23 | Micro Sprint |
| 20 | GT3 and `road_gt3`, GT4 and `road_gt4`, Production Track Car, Touring Car, Spec Miata, TCR |
| 16 | Lightning Sprints, `road_formula_winged` |
| 10 | Pavement Late Model |
| 9 | Dwarf Cars, Late Model, Winged Sprint Cars, Non-Wing Sprint Cars, Prototype, `road_prototypes` |
| 7 | Pavement Legends |
| 4 | `road_karts`, RC Oval |
| 3 | Shifter Kart, Clutch Kart |

There are 24 explicitly covered class/discipline pairs. Dirt Legends, most stock and grassroots classes, other formula subclasses, motorcycles and most RC classes need class-specific sources. Sprint and Modified coverage is concentrated in the supplied chassis and conditions. iRacing material stays in the simulation domain without release-ready advice. Author and edition metadata, manufacturer applicability outside known examples, OCR marked pages and diagram-only information remain editorial work.

The Driver61 PDF contains competing damper directions and no direction was taken from the conflicting section. The Hyper wingless draft refers to the setup note and the mixed baseline remains on hold. Contents listings, the unidentified chassis chart and the brochure stay outside approved evidence. The Engineer to Win collection includes a contents list and a materials excerpt. The Bolles copy is a 17-page excerpt. The index helps find missing topics and potential conflicts. It cannot establish that a search result, OCR table or OCR equation supports a recommendation.

## Retrieval, operating cost and activation

Phase 1 uses GIN-indexed PostgreSQL full-text search with applicability filters. The corpus fits comfortably in a local database and required no paid ingestion, model calls, embeddings or hosting. The separate private index is useful for technical review without giving the reader access to raw text.

Hybrid retrieval is suitable for growing synonym coverage, such as push versus understeer and tie-down versus rebound. Compare keyword retrieval against versioned embeddings of approved original-language summaries only. Apply the same domain, hardware, approval and conflict filters before accepting candidates. Compare rank fusion to the keyword baseline on a class-stratified evaluation set using top-k relevance, citations with actual claim support, cross-class leakage and latency. No vector index or external embedding job is installed. [Supabase hybrid search](https://supabase.com/docs/guides/ai/hybrid-search)

| Future cost | Planning estimate |
| --- | --- |
| Local validation and keyword search | $0 incremental service cost |
| Separate managed database | A Supabase Free project offers 500 MB of database capacity. A standalone Pro database starts at $25/month before extra usage. Existing paid project capacity may absorb the repository after review. |
| Optional embeddings | At $0.02 per million input tokens, 50,000 tokens of approved summaries would cost about $0.001 to embed initially. Query embeddings, reindexing and storage add usage. |
| Reasoning and independent validation | At the existing model’s published rates, 1,000 requests with an aggregate 4,000 uncached input and 500 output tokens per request would cost about $0.90. Actual input includes validation calls, and pricing depends on the reviewed model and measured traffic. OpenAI lists the dated GPT-4o mini snapshot as deprecated, so confirm a supported provider configuration for Phase 2. |

Estimates exclude reviewer labor, storage or egress above plan allowances and operational monitoring. [Supabase database costs](https://supabase.com/kb/faqs/platform/database-only-cost), [OpenAI embedding pricing](https://developers.openai.com/api/docs/models/text-embedding-3-small), [OpenAI GPT-4o mini pricing](https://developers.openai.com/api/docs/models/gpt-4o-mini)

1. Review and revise priority drafts against the original pages, completing bibliography and technical scope. Record reasons and conflicts through the review ledger before eligibility.
2. Validate roles, the non-exposed schema, private PDF storage and protected reviewer access in an isolated hosted staging project. Provision a narrow server reader and explicit statement, connection and model deadlines.
3. Connect staged server-only handling after existing authorization and usage reservation. Supply independently verified equipment and exact-session telemetry and history. Exercise grounded and GENERAL generation, independent semantic review, outage handling and per-item citation rendering on synthetic accounts and a technical evaluation set.
4. Review class coverage, false-positive applicability, unsupported claims and costs before any separately authorized activation. Keep the Phase 1 flag independent of the January rollout.

## Validation and release protection

- The package’s 28 Node and embedded PostgreSQL checks and 18 Python evidence checks passed. Its PostgreSQL suite used the existing pinned workspace dependency.
- The full workspace suite passed all 1,057 checks.
- The focused suite passed 118 checks, including 17 repository checks and 101 existing Setup Assist and Track Trace checks. Validation used synthetic records, source-free model stubs and embedded PostgreSQL. It covered actual class match and exclusion, hardware, phase sequencing, unsupported citations, multiple-source inference, conflicts, general fallback, timeouts, duplicate intake, approval and withdrawal, and the off switch.
- The sandbox corpus reopened from disk, returned page-level results for a private keyword search and preserved the verified counts. A generated two-page PDF tested native PDF intake, blank-page handling and keyword indexing.
- Local `main` was fast-forwarded to the existing upstream Track Trace commit `1e6618db` before work. All 23 existing modified and untracked files captured at the start retained identical hashes. Phase 1 added files only under `qa/engineering-repository`, `tests` and `docs`.
- Production hosting, production database tables and functions, live Setup Assist, mobile builds, RevenueCat, subscriptions, pricing, grandfathering, purchasing and advertising holds, and the January 1, 2027 release automation were left unchanged. No branch or worktree was created. No push, deployment, remote database write, live model request or customer activation occurred.
