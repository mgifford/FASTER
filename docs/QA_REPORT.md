# Quality assurance record for FASTER

Date: 2026-11-20 for v0.3.0; v0.6.0 checks added 2026-11-25; release verification added 2026-12-01.

The historical sections below keep their original dates and scope.

## Verified

- `npm run validate`: both review packs valid; general pack 6 areas, 20 questions, 20 rules; W3C draft pack 6 areas, 22 questions, 22 rules.
- `npm test`: **43 tests passed** covering URL/ref validation, deterministic candidate extraction, immutable file citations, decision/proposal separation, document path safety, data exports, pack authority labeling, pack-version consistency, extensionless-document discovery, inventory/type-suggestion logic, word-boundary matching, rule merging, evidence diversity, AI-prompt bounds, saved-review validation, decision provenance, mocked GitHub discovery/retrieval/retry, scoped inventory, evidence history metadata, section/normative/contradiction hints, snippet deduplication, published-link extraction, offline evidence evaluation and optional WebMCP tool contracts.
- HTML structural static check: 66 unique element IDs, no unmatched `label for` attributes, linked module exists.
- Local HTTP smoke check: `index.html`, JS modules, pack registry and both question-pack JSON files returned status 200 with non-empty bodies.
- JavaScript syntax checks: entry modules and core API code parsed successfully with Node.

## Post-audit verification (2026-11-20, after Phase 0 and Phase 1 discovery work)

- Node 22.20.0: `npm run check` passes, 43/43 tests, both packs validate with versions.
- Headless Chrome 157.0.8103.79 with axe-core 4.10.3: intake and post-scan axe runs report **0 violations**.
- 320 CSS px emulation: `scrollWidth` equals `clientWidth` (320); the file input no longer overflows.
- Keyboard check via CDP: changing an answer keeps focus on `answer-ACC-001`; changing a rationale keeps focus on `why-ACC-001`; a completed scan moves focus to `results-heading`.
- Extensionless-document check: `octocat/Hello-World` (`README` with no extension) now analyses 1 document instead of 0.
- No-document gate: a mocked GitHub tree containing only `index.js` shows the "No reviewable documents" guidance, disables analysis and leaves results hidden.
- Phase 1 inventory: `chalk/chalk` discovery reported 35 discovered files, 5 documents, 23 code files, 7 skipped; it suggested `library`, applied it explicitly, selected 5 documents and 4 code files.
- Phase 1 analysis: the selected sources produced 36 evidence candidates in the verification run before the F8 word-boundary change, 20 questions and 0 automatic decisions; focus moved to `results-heading`, axe reported 0 violations, and both inventory and results fit 320 CSS px.
- Issue/PR evidence now carries labels, timestamps, and verified merged vs. closed-unmerged state.
- Preliminary pilot: Django at `c67d872…` with 25 AI-assisted labels, 70% precision and 74% recall; see `docs/PILOT.md`. Human confirmation is pending.
- Provenance: a reviewer name and decision origin render in the question card; a saved review with a non-GitHub evidence URL or unknown AI evidence is rejected; a mocked 429 retry succeeds and a 403 primary rate limit reports reset guidance.
- Evaluation: `npm run evaluate` reproduces 70.0% precision and 73.7% recall against the 25 AI-assisted Django labels; invalid AI bindings/evidence are reported without changing human decisions.
- Monorepo scope: a mocked `docs` scope discovered only 2 documents and 0 code files; the inventory and results reported the scope and fit 320 CSS px.
- WebMCP (Chrome 157 with `--enable-features=WebMCP`): eight read-only tools registered; `getTools()` returned all eight with read-only/untrusted annotations; `executeTool(list_review_packs)` returned both packs; `toolactivated` updated the live activity line; no console errors.
- WebMCP fallback (Chrome without the flag): status reported unavailable, all eight tool descriptions remained visible, and the panel fit 320 CSS px.
- History metadata: issue/PR evidence displayed `labels: privacy`/`security` and created dates from the mocked API.
- Pack version check: the review summary and Markdown export record `v0.2.0`.

## Not verified

- Live public GitHub REST API retrieval under quota exhaustion, private repositories or changed/renamed repositories; the normal live scans did succeed.
- Assistive technology tests (VoiceOver, NVDA, JAWS, etc.), manual WCAG assessment or production security review.
- WebMCP in a default browser configuration, Firefox, Safari or a real external agent. Chrome with `--enable-features=WebMCP` was verified; default Chrome 157 without the flag exposes no `document.modelContext`.
- Actual LLM inference or remote conventional MCP, neither of which is implemented.

## Known limitations

