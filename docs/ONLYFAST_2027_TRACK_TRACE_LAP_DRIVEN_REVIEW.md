# Track Trace — lap-driven Session Review

November 25, 2026 (America/Los_Angeles), primary checkout on `develop/onlyfast-2027`. This is the separately requested Session Review follow-up. It began after the [regression corrections](ONLYFAST_2027_REGRESSION_FAILURE_AUDIT.md#correction-results--november-25-2026) reached **917 passed, 0 failed, 0 skipped**. Those corrections remain preserved.

Opening a saved session now selects its first valid recorded lap and automatically loads its core telemetry. Six compact analysis actions replace the ten collapsed category cards. Existing timing, sensor, corner, optimum, Lap Blueprint, storage and authorization algorithms are unchanged.

## 1–3. Layout, default selection and immediate telemetry

The main view contains:

1. Compact session summary: fastest lap, average lap, valid lap count and duration.
2. One primary-lap selector and the existing units selector.
3. Recorded replay/scrub controls and selected-lap time, top speed and available stored average speed.
4. The original animated G-force indicator/readouts, a recorded speed graph and the selected lap's available GPS trace.
5. Six compact analysis buttons, plus access to session observations.

The selector reuses OnlyLaps' original `getDefaultSelectedLap` helper with the valid recorded laps. It chooses the first valid lap in recorded lap-number order, skips an excluded first lap and never substitutes the fastest lap for the first recorded valid lap. Excluded laps remain labelled and disabled in the selector, with their stored information available through observations.

If there are no valid completed laps, the primary selector is disabled and the page gives a concise empty state. A Free Record session with no completed laps can still display its actual session GPS/speed/motion without inventing a lap. With all-invalid completed laps, the page does not choose an excluded lap or automatically fetch a fabricated primary review.

Selecting a different lap returns to the main review and updates its timing, speed, G readings and GPS immediately from the existing owner-scoped detail cache. Replay resets to the newly selected lap, so no previous lap's moving sample remains on screen. Missing G, speed samples or GPS stays explicitly unavailable; stored averages are not filled in with invented values. Errors retain the summary/selection and provide Retry.

The original 0.75 G yellow / 1.50 G red visual thresholds, direction, actual numeric values, normalization and animation smoothing are untouched. The compact original `ReplayTelemetryPanel` keeps the ball/readouts readable without the former duplicate full-sized speed panel. Replay uses the original normalized lap-progress clock pattern, `sampleAtProgress`, `getLapTelemetrySamples`, `getLapReplayPath` and `ReplayMap`; it does not rewrite or generate telemetry. Scrub, play/pause, restart and playback speed are available in the main review. Original raw/smoothed, full/follow and richer replay controls remain in the GPS Trace / Replay tool.

The previous requirement to keep ten sections initially closed has been superseded by this request. The initial selected lap now intentionally triggers detail loading. The authorized summary/full-review/500-row cursor contracts and five-minute owner/revision/session cache remain the same. The three-page 1,203-sample fixture is read once; changing laps or opening tools does not repeat those pages.

## 4. Focused analysis tools

The six actions contain only an icon and title. They reuse the Home card/icon/label styling with a compact review-tool variant: approximately the existing 78 px mobile touch-target height, smaller readable labels and no 200 px desktop minimum. The original four-button Track Trace menu and six Home dashboard actions are unchanged by this follow-up.

| Action | Behavior |
| --- | --- |
| Compare Laps | Keep the primary lap; explicitly choose one other compatible valid lap. No comparison is selected automatically |
| Optimum Lap | Open the unchanged original theoretical sector-sum calculation, source sectors, details and optional original composite replay |
| Corner Analysis | Open the existing selected-lap versus independently fastest valid traversal of each corner |
| GPS Trace / Replay | Open the original `LapComparison` replay interface, including its existing raw/smoothed, playback, follow/full, comparison and detail controls |
| Lap Blueprint | Open the existing session-wide measured driving strategy, evidence, quality safeguards, optional explanation and deterministic fallback |
| Sector Comparison | Open the existing lap/sector table for the primary lap and the explicitly selected reference, where present |

Only the selected tool is displayed. Every focused view has **Back to lap review**, while the primary selector stays available. Primary and comparison choices survive returning to the main review and moving between tools. Selecting another primary lap updates the core review directly. The existing session-observations content, notes, stored analysis, diagnostics, guarded rename and regenerate-preview controls remain accessible through a separate compact button rather than another default accordion.

## 5. Side-by-side comparisons and cached analyses

The UI supports one explicitly chosen reference at a time, matching the original OnlyLaps comparison interface. The reference can be changed freely; it does not preload every lap as an active comparison. Known incompatible provenance cannot enter comparisons: both primary and reference use the existing `lapCompatibility` guard. The original full-lap/sector/corner comparison calculations are not changed.

The comparison view includes the original lap/sector timing table, paired G-force panels visible together on mobile, and paired timing/speed summaries, speed traces and GPS maps. The existing primary/comparison colors distinguish their data. One shared replay/scrub position drives both sets of recorded samples. On narrow phones the paired charts/maps have a labelled, keyboard-focusable horizontal scroll region, keeping each panel readable rather than compressing two maps/plots into tiny graphics. This does not create page-level horizontal overflow. Tablet/desktop can show both larger panels together.

Optimum Lap is computed only when requested, then retained for the compatible session data. Lap Blueprint is mounted on first use and retained while hidden. Its existing memoized evidence and explanation state survive primary-lap changes and returning to the panel. It remains based on all eligible session laps, independent of the individual primary selector. It is not regenerated or sent to AI automatically whenever a lap changes. The browser check explicitly requests an explanation once, receives the existing unavailable-provider fallback, changes the primary lap, reopens Blueprint and verifies that the same state remains with no second provider request.

## 6. Browser/mobile verification and screenshots

Actual integrated components were exercised with explicitly synthetic fixtures in Chrome at 320×568, 360×640, 390×844, 430×932, 390×480, 768×1024, 1024×900 and 1280×900, plus WebKit at 390×844. This includes all requested widths and extra short-screen/iOS checks.

Checks cover:

- First valid lap selected automatically and core speed/G/GPS visible without expansion clicks.
- Immediate selected-lap/value updates and recorded G changes while scrubbing/replaying.
- Explicit comparison choice, two data panels, sector table and retained selection.
- All six focused tools, obvious return navigation and existing original GPS replay.
- Session-wide Blueprint source attribution, cached state and AI outage fallback.
- Excluded first lap, all-invalid history, missing telemetry, error/retry and Free Record.
- The actual exported, labelled synthetic historical-format testing fixture: 502 samples, two laps, four sectors, map and stored analysis; no production telemetry export or mutation.
- No page-level horizontal overflow, no JavaScript errors and no external requests in the isolated fixture runs. Comparison-panel scrolling is intentional and labelled.

The existing navigation harness also retains all eight width checks for original Home actions, equal Pro/Factory access, Sportsman locks/upgrade, independent/mapped preparation, community selection, scanner denial, exact setup-session linking, unsaved setup preservation, both shared-menu entries and unchanged View Shared Setup. Its review helper now uses the automatic primary selection and Sector Comparison tool.

Screenshots are under `tmp/track-trace-beta/screenshots/`. Key images: `android-390-review-primary.png`, `android-390-comparison.png`, `android-390-corner-references.png`, `android-390-optimum.png`, `android-390-overall-assist.png`, `android-390-historical-review.png`, `android-390-invalid-first.png`, `android-390-invalid-all.png`, `android-390-missing-telemetry.png` and `android-390-telemetry-error.png`. Desktop counterparts and a local visual gallery are available. Earlier screenshots were preserved in `tmp/lap-driven-review/before-screenshots/`.

The previously documented shared Home/Track Trace menu limitation at forced 200% **root** font size remains: mobile icons can overlap labels because the shared fixed grid tracks do not grow with `rem` icon sizes. Normal layouts and 200% text-only enlargement checks pass. That separate shared-style issue is recorded in the browser report and gallery, not hidden or claimed fixed by this Session Review task.

## 7. Tests and preservation

Final full regression: **922 passed, 0 failed, 0 skipped**. The five previously audited failures remain fixed; no new failure is present.

| Suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| unit | 805 | 0 | 0 |
| mounted | 94 | 0 | 0 |
| database | 23 | 0 | 0 |

Report: tmp/qa-automation/2026-11-25T23-28-07.589Z-6d33d71c-0309-4073-bf44-3cecdc465ec0/report.json.

Additional verification:

- **138 focused Track Trace tests passed**, zero failures/skips.
- Five new mounted review tests cover first-valid/invalid-first selection, immediate switching with one cache read, explicit comparison/return context, Blueprint retained state and no automatic invalid-lap detail, plus incompatible-primary comparison refusal.
- App and Node TypeScript passed.
- Focused ESLint on the two changed runtime view files: zero errors/warnings.
- Isolated testing preview build passed, with only the existing large-chunk advisory.
- Nine browser configurations complete the review/tool checks; eight navigation widths retain the existing integration checks. Root-font stress limitation is separately disclosed above.

The snapshot taken **after** the regression corrections fingerprints 19,989 existing files. Its preservation check allows only the listed review/QA/foundation-document changes. All circuit calculations, original replay/G components, GPS recording, session mutation handler, setup integration, mechanical Setup Assist, authorization, entitlement, billing and backend/SQL/storage files are unchanged from that checkpoint. The seven approved artifact hashes still match, and the regression corrections are intact. The original session rename/regenerate action handler's source is also checked unchanged. No migration, stored-data conversion or backend deployment is required.

Evidence: `tmp/lap-driven-review/{ui-unit,focused,regression,typescript,typescript-node,build,browser,navigation}.log`, `lint.json`, `preservation-report.json`; `tmp/track-trace-beta/browser-report.json`; `tmp/track-trace-parity/navigation/report.json`.

Commands include all `tests/trackTrace*.test.ts`, the new `trackTraceLapDrivenReview.test.ts`, the existing full regression runner, both TypeScript projects, focused ESLint, the isolated 2027 preview build and the existing navigation/review browser scripts. New unit tests mount the real SessionDetailPage/state/query lifecycle with isolated heavy-view stand-ins; browser checks use the actual telemetry/map/G/analysis components. These layers are not presented as physical-device GPS or native-motion validation.

## 8. Files changed and local preview

Nine files in this UI follow-up:

- `src/features/track-trace/views/SessionDetailPage.tsx` — primary selector, automatic detail, compact tools, focused panels and retained Blueprint.
- `src/features/track-trace/views/RecordedLapReview.tsx` — presentation-only composition of original recorded sample/G/map/chart helpers and replay controls.
- `tests/trackTraceLapDrivenReview.test.ts` — five focused state/query/selection/compatibility tests.
- `qa/previews/track-trace-beta/data.ts` — labelled invalid/missing/outage scenarios and explanation-call tracking, never shipped with the app.
- `qa/automation/track-trace-beta-browser.mjs` — current review interactions, genuine component checks and responsive screenshots.
- `qa/automation/track-trace-navigation.mjs` — update the existing review helper to the new interaction contract.
- `qa/automation/build-track-trace-beta-preview.mjs` — current review/comparison/optimum gallery links.
- `docs/ONLYFAST_2027_TRACK_TRACE.md` — current review entry.
- This report.

The preceding regression-correction changes are separately listed in the audit; this UI task preserves them. The preexisting untracked Lap Blueprint UI report is also preserved.

- [Local visual gallery](http://127.0.0.1:4200/gallery.html)
- [Interactive saved-session fixture](http://127.0.0.1:4200/track-trace?view=review&session=10000000-0000-4000-8000-000000000001)
- [Actual isolated testing app — sign-in required](http://127.0.0.1:4201/app)

Port 4200 serves actual components with a visible synthetic-data banner and no backend connection. Port 4201 serves the exact guarded testing build; startup verification reads only the approved testing environment identity. No production data, RevenueCat configuration, subscriber behavior, standalone OnlyLaps, live GPS engine or unrelated archive behavior was modified. No commit, push, merge or deployment was performed.

Remaining acceptance limits are the existing physical-device/provider/share-code/scan-cleanup items and shared root-font accessibility issue documented in the preceding reports. This task restores the requested lap-driven interaction; it does not activate or fabricate any pending integration.
