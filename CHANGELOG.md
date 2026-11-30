# Changelog

## Unreleased

- Reconciled post-release documentation with the shipped v0.6.0 state: corrected the README's next
  phase, replaced the stale "uncommitted" release wording in `HANDOFF.md`, marked the pushed tag in
  `docs/OPEN_ITEMS.md`, and added `docs/POST-RELEASE-REVIEW.md`.
- Recorded the failed v0.6.0 Pages deployment (artifact uploaded, then not found by
  `deploy-pages`) as open item H4 and added live-revision verification to the release checklist.
  No product code, review logic, evidence handling or test behaviour changed.

## 0.6.0 - Resource-aware evaluation and comparison (2026-11-25)

- Added optional human review session timing (Start/Finish) to the review model, saved review,
  Markdown export and accessible results panel. It is wall-clock Start/Finish time, not a pure task
  estimate or energy measurement.
- Extended the offline evaluation harness with reviewed-decision completeness, human review time,
  contradiction candidates, proposal acceptance/difference/pending counts, invalid citations,
  optional unsupported-conclusion and misleading-citation label flags, and explicit
  human-confirmed/mixed/AI-assisted label status.
- Added deterministic mode records and a five-mode comparison builder. Missing modes and energy stay
  `unavailable`; AI-assisted quality stays distinct from human-confirmed quality; wall-clock and
  request counts are never converted into energy.
- Added a generated comparison from the controlled deterministic browser fixture plus the preserved
  0.3.0 reference baseline. Only the deterministic workflow resources are populated;
  quality, energy and the other four modes remain unavailable.
- Added `evaluate-resources`, `mode-from-benchmark` and `build-comparison` scripts and tests.
- Added a runnable `evaluate:resources:example` using the committed Django pilot, created output
  directories automatically, and replaced placeholder commands with explicitly labelled paths.
- Noted that interactive zsh does not treat leading `#` lines as comments by default; command blocks
  in the README now avoid comment-only lines.
- Added `HANDOFF.md` and `docs/OPEN_ITEMS.md` with verification evidence, release steps, remaining
  experiment blockers and deferred hardening items.
- Test suite now 116 tests.

## 0.5.0 - Controlled browser and command benchmarks (2026-11-25)

- Added a reproducible offline-fixture browser benchmark (`scripts/browser-benchmark.mjs`) covering
  discovery, analysis, prompt generation, recorded proposal import and review export. Cold browser
  startup and cold page load are reported separately from warm runs.
- Added synthetic GitHub API fixtures and a dependency-free static benchmark server under
  `benchmarks/`; fixture mode makes no live repository request. Live-network mode is a separate
  optional experiment.
- Added a batched command benchmark (`scripts/command-benchmark.mjs`) for `npm run evaluate`,
  `npm run check` and the telemetry-overhead workload.
- Recorded wall-clock browser and command observations in `evaluations/resources/`; documented the
  CodeCarbon process/descendant wrapping for both benchmarks.
- Fixed the repository URL HTML `pattern` so it compiles under the `v`-flag rules used by current
  Chrome; the browser benchmark no longer reports that console error.
- Documented Playwright as an optional, non-persistent benchmark dependency and preserved the
  no-browser/no-Python normal test path.
- Added Phase 3 benchmark/fixture tests; test suite now 116 tests.

## 0.4.0 - CLEER-ready resource accounting (2026-11-25)

- Archived the 0.3.0 quality baseline (43/43 tests, 70.0% precision, 73.7% recall) before changing
  the evaluation harness; recorded fixture checksums, target SHA and unavailable resource coverage.
- Added stable deterministic `reviewId`, per-execution `reviewExecutionId` and review revision
  identifiers, plus a synchronous, tested SHA-256 implementation for metadata hashes.
- Added bounded, metadata-only telemetry for GitHub request type/status/duration/bytes, immutable
  cache hits and misses, retries and rate limits; evidence processing counters and wall-clock time;
  WebMCP invocations, repeated reads, result sizes and failures; and prompt size/hash/truncation.
- Added no-network provider-neutral AI usage import for Anthropic-shaped, OpenAI-shaped and canonical
  records. Preserved cache creation/read and reasoning categories; prevented request/session double
  counting; made missing categories `null` rather than zero.
- Added a validated CLEER dataset import and session estimator with checksum, license and component
  checks, explicit model-match states, published mean/SD preservation and no invented bounds.
  Request-level CLEER energy is explicitly unsupported because CLEER publishes per-session figures
  only.
- Added a separate, explicitly labelled token-intensity dataset interface and synthetic fixtures for
  testing; no real coefficients are bundled.
