# Track Trace — Lap Blueprint naming and Home menu styling

November 25, 2026 (America/Los_Angeles). Primary checkout, `develop/onlyfast-2027`. This report describes only the presentation follow-up to the existing uncommitted [BETA implementation](ONLYFAST_2027_TRACK_TRACE_BETA_REVIEW.md). No commit, push, merge, deployment, database migration or remote write was performed.

The customer-facing feature is now **Lap Blueprint**. Track Trace's four primary actions use the original Home button styles and contain only their icon and title. Original Home source/styles and all existing analysis, recording, authorization and backend behavior remain unchanged.

**One inherited accessibility limitation remains:** forcing the entire root font size to 200% enlarges Home's `rem`-sized icons beyond its fixed grid tracks. This already affects all six original Home buttons and is now inherited by Track Trace's exact shared styling. The normal layout and separate 200% text-only enlargement checks pass; the root-font stress case has icon/title overlap on mobile. It is reported explicitly below, not counted as an overlap-free result. Correcting the shared Home behavior would require a separately scoped change to the original buttons, which this request forbids.

## 1. Files changed in this follow-up

Five application files:

- `src/features/track-trace/TrackTraceMenu.tsx`: import the four existing `homeActionStyles` exports; use Home's icon/title layout, stroke and grid gap; remove subtitles. Existing view IDs, click handlers and recording-disabled conditions remain.
- `src/features/track-trace/TrackTracePage.tsx`: match the actual Home shell's horizontal padding/max widths **only for the menu**. Review, preparation, scanner, library and recorder containers retain their previous styling and behavior.
- `src/features/track-trace/views/SessionDetailPage.tsx`: section title changes to Lap Blueprint; internal section ID `overall` stays.
- `src/features/track-trace/views/OverallAssistPanel.tsx`: accessibility label and appropriate expanded-section description change. State, deterministic analysis, AI request/fallback and evidence rendering remain.
- `src/features/track-trace/circuit/overallAssist.ts`: only the customer-visible no-valid-laps instruction changes its feature name. Exact source comparison confirms no other change to this file.

Verification/preview files:

- `tests/trackTraceNavigation.test.ts`: replace the obsolete subtitle expectation with exact icon/title-only labels, shared styling and stroke assertions; preserve permission/navigation checks.
- `tests/trackTraceOverallAssist.test.ts`, `tests/trackTraceOverallSecurity.test.ts`: test display names only; internal calls and behavioral assertions stay unchanged.
- `qa/automation/track-trace-navigation.mjs`: measure actual Home/Track Trace cards, use Home's real dashboard shell in the fixture, add 430 px, retain existing navigation/linking checks and capture reference screenshots.
- `qa/automation/track-trace-beta-browser.mjs`: new UI/accessibility names, 430/1024 px coverage, separate root-font/text-only enlargement results. Existing selection, caching, review, replay, historical and fallback assertions remain.
- `qa/automation/build-track-trace-beta-preview.mjs`: current gallery labels, Home comparison images and explicit accessibility-stress captions.
- `docs/ONLYFAST_2027_TRACK_TRACE.md` and this report: current presentation entry and evidence.

There are **13 task files**, including this new report. All earlier uncommitted work, the regression audit, and historical reports remain preserved. `HomeLanding.tsx`, `homeActionStyles.ts`, SetupDashboard, mechanical Setup Assist, entitlement code, backend functions, SQL artifacts and existing migration files are byte-identical to the start of this follow-up.

## 2–3. Rename and retained compatibility identifiers

Session Review's collapsed header is **Lap Blueprint**. Its analysis region is labelled **Lap Blueprint measured driving strategy**. The empty-state instruction also uses Lap Blueprint. Expanded help uses the requested short description: “Turn your best corners and sectors into a complete driving plan.” Mechanical Setup Assist remains identified separately. The longer description is not duplicated because this panel already explains its measured plan and evidence.

Repository searches were run for `Overall Assist`, `overall_assist`, `overallAssist` and `OverallAssist`. A TypeScript/JSX literal scan found **zero old-name customer-facing literals in `src/`**. No onboarding/button/loading/error/tooltip reference elsewhere in the application required a rename. Backend source contains no old customer-facing title requiring deployment. The preview gallery and relevant UI test names/selectors use the new name.

