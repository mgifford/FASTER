# FASTER

**Framework for Accessible, Secure, Traceable, Evidence-based Review**

**Repository Review Assistant — version 0.6.0. Experimental, open-source, static-first.**

Enter **any public GitHub repository**, select a review pack, choose a few scoping options, and get a draft evidence-assisted cross-cutting review. The application samples repository documents, optional source code, recent issues and pull requests; maps keyword-based **candidate evidence** to starter questions; lets a human answer those questions; and exports Markdown or JSON. No AI provider, server, paid API or WebMCP browser support is required.

**The default review is general-purpose, not W3C-specific.** A separate, optional W3C-aligned *preparation* pack covers the five existing horizontal-review areas plus draft sustainability questions. Neither pack is an official questionnaire, conformance instrument, audit, or substitute for a standards organization's review process.

> **Pre-release status.** Phase 0 fixes for answer focus, contrast, 320 px reflow, extensionless documents and pack-version provenance are implemented. Remaining limitations and the evidence record are in [`docs/BASELINE.md`](docs/BASELINE.md). Do not present this build as an accessibility or conformance checker.

## Why "FASTER"?

FASTER is the project name; the acronym is a short description, not a standards claim:

| Letter | Word | What it means here |
| --- | --- | --- |
| F | Framework | A reusable engine and review-pack model, not a one-off checklist. |
| A | Accessible | Accessibility is a first-class review area and a requirement for the tool itself. |
| S | Secure | Untrusted source text is data, never instructions; no code execution. |
| T | Traceable | Source repository, commit, path, line, pack version and human decision stay linked. |
| E | Evidence-based | Deterministic evidence first; AI may propose, never decide. |
| R | Review | Human reviewers own the conclusions. |

## Start here

1. Clone this repository (or download and extract the archive) and change into its root directory.
2. Start a static web server:

   ```sh
   python3 -m http.server 8000
   ```
3. Open `http://localhost:8000` in a browser.
4. Enter a **public GitHub repository root**, for example `https://github.com/chalk/chalk`. Leave the ref blank to use its default branch. Extensionless `README`, `LICENSE`, `CHANGELOG` and common documentation formats are recognised; if no document can be found, discovery stops and asks for a document path.
5. Choose the **General cross-cutting review** pack (selected by default), target type and optional focus. Select review areas, then **Discover repository**. Review the committed inventory, confirm or apply the suggested project type, select up to 16 documents, then **Analyze selected documents**.
6. Examine candidate evidence and record human decisions. Export draft JSON or Markdown. Optional: download a bounded prompt for an AI of your choice, import suggestions as *unapproved*, and decide whether to accept them.

Run validation and unit tests (Node 20+):

```sh
npm run check
```

No `npm install` is needed. Do not open `index.html` with `file://`: modules and JSON use `fetch`.

## Included, implemented now

