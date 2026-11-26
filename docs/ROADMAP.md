# Roadmap with testable milestones

## Implemented baseline, v0.2

- [x] Generic public GitHub intake with optional branch/tag/SHA, document path and target type.
- [x] Default general pack, optional W3C draft pack, 42 total original exploratory questions across both packs.
- [x] Bounded source, issue and PR discovery; line-level candidate snippets with source links.
- [x] Draft answers, human rationale, separate AI proposals, Markdown/JSON export, saved-review import.
- [x] Read-only draft WebMCP integration with no-AI normal-browser fallback.
- [x] Data validation and 43 unit tests (116 after v0.6.0).

## Resource accounting Phases 0–2 (2026-11-25)

- [x] Archived 0.3.0 quality baseline and fixture checksums before harness changes.
- [x] Stable review/execution identifiers and review revision.
- [x] Metadata-only telemetry: GitHub requests/cache/bytes/retries, evidence processing, WebMCP, prompt metadata.
- [x] Provider-neutral AI usage import with request/session reconciliation and missing-as-null preservation.
- [x] CLEER dataset validation, model matching, session estimation and explicit request-level refusal.
- [x] Token-intensity dataset interface with synthetic fixtures; no real coefficients bundled.
- [x] Optional CodeCarbon CSV import with boundary/overlap rejection and undetected-GPU null handling.
- [x] Accessible resource panel and sanitized resource-evidence export.
- [x] Telemetry overhead benchmark (`npm run resource:overhead`).
- [x] Phase 3: controlled offline-fixture browser benchmark and batched command benchmark.
- [ ] Phase 3: committed CodeCarbon energy measurement of the browser workload.
- [x] Phase 4: resource-aware evaluation metrics, optional human review timing and a generated five-mode comparison with explicit unavailable states.
- [ ] Phase 4: human-confirmed labels and a quality-bearing mode record.
- [ ] Phase 5: actual provider usage in prompt-vs-WebMCP experiments.
- [ ] Phase 6: sustainability review questions and resource-evidence discovery in reviewed repositories.
- [ ] Phase 7: Tune My Repos aggregation and observational budgets.

## Phase 0 remediation (2026-11-19)

- [x] Answer changes keep keyboard focus; the results heading receives focus after a scan.
- [x] Muted text meets WCAG 1.4.3 in light and dark themes; 320 px reflow no longer overflows.
- [x] Extensionless `README`/`LICENSE`/`CHANGELOG` and common text formats are discovered.
- [x] Analysis stops with guidance when no reviewable document is found.
- [x] Review packs carry an explicit version through UI, JSON, Markdown and WebMCP.
- [x] Evidence rule merging, discussion-aware evidence diversity, and structurally bounded AI prompts.
- [x] Bounded in-memory tree/blob cache by immutable SHA.
- [x] Optional monorepo subdirectory scope.
- [x] Issue/PR labels and timestamps displayed with evidence.
- [x] Markdown/HTML section context, possible-normative hints, contradiction hints and snippet deduplication.
- [x] Repository homepage/published link from metadata.
- [x] Candidate canonical/documentation links extracted from selected sources (unverified).
- [x] Model-neutral evidence/AI-proposal evaluation harness with recorded pilot labels.
- [x] Reviewer identity, decision timestamps/origin and strict saved-review validation.
- [x] AI proposals bound to repository, commit and pack version; cross-review application blocked.
- [x] Mocked GitHub adapter tests and bounded 429/403/5xx retry behaviour.
- [ ] Remaining baseline findings F8 (semantic matching), F13 (DOM integration) and F16 (cache).

## Phase 1 discovery (2026-11-20)

- [x] Discovery returns a ranked inventory with selected/skipped counts, sizes, reasons and truncation warnings.
- [x] Reviewer selects up to 16 documents; implementation code is sampled up to 4 files.
- [x] Transparent project-type suggestion with an explicit "Use suggested type" action (never auto-confirmed).
- [x] Repository metadata (description, topics, license, language, archived, default branch) and API budget.
- [x] Issue/PR labels, timestamps and verified merged status carried into evidence.
- [ ] Canonical/published document discovery and monorepo subdirectory scoping.
- [ ] Preliminary Django pilot recorded with 25 AI-assisted labels (70% precision, 74% recall); independent human confirmation pending.

## Deployment baseline (2026-11-19)

- [x] GitHub Pages deployment through Actions, gated by `npm run check`.
- [x] AGPL-3.0-only licensing, `NOTICE`, and a visible Corresponding Source link.
- [x] Documented deployment, custom-domain and source-offer requirements.
- [ ] Optional Cloudflare remote MCP service (Phase 6, not a Pages backup).

## Milestone 1: Remaining discovery hardening

- [ ] Canonical and published-document detection, including ReSpec/Bikeshed output.
- [ ] Multiple target roots (single subdirectory scope is implemented).
- [ ] Better GitHub rate-limit retry/cache handling; the current UI shows the remaining budget.
- [ ] Integration tests against non-W3C public project snapshots.
- [ ] Full browser keyboard/zoom/forced-colors manual review.

## Milestone 2: Evidence quality

- [ ] Structured Markdown/HTML/ReSpec/Bikeshed parsers with headings and normative/informative designation.
- [ ] Distinguish code behavior from specification requirements, PR proposals from merged changes, and absence from failure.
- [ ] Evidence graph: passages -> questions -> decisions -> citations, with counterevidence.
- [ ] Human-published reference fixture set and precision/recall evaluations.

## Milestone 3: Questionnaire ecosystem

- [ ] First externally versioned review pack, with citations, licensing, original IDs and review status.
- [ ] General-purpose plugin loader and pack validation tests.
- [ ] Separation between context-specific prompts and generic reusable review evidence.
- [ ] Real W3C questionnaire import where licensed/appropriate; experimental sustainability pack separately governed.

## Milestone 4: BYO AI and WebMCP

- [x] Expanded to eight read-only browser tools with input/output schemas, activity events and a discoverable in-page tool catalogue.
- [ ] Optional model adapters.
- [ ] Provider-neutral input/output, cited provenance, human confirmation and prompt-injection testing.
- [ ] Explain data/energy cost of optional local browser model downloads; avoid hidden paid API calls.
- [ ] End-to-end test with an external browser agent/assistant; current verification uses Chrome's WebMCP feature flag.

## Milestone 5: Review continuity

- [ ] Diff evidence and decisions across commits, releases and pack versions.
- [ ] Invalidate previously approved conclusions when supporting evidence changes.
- [ ] Exports compatible with issues, review systems and later OpenACR when appropriate, **without conflating report types**.

## Milestone 6: Remote MCP and additional sources

- [ ] Authenticated caching backend only if scaling and use cases justify it.
- [ ] Conventional remote MCP separate from browser WebMCP.
- [ ] Additional repository and document sources, properly permissioned and tested.

Each milestone should deliver a runnable state, documented limitations, measured test results and no automatic fabricated conformance claims.