Intentionally retained:

| Identifier / occurrence | Reason |
| --- | --- |
| `circuit/overallAssist.ts`, `buildOverallAssist`, `buildCompatibleOptimum`, `OverallEvidence` | Existing deterministic analysis module, API and types; no calculation refactor |
| `OverallAssistPanel`, `overallAssistService.ts` | Internal component/service imports; customer-facing labels are changed |
| `createOverallAssistHandler`, `track-trace-overall-assist` function directory/name and config entry | Existing authenticated API/function contract; no redeployment or endpoint rename |
| `track_trace_overall_v1` | Structured evidence version remains compatible |
| Review section key `overall` and `trace-section-overall` | Existing local expansion/accessibility linkage; visible heading and accessible name are renamed |
| Existing test filenames and `overall-assist` screenshot slugs | Internal tooling/artifact paths, not a customer-facing feature title |
| One source comment saying review/Overall Assist share a guard | Internal implementation documentation, not rendered text |
| Prior BETA report, regression audit and historical file inventory | Historical records retain the name used at the time; the foundation's current entry points to this report |

The exact snake-case token `overall_assist` has no current source occurrence requiring conversion. No database field, RPC, analytics key, storage identifier, saved analysis version or historical data was renamed.

Search evidence: `tmp/lap-blueprint/remaining-identifiers.txt`. Presentation-only source/preservation evidence: `tmp/lap-blueprint/presentation-scope-report.json`.

## 4. Calculations, stored data and functionality preserved

The pre-edit snapshot fingerprints **19,987 existing files**. Verification permits only the 12 explicitly listed preexisting task files to change, plus this new document. It confirms:

- The entire deterministic analysis source equals its previous contents after replacing the one empty-state name literal.
- Session detail differs only in the collapsed section's display title.
- The recommendation panel differs only in its accessibility label and explanatory paragraph.
- Track Trace page differs only in menu-container classes; routing callbacks are unchanged.
- All backend/SQL/storage files, original Home code and shared styles remain unchanged.
- All other preexisting files are unchanged. The prior foundation audit also still confirms 160 protected files, recorder handlers/GPS callback/effects and the original optimum algorithm remain intact.

Fastest corners, original optimum-sector calculations, line analysis, quality/uncertainty checks, AI fallback, owner-scoped caching and lap selection retain their behavior. No historical conversion or migration is needed. The current historical-format testing fixture still preserves 502 GPS/speed/acceleration/G samples, two laps, four sectors, a map and stored analysis; its original 20-second optimum remains, and absent corner boundaries produce no invented plan.

Sportsman locks/upgrade, equal Pro/Factory access, four menu destinations, standalone/setup-linked preparation, exact setup-session linking, community selection and scanner-denial behavior pass existing checks. No Gumball path or subscription/billing change was introduced.

## 5. Actual Home versus Track Trace measurements

The browser comparison renders the actual `HomeLanding.tsx` and actual Track Trace route with the same built CSS. Its Home fixture reproduces SetupDashboard's `max-w-7xl px-4 sm:px-6 lg:px-8` shell; both menu grids use Home's `max-w-5xl` content width. Each Track Trace card's complete measured geometry and checked computed styles match an actual original Home card, including padding, icon size/stroke/color/relative placement, typography, border, radius, layout and alignment.

Shared imports are `homeActionCardClassName`, `homeActionIconContainerClassName`, `homeActionIconClassName` and `homeActionLabelClassName`. The existing Home layout classes are used verbatim. There are no independent Track Trace card heights or icon-size overrides, and no changes to the original six buttons.