- General-purpose default pack: **20 original exploratory questions and 20 deterministic phrase-discovery rules** across accessibility, internationalization, privacy, security, architecture and sustainability.
- Optional W3C-aligned starter pack: **22 original exploratory questions and 22 rules**, with the five formal W3C horizontal-review areas clearly distinguished from experimental sustainability.
- Dynamic pack selector and scoping inputs (repository, default branch or specified ref, target type, goal, priority document, selected review areas, optional code sample).
- Pinned SHA for repository file citations; relative path and GitHub URL validation.
- Bounded retrieval: discovery returns a ranked inventory with selected/skipped counts, file sizes, reasons and tree-truncation warnings; analysis fetches **up to 16 selected documents, 4 code files, 20 issues, and 10 PRs**. GitHub requests may fail or be rate-limited; the UI reports the remaining API budget.
- Source provenance categories, Markdown/HTML section context, word-boundary discovery, possible-normative and possible-negation hints, contradiction hints and snippet deduplication. Candidate matches **never** mean a question is met, not met or inapplicable.
- Repository homepage/published link from GitHub metadata, plus candidate canonical/documentation links extracted from the selected sources (unverified).
- Human decisions and rationales, unapproved AI suggestion import with verified evidence IDs, saved-review JSON import, Markdown and JSON export.
- Reviewer identity, decision timestamps and decision origin (`human` vs `ai-accepted`) are recorded and exported; reviewer identity is deliberately excluded from the AI evidence prompt.
- Saved-review JSON is strictly validated; AI proposals are bound to the repository, commit and pack version and cannot be applied across reviews.
- A model-neutral evidence/AI-proposal evaluation harness (`npm run evaluate`) with recorded pilot labels; no model call, network call or Cloudflare dependency.
- Read-only, feature-detected draft browser WebMCP tools (`document.modelContext`), with functional normal-browser fallback.
- Project metadata and a transparent project-type suggestion (never auto-confirmed); the reviewer applies it explicitly.
- Optional monorepo subdirectory scope, ranked document inventory, and a bounded in-memory tree/blob cache keyed by immutable SHA.
- Issue/PR samples include labels, timestamps and verified merged status, displayed with the evidence and carried into exports; mutable-source warnings remain.
- Data pack registry with explicit pack versions, validation scripts, **116 automated tests**, and a semantic no-framework UI with reduced-motion and forced-colors provisions. Answer changes keep focus, and a failed document discovery stops rather than fabricating a target. Remaining accessibility gaps are listed in [`docs/BASELINE.md`](docs/BASELINE.md).
- **Resource-aware evaluation (Phase 4):** optional Start/Finish human review timing; verified-decision completeness, human review time, contradiction candidates, proposal acceptance/difference/pending counts, invalid citations and AI-assisted versus human-confirmed label status. A five-mode comparison is generated with `unavailable` for missing modes and energy; no value is inferred from wall-clock time.
- **Controlled benchmarks (Phase 3):** an offline-fixture browser workflow benchmark and a batched command benchmark report wall-clock step/process times. Playwright is optional and not a runtime dependency; no live repository is contacted in fixture mode. Results are not energy measurements.
- **CLEER-ready resource accounting (Phases 0–2):** stable review/execution identifiers; metadata-only telemetry for GitHub requests, cache use, evidence processing, WebMCP invocations and prompt generation; provider-neutral AI usage import with request/session de-duplication; a validated, versioned CLEER session estimator that refuses to invent request-level coefficients; an explicit token-intensity dataset interface; optional CodeCarbon CSV import; sanitized resource-evidence export and an accessible resource panel. The 0.3.0 quality baseline is archived unchanged.
- GitHub Pages deployment through GitHub Actions, gated by the `npm run check` CI job.

## Not implemented

- Complete and versioned official questionnaire ingestion, automated legal or semantic equivalence checks, or authoritative conformance assertions.
- Full-repository indexing, dynamic document discovery for every ecosystem, external URLs, generated ReSpec/Bikeshed outputs, issue comments, full PR diffs, linked tracking systems or comprehensive issue histories.
- High-quality semantic evidence extraction, code execution, real-world accessibility testing, a built-in or local AI model, or direct AI provider calls.
- A controlled prompt-vs-WebMCP resource experiment, measured provider inference energy, a complete CodeCarbon browser benchmark, or any claimed energy saving. The resource framework imports and estimates; it does not yet establish a comparative environmental result.
- Automated answer approval, quantitative LLM confidence calibration, review-comparison across commits, server-side caching, GitHub authentication/private repository access, or write-back to GitHub.
- A conventional **remote** MCP server. GitHub Pages cannot host one; a Cloudflare Worker is the planned optional Phase 6 backend. Browser WebMCP is not a remote MCP endpoint and is not itself an AI model.
- Complete browser-based accessibility QA. Unit tests and headless axe checks pass for the Phase 0 blockers; live testing with diverse assistive technologies is still required. Remaining limitations are recorded in [`docs/BASELINE.md`](docs/BASELINE.md).