- Added optional CodeCarbon 3.x CSV import with kWh→Wh and kgCO2e→gCO2e conversion, boundary/overlap
  rejection and undetected-GPU handling as `null`, plus macOS/zsh documentation and a batched
  measurement procedure.
- Added a sanitized resource-evidence export, optional resource section in review JSON/Markdown, and
  an accessible resource panel with local AI usage and CodeCarbon import controls.
- Fixed the AI prompt truncation double-count so a normal full review is not silently dropped while
  the prompt is below its cap; oversized bundles are pruned from the end and marked partial.
- Added a telemetry-overhead benchmark (`npm run resource:overhead`), 57 new tests (100 total), and
  versioned resource schema, factor manifest and documentation.
- Preserved static-first GitHub Pages deployment, no mandatory backend/AI/Python, existing saved
  reviews, human decision control, offline evaluation and AGPL-3.0-only licensing.

## 0.3.0 - Phase 1 discovery, evaluation and WebMCP (2026-11-20)

- Renamed the project **FASTER** (Framework for Accessible, Secure, Traceable, Evidence-based Review); the product remains the Repository Review Assistant.
- Relicensed original code and original questions from MIT to **AGPL-3.0-only**; added `NOTICE`, a source-offer link in the site footer and deployment guidance.
- Added a pull-request `Check` workflow and made the GitHub Pages deploy depend on `npm run check`.
- Added `docs/DEPLOYMENT.md` for GitHub Pages, AGPL section 13, custom domains and the deferred Cloudflare MCP service.
- Recorded the Phase 0 audit in `docs/BASELINE.md`.
- Fixed Phase 0 blockers F1-F5: answer changes keep keyboard focus and scans focus the results heading; muted text uses a contrast-safe adaptive token; the file input no longer overflows at 320 CSS px; extensionless `README`/`LICENSE`/`CHANGELOG` and more text formats are discovered; analysis stops with guidance when no reviewable document exists; review packs carry an explicit version through UI, JSON, Markdown and WebMCP.
- Added a two-step discovery flow: repository metadata and API budget, a ranked document inventory with selected/skipped counts and reasons, explicit project-type suggestion/confirmation, and a 16-document selector before analysis.
- Added issue/PR labels, timestamps and verified merged state to evidence; added retrieval timestamps and inventory coverage to the review record and Markdown export.
- Merged multiple rules per question, round-robined evidence across documents/discussions/code, and replaced AI-prompt slicing with a structurally bounded, valid JSON bundle.
- Replaced substring matching with word-boundary terms, NFKC normalization and a possible-negation hint.
- Added strict saved-review validation and bound AI proposals to repository, commit and pack version; mismatched suggestions cannot be applied.
- Added optional reviewer identity, decision timestamps and decision origin to reviews and Markdown exports.
- Added bounded retries for 429/403/5xx GitHub responses with reset guidance, low-budget warnings and mocked adapter tests.
- Added bounded in-memory tree/blob caching by immutable SHA.
- Added an optional monorepo subdirectory scope and displayed issue/PR labels and dates with evidence.
- Added Markdown/HTML section context, possible-normative hints, contradiction hints, snippet deduplication and the repository homepage link.
- Added candidate canonical/documentation link extraction from selected sources; links are unverified and never fetched automatically.
- Expanded browser WebMCP from four to eight read-only tools with input/output schemas, bounded results, activity events and a discoverable tool catalogue/example prompt. Verified with Chrome's `--enable-features=WebMCP`; the no-flag fallback remains fully functional.
- Added an offline, model-neutral evidence/AI-proposal evaluation CLI with a recorded Django review/label fixture; no Cloudflare or model API is required.
- Expanded the test suite from 12 to 43 tests, including UI/contrast/reflow guards, pack-version consistency, inventory/type suggestions, evidence diversity and AI-prompt bounds.
- Recorded the build retrospective in `docs/LEARNINGS.md`.

## 0.2.0 - Generic-first consolidation (2026-11-19)

- Reframed the application from W3C-first horizontal self-review to generic GitHub repository review.
- Added general default pack (20 questions/rules), retained optional W3C draft pack (22 questions/rules).
- Added target type, review goal and priority document inputs, plus default-branch handling.
- Added bounded PR retrieval alongside existing issues, source and optional code samples.
- Preserved provenance metadata, separate AI proposals, human decisions, exports, read-only browser WebMCP.
- Expanded data validation and test coverage from 6 to 12 Node tests.
- Consolidated implementation guidance and project documentation in the distributable ZIP.

## 0.1.0 - Initial W3C-aligned static prototype

- Built static GitHub repository scan, draft evidence discovery, review decisions and exports.