| Viewport width | Home card width | Track Trace card width | Track Trace height | Equivalent Home height | Padding top/right/bottom/left | Icon | Grid gap |
| --- | ---: | ---: | ---: | ---: | --- | --- | ---: |
| 320 px | 141 px | 141 px | 78 px | 78 px | 4 / 8 / 4 / 8 px | 32×32 px | 6 px |
| 360 px | 161 px | 161 px | 78 px | 78 px | 4 / 8 / 4 / 8 px | 32×32 px | 6 px |
| 390 px | 176 px | 176 px | 78 px | 78 px | 4 / 8 / 4 / 8 px | 40×40 px | 6 px |
| 430 px | 196 px | 196 px | 78 px | 78 px | 4 / 8 / 4 / 8 px | 40×40 px | 6 px |
| 768 px | 352 px | 352 px | 200 px | 200 px | 24 / 24 / 24 / 24 px | 64×64 px | 16 px |
| 1024 px | 472 px | 472 px | 200 px | 200 px | 24 / 24 / 24 / 24 px | 64×64 px | 16 px |
| 1280 px | 504 px | 504 px | 200 px | 200 px | 24 / 24 / 24 / 24 px | 64×64 px | 16 px |

All icons use stroke width **2.2**, color `#00A8E8`. Cards use white background, 1 px solid `#E5E7EB` border, 12 px radius on mobile/16 px at the desktop breakpoint. Labels use weight 600, Home's 16/18/34 px responsive sizes and left/center alignment. Icon containers match Home's 32×48 / 48×48 / 64×64 px responsive sizes. Mobile icons sit left of the title; larger layouts stack them with Home's existing title margin.

The four-button grid is **162 px high on mobile** (two 78 px rows plus 6 px gap), and **416 px** at the requested tablet/desktop widths (two 200 px rows plus 16 px gap). It matches two standard Home rows. Natural content wrapping is preserved: Home's longer Continue Saved Setup causes its first row to reach 82 px at 320 px and 219 px at 768 px. Those existing rows were not forcibly resized. An additional retained 640 px check has Home 200/219 px card types; Track Trace's first row naturally reaches 219 px while its second stays 200 px. Each still matches an actual Home card with the corresponding wrapped-content geometry. Matching shared styles does not mean clipping a longer Home label to a fixed height.

Detailed measurements for all cards at all eight checked widths: `tmp/track-trace-parity/navigation/report.json`.

## 6. Mobile screenshots, height and text-scaling verification

Nine review/menu configurations were exercised: 320×568, 360×640, 390×844, 430×932, 390×480, 768×1024, 1024×900, 1280×900 in Chrome and 390×844 in WebKit. Normal menu cards are all visible within these phone heights, including 390×480 with the synthetic QA banner present. The compact title/BETA badge and existing collapsed BETA notice remain visible. No normal-layout horizontal overflow, clipping or excess menu scrolling was observed. All four actions and mobile back navigation retain their correct destinations.

**Text-only enlargement to 200%:** all actions remain accessible, cards grow naturally, no page overflow or icon/title overlap in any of the nine configurations. Labels wrap; card height is not artificially clipped.

**Root font forced to 32 px:** no page-level horizontal overflow and all actions remain accessible, but all four Track Trace mobile icons overlap their label boxes. Tablet/desktop do not show this overlap. A separate check of unmodified Home at 320/390 px reproduces overlap in all six original buttons. The root font scales `rem` icon dimensions while Home's fixed pixel grid tracks do not grow. This is an inherited shared-style limitation, now present in Track Trace because exact Home styling was requested. It is **unresolved**, and the gallery includes both Home and Track Trace evidence. The browser report records the overlap count instead of claiming the stress case is fully clean. The original shared Home styles were not changed to hide it.

Evidence: `tmp/track-trace-beta/browser-report.json`, `tmp/lap-blueprint/home-scale-report.json`, normal/root-font/text-only screenshots. Normal menu/reference images are `tmp/track-trace-parity/navigation/{home-actions,trace-actions}-390.png`; current renamed review and menu images are under `tmp/track-trace-beta/screenshots/`. Previous screenshots/gallery are retained in `tmp/lap-blueprint/before-screenshots/` and `before-gallery.html`.

## 7. Test results