## Browser agent tools (WebMCP, optional)

The site exposes **eight read-only tools** to a supporting browser agent through the
[WebMCP draft](https://webmachinelearning.github.io/webmcp/). WebMCP is not a model and not a
remote MCP server; every task remains available in the ordinary accessible UI.

| Tool | Purpose |
| --- | --- |
| `list_review_packs` | Installed packs, versions and draft authority status. |
| `get_review_overview` | Repository/commit, pack, coverage and question counts. |
| `get_question_evidence` | Bounded evidence with section, negation, normative and conflict hints. |
| `list_unresolved_questions` | Unresolved questions with evidence counts and hints. |
| `get_repository_inventory` | Pinned metadata, selected/skipped counts, inspected files and published links. |
| `get_questionnaire_provenance` | Pack version/status, areas and authoritative source links. |
| `get_counterevidence` | Evidence flagged as possible negation or conflicting candidates. |
| `prepare_export_preview` | Bounded draft summary; creates or publishes nothing. |

Tools use explicit read-only annotations, JSON input/output schemas, bounded results and an
in-page activity message when an agent activates one. The **Browser agent tools (WebMCP)**
panel near the top of the page reports availability, lists the catalogue and provides a
copyable example prompt.

Chrome 149 and Edge 150 expose WebMCP through origin trials; for local Chrome testing enable
`about:flags#enable-webmcp-testing` or launch with `--enable-features=WebMCP`. Firefox and
Safari do not currently expose it. No WebMCP tool approves a finding, changes a review answer,
downloads an export or writes to GitHub.

## Resource accounting (optional)

FASTER can record metadata-only resource evidence for an execution and import measurement records.
The ordinary review works without any of it.

- **Deterministic:** GitHub request type/status/duration, reported and decoded payload sizes, cache
  hits/misses, retries, rate-limit responses; documents/bytes, rules, questions, candidates,
  duplicates, hint counts and wall-clock processing duration.
- **WebMCP:** per-tool invocation count, duration, input/output bytes, evidence count, success,
  truncation and repeated reads. This is not model/provider telemetry.
- **Prompts:** size, hash, question IDs, evidence count and truncation. The prompt text is not stored.
- **AI usage:** provider-neutral import for Anthropic-shaped, OpenAI-shaped and canonical records.
  Token categories are preserved; request and session summaries are never added together.
- **CLEER:** a validated, versioned session estimator. CLEER publishes per-session figures only, so
  request-level CLEER energy is reported as unsupported rather than invented. A local factor dataset
  (CLEER or token-intensity) can be imported in the resource panel or by CLI; it is never uploaded or
  stored as coefficients. See [`docs/CLEER.md`](docs/CLEER.md).
- **CodeCarbon:** optional local CSV import, no Python runtime dependency. See
  [`docs/CODECARBON.md`](docs/CODECARBON.md).

These commands work from a clean checkout:

```zsh
npm run check
npm run evaluate
npm run resource:overhead
npm run mode:benchmark -- --output evaluations/resources/modes/deterministic-fixture.json
npm run build:comparison
npm run evaluate:resources:example
```

The import and estimate commands need local files first; they are not runnable placeholders:

```zsh
npm run import:ai -- --review path/to/review.json --input path/to/usage.json --output .tmp/resource-ai.json
npm run import:codecarbon -- --review path/to/review.json --input path/to/emissions.csv --output .tmp/resource-local.json
npm run import:cleer -- --input path/to/models.json --meta path/to/meta.json
npm run estimate:resources -- --review path/to/review.json --usage .tmp/resource-ai.json --dataset path/to/factors.json
```

Interactive zsh does not treat a leading `#` as a comment by default. Copy only the command lines,
or run `setopt interactive_comments` first; the command blocks in this README contain no comment-only
lines.

The browser benchmark is optional and needs Playwright installed without saving it:

```zsh
npm install --no-save --no-package-lock playwright-core
npm run benchmark:browser -- --runs 3 --warmup 1
```

The controlled browser benchmark uses synthetic GitHub API fixtures by default and makes no live
repository request. Playwright is optional and not a FASTER dependency. See
[`docs/BROWSER-BENCHMARK.md`](docs/BROWSER-BENCHMARK.md).

The generated comparison is at
[`evaluations/resources/comparison.md`](evaluations/resources/comparison.md). Only a partial
deterministic workflow record is populated; quality, energy and the other modes are `unavailable`.

The 0.3.0 evaluation baseline is preserved in [`evaluations/archive/0.3.0/`](evaluations/archive/0.3.0/).
The generated comparison uses `unavailable`, not zero, for every unmeasured cell
([`evaluations/resources/comparison.md`](evaluations/resources/comparison.md)). No controlled AI
experiment or energy saving has been demonstrated yet. See
[`docs/RESOURCE-METHODOLOGY.md`](docs/RESOURCE-METHODOLOGY.md) and
[`docs/RESOURCE-EVALUATION.md`](docs/RESOURCE-EVALUATION.md).

## Deployment

The canonical site is **GitHub Pages**, built and deployed by [`pages.yml`](.github/workflows/pages.yml). Pull requests run the same `npm run check` gate through [`check.yml`](.github/workflows/check.yml). See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for repository settings, verification steps, custom domains and the planned Cloudflare MCP service.

Cloudflare is **not** a backup for GitHub Pages. A conventional remote MCP endpoint is a separate service with its own authentication, cache, rate limits, privacy review and cost; it is deferred until the browser workflow and Phase 1 pilot are validated.

## Recommended project layout

| Path | Purpose |
| --- | --- |
| `index.html`, `styles.css` | Accessible static web user interface |
| `src/main.js` | Application state, scoping, human decisions and exports |
| `src/github.js` | GitHub API adapter with bounded, version-pinned retrieval |
| `src/review-core.js` | Pure parsing, candidate evidence rules, review model and AI proposal validation |
| `src/webmcp.js` | Feature-detected read-only browser WebMCP tools |
| `src/resource-ids.js` | Stable review/event identifiers and SHA-256 |
| `src/resource-telemetry.js` | Bounded metadata-only per-execution telemetry |
| `src/resource-evidence.js` | AI usage and CodeCarbon normalization, validation, aggregation and export |
| `src/cleer-estimator.js` | CLEER dataset validation, model matching and energy estimation |
| `benchmarks/` | Synthetic GitHub API fixtures and dependency-free benchmark server |
| `data/resource/` | Resource schema, factor manifest and synthetic examples |
| `data/presets.json` | Registry of interchangeable review packs |
| `data/packs/general/` | Default original exploratory prompts and rules |
| `data/packs/w3c-horizontal-starter/` | Optional W3C-aligned *starter*, not official source text |
| `tests/`, `scripts/` | Unit tests and data-pack validation |
| `.github/workflows/` | CI check and GitHub Pages deployment |
| `docs/IMPLEMENTATION_PROMPT.md` | **Full consolidated handoff prompt**, phased implementation and acceptance criteria |
| `docs/BASELINE.md` | Phase 0 audit, known limitations and remediation priority |
| `docs/PILOT.md` | Preliminary Django security/i18n pilot and labelled evidence |
| `docs/LEARNINGS.md` | Retrospective: what worked, what failed, risks and next steps |
| `docs/EVALUATION.md` | Offline evidence/AI-proposal evaluation harness |
| `docs/RESOURCE-METHODOLOGY.md` | Measurement boundaries, event schema, functional units and limitations |
| `docs/CLEER.md` | CLEER dataset import, session-only limitation, model matching and licensing |
| `docs/CODECARBON.md` | Optional macOS/zsh measurement and CSV import |
| `docs/BROWSER-BENCHMARK.md` | Controlled browser workflow and command benchmark |
| `docs/RESOURCE-EVALUATION.md` | Resource-aware evaluation design and baseline status |
| `HANDOFF.md` | Current v0.6.0 handoff, verification evidence and release checklist |
| `docs/OPEN_ITEMS.md` | Open evidence, experiment, accessibility and hardening items |
| `evaluations/archive/0.3.0/` | Preserved pre-resource quality baseline |
| `evaluations/resources/` | Baseline, mode records, benchmark results and generated comparison |
| `evaluations/` | Pilot review snapshot and 25-passage label fixture |
| `docs/DEPLOYMENT.md` | GitHub Pages, AGPL source offer and future Cloudflare MCP plan |
| `docs/` | Architecture, UX, data schemas, governance, security, WebMCP, AI and roadmap |
| `AGENTS.md` | Instructions for coding agents |
| `START_HERE.md` | Project orientation and build sequence |

## Operating principles

1. **Repo first, framework second.** The app must be useful for ordinary GitHub projects with no W3C connection.
2. **Rules for evidence discovery, humans for outcomes.** Keep `unreviewed`, `AI proposed`, `human confirmed`, `disputed`, `needs investigation` distinct.
3. **Always cite origin and version.** GitHub blobs are pinned to a SHA; issues/PRs remain mutable and are explicitly lower-authority evidence.
4. **No invented compliance or sustainability scores.** A missing keyword is not a failed requirement; a keyword match is not confirmation.
5. **Bring your own AI, optionally.** The normal website works without it, including Firefox without WebMCP support.
6. **Open governance and extensibility.** W3C, WSG, WCAG-EM and OpenACR are possible integrations, **not the core model**. Avoid inventing new standards.
7. **Review privacy and consent.** Nothing is sent to an AI service automatically. Public GitHub source is retrieved directly by the browser. Do not run arbitrary repository code.
8. **Keep the source offer visible.** If you deploy a modified version, publish the Corresponding Source and keep the source link in the UI, as AGPL-3.0 requires.

## What to build next

The most valuable next step is the **first non-W3C labelled pilot** against the new inventory, followed by structured evidence extraction (word-boundary/normative parsing), canonical/published-document detection and review continuity. See `START_HERE.md` and `docs/IMPLEMENTATION_PROMPT.md` for the sequential roadmap. The remaining baseline findings (F8, F11-F13 and F16) are tracked in [`docs/BASELINE.md`](docs/BASELINE.md).

For resource accounting, Phases 0–4 are implemented: the CodeCarbon import foundation, the controlled
browser/command benchmarks, resource-aware evaluation and the generated five-mode comparison. A
committed CodeCarbon energy measurement of the browser workload is still open. The next resource work
is Phase 5, actual provider usage in a controlled prompt-vs-WebMCP experiment. See
[`docs/RESOURCE-EVALUATION.md`](docs/RESOURCE-EVALUATION.md). The v0.6.0 deployment status and
post-release process findings are in [`docs/POST-RELEASE-REVIEW.md`](docs/POST-RELEASE-REVIEW.md).

## License, source and authority

FASTER's original code and original questions are licensed under the **GNU Affero General Public License, version 3 only** (`AGPL-3.0-only`). See [`LICENSE`](LICENSE) and <https://www.gnu.org/licenses/agpl-3.0.html>.

Because FASTER is served over a network, AGPL section 13 applies: users interacting with a modified deployed version must be offered its Corresponding Source. This repository and the **Source** link in the site footer satisfy that offer for the canonical deployment. Keep them available in any fork, mirror or future Cloudflare endpoint.

Linked third-party standards and questionnaires retain their respective licenses and are not redistributed here. Source URLs appear in pack metadata. Official W3C question text is not included. Refer to [W3C horizontal groups](https://www.w3.org/guide/process/horizontal-groups), [W3C document reviews](https://www.w3.org/guide/documentreview/), the [WebMCP draft](https://webmachinelearning.github.io/webmcp/), and [WSG Group Note Draft](https://www.w3.org/TR/web-sustainability-guidelines/) for current source status.