- Bounded sampling, not comprehensive crawling; candidate-only keyword matching can produce false positives and miss evidence.
- Issues and PRs are mutable source discussions; exact source file SHA is pinned but discussion snapshot reproducibility is incomplete.
- W3C starter questions are original triage prompts, not full official questionnaires. Sustainability is experimental.
- Project type is suggested from repository evidence and requires explicit confirmation; published-link detection is candidate-only and monorepo scoping covers one subdirectory.

See `docs/VALIDATION_PLAN.md` for future real-repo pilots, accessibility testing and evidence-quality metrics.

## Resource accounting and benchmark verification (v0.6.0, 2026-11-25)

- `npm run check`: **116/116 tests pass**; both packs validate; app-meta version matches package.
- `npm run resource:overhead`: telemetry benchmark runs offline; one event per synthetic evidence run.
- Real CLEER dataset validation: `models.json` schema 1.1.0, 51 models, checksum
  `6235ead80bab89a5472874f1679839e5a833ae06719c440ad5aea1ff58a33f70` matched `meta.json`.
  The dataset stayed in `.tmp/` and was not committed.
- Synthetic CLEER-shaped, token-intensity, AI usage and CodeCarbon fixtures validate in
  `npm run validate`; no real coefficients are bundled.
- Controlled browser benchmark (`scripts/browser-benchmark.mjs`, offline fixtures, Chrome 157):
  20 questions, 44 rendered evidence candidates, 50 discovered candidates, 9 GitHub requests,
  5 cache misses, 2 issues, 2 pull requests, 0 console errors. Warm medians: page 48.0 ms,
  discovery 135.7 ms, analysis 146.2 ms, prompt 33.9 ms, proposal import 39.0 ms, export 30.7 ms.
  Cold browser launch and page load were 1409.4 ms and 241.3 ms in this run (cold launch varied
  from 0.37–1.41 s across local runs). These are wall-clock observations, not energy or CPU time.
- Command benchmark: `npm run evaluate`, 10 runs + 2 warm-ups, median 132.0 ms (range
  121.8–160.7 ms). No CodeCarbon measurement is committed.
- Resource-aware evaluation: the harness now records verified-decision completeness, optional
  Start/Finish review time, contradiction candidates, proposal acceptance/difference/pending counts,
  invalid citations and AI-assisted/mixed/human-confirmed label status. The 0.3.0 precision/recall
  values are unchanged.
- Generated five-mode comparison: only the deterministic fixture mode is partially populated
  (9 GitHub requests, 20 questions, 44 rendered evidence candidates, 0 human decisions, 0 AI
  requests, no energy). Other modes, quality labels and energy are `unavailable`, not zero.
- Browser/mode scripts are optional; `npm run check` does not require Playwright.
- `npm run evaluate:resources:example` completed against the committed Django pilot and wrote a
  mode record with `label_status: ai-assisted-unconfirmed`, precision 0.7, 0 human decisions and
  resources unavailable. It created the output directory automatically.
- Review timing smoke test (local HTTP + Chromium): loading a saved review showed "not started";
  Start changed the live status to in progress; Finish recorded 1.1 s wall-clock and restored the
  correct button states. No application console errors beyond a missing local favicon in the plain
  Python server.
- CodeCarbon 3.3.3 smoke validation (Apple M2, macOS arm64): `codecarbon detect` reported CPU
  load-based tracking, RAM estimation, GPU count 0 and no GPU model. A wrapped short command
  benchmark produced a real CSV that the importer parsed with boundary `process-and-descendants`,
  GPU energy `null`, and source-unit conversion intact. The short, noisy measurement is not a
  benchmark and is not committed.
- Browser smoke check (local HTTP + Chromium): page loads with no application console errors;
  saved review opens; the resource panel renders its definition list; importing the synthetic AI
  usage JSON, the synthetic token-intensity dataset and the CodeCarbon CSV updates metadata and
  leaves review answers unchanged. Importing the real CLEER dataset against request-level AI usage
  correctly reports an unsupported request-level estimate instead of inventing one.
- Not re-run in this phase: full headless axe-core scan, screen-reader testing, 200% zoom and
  forced-colors inspection of the new resource panel. The panel uses native `<dl>`, labelled file
  inputs, a polite status region and text (not color) for unavailable states; manual AT verification
  remains required.
- Not measured: provider inference energy, local CodeCarbon energy, controlled browser workload,
  comparative review modes, water or embodied emissions.
- Release verification (2026-12-01): local `npm run check` (116/116) and `npm run evaluate`
  (70.0% / 73.7%) reproduce. The v0.6.0 Pages deployment failed at `deploy-pages` (the artifact was
  uploaded but not found immediately afterwards), so the live site remains the 2026-11-20 build;
  see [`POST-RELEASE-REVIEW.md`](POST-RELEASE-REVIEW.md). No quality or resource claim depends on
  the deployment.

The 0.3.0 results above remain the quality baseline. Resource evidence is metadata-only and cannot
change a review decision.