| Check | Result |
| --- | --- |
| All focused `tests/trackTrace*.test.ts` suites | **133 passed, 0 failed, 0 skipped** |
| Navigation unit tests | Passed; exact four icon/title-only labels and shared style/stroke assertions updated to the requested contract |
| Full existing regression | **912 passed, 5 failed, 0 skipped**; same five audited failures |
| Existing navigation browser harness | All **8 widths** pass, including seven requested widths plus 640 px; both Pro/Factory, existing locks/upgrade and exact setup linking preserved |
| BETA review/menu browser harness | **9 configurations** complete behavioral checks; normal and text-only layouts pass; root-font limitation explicitly recorded above |
| Historical fixture | GPS/speed/G/acceleration, sectors, map, analysis and original optimum preserved |
| App and Node TypeScript | Passed |
| ESLint on the five changed application files | **0 errors, 0 warnings** |
| Isolated testing preview build | Passed; existing large-chunk advisory remains |
| Presentation/foundation source checks | Passed; no calculation, Home, recorder or backend change |
| Local application startup/gallery smoke | Passed; actual testing identity guard reaches Sign In, no JavaScript error; synthetic gallery/images load |

Full regression evidence:

`tmp/qa-automation/2026-11-25T18-53-53.016Z-cc92410b-3845-4513-9f31-e3414b605ed1/report.json`

The five failures remain the two reviewed-artifact CRLF fingerprint checks and three mounted Assist loaders missing `DeferredFeature`. Their exact names, stacks, release implications and proposed fixes are preserved in [the regression audit](ONLYFAST_2027_REGRESSION_FAILURE_AUDIT.md). They were not modified for this presentation task. The suite is still **failed**, not clean.

Commands used include:

```powershell
$traceTests = Get-ChildItem tests/trackTrace*.test.ts | ForEach-Object { $_.FullName }
node --experimental-strip-types --test @traceTests
node --experimental-strip-types --test tests/trackTraceNavigation.test.ts
node --experimental-strip-types qa/automation/runner.mjs regression
npx tsc -p tsconfig.app.json --noEmit
npx tsc -p tsconfig.node.json --noEmit
npx eslint src/features/track-trace/TrackTraceMenu.tsx src/features/track-trace/TrackTracePage.tsx src/features/track-trace/views/SessionDetailPage.tsx src/features/track-trace/views/OverallAssistPanel.tsx src/features/track-trace/circuit/overallAssist.ts
node qa/automation/track-trace-navigation.mjs
node qa/automation/build-track-trace-beta-preview.mjs
node qa/automation/track-trace-beta-browser.mjs
node --experimental-strip-types qa/automation/track-trace-beta-historical.mjs
node qa/automation/verify-track-trace-beta-scope.mjs
```

Browser commands use the installed Playwright module via `ONLYFAST_PLAYWRIGHT_MODULE`. Preview build uses the existing exact testing-branch environment and testing public key, with the exact testing Supabase URL and purchasing/advertising holds. No environment file or provider key was changed. Temporary scope, historical, lint, TypeScript/build and browser logs are in `tmp/lap-blueprint/`.

## 8–9. Local preview and unresolved items

- [Visual gallery with actual Home/Track Trace comparison](http://127.0.0.1:4200/gallery.html)
- [Interactive Track Trace menu](http://127.0.0.1:4200/track-trace)
- [Renamed Lap Blueprint in synthetic session review](http://127.0.0.1:4200/track-trace?view=review&session=10000000-0000-4000-8000-000000000001)
- [Actual isolated testing application — sign-in required](http://127.0.0.1:4201/app)

The visual preview uses actual integrated components and a clearly labelled synthetic fixture, with no backend connection or physical GPS. The actual application build verifies only the approved testing backend before mounting. Startup verification reads that testing identity RPC; no remote writes or production backend calls occur in this follow-up. Preview processes run hidden, with PIDs in `tmp/track-trace-beta/local-processes.json`.

Unresolved: mobile root-font-200% overlap inherited from exact Home styling; the same five previously audited full-suite failures; prior physical-device/provider/share-code/scan-cleanup dependencies documented in the BETA/corrective reports. This presentation task does not certify real GPS or production-history acceptance or activate those integrations. A future accessibility correction should review the shared Home layout as one scope rather than making Track Trace silently diverge again.
