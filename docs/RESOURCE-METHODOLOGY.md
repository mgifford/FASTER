# Resource measurement methodology

This document defines what FASTER measures, what it estimates, and what it deliberately does **not**
claim. It is the methodology companion to the resource code; it is not an environmental accounting
standard and does not assert conformance with CLEER, CodeCarbon, ISO 14040/14044, the GHG Protocol or
the Software Carbon Intensity specification.

## Research question

> Does structured, bounded evidence retrieval through WebMCP reduce the computational and
> environmental cost of AI-assisted cross-cutting reviews while maintaining or improving evidence
> quality and human-verified outcomes?

The answer is currently **unknown**. This implementation establishes the instrumentation and
estimation boundary needed to test it. No controlled AI experiment has been completed, and no energy
saving is claimed.

## Four separate resource categories

| Category | Examples | Current state |
| --- | --- | --- |
| A. Development resources | AI coding assistance, local tests, CI, documentation builds | Only the repository's deterministic test/CI observation is available. No development telemetry is imported yet. |
| B. Deterministic review resources | GitHub API requests, cache hits, file retrieval, evidence extraction, validation, export | Instrumented in the browser and in the Node modules. Counts and wall-clock durations only. |
| C. AI-assisted review resources | Prompt generation, model inference, cache categories, reasoning, WebMCP calls, retries, proposal validation, human correction | Prompts and WebMCP calls are instrumented. Provider usage can be imported. Inference energy is only available through an imported factor dataset. |
| D. Reviewer-device and infrastructure resources | Browser execution, local model, local server, remote MCP/Workers, network, CI | Optional CodeCarbon CSV import exists. Browser and Cloudflare workloads are not measured yet. |

Do not add these categories into one total unless the physical boundaries are compatible and
overlapping consumption has been removed.

## Review identity and execution identity

| Identifier | Meaning | Stability |
| --- | --- | --- |
| `reviewId` | A deterministic `rv-` hash of repository, commit, app version/revision, pack, selected areas/questions, inspected files, scope and method | Stable across identical analyses |
| `reviewExecutionId` | A `rex-` identifier for one executed analysis | Unique per execution; several AI requests/measurements may belong to it |
| `session_id` / `request_id` | Provider or client identifiers for an AI session/request | Imported; never invented when absent |
| `event_id` | 64-hex deterministic hash of immutable event content, or a bounded event identifier | Used for de-duplication |
| CodeCarbon `run_id` | Opaque measurement run identifier | Not exported; used for measurement identity |

A saved review, one review execution, an AI session and an individual AI request are different
things. An AI session may span several reviews; FASTER does not attribute the whole session to one
review without an explicit binding.

## Event shape

The documented contract is [`data/resource/schema.json`](../data/resource/schema.json) (version
`1.0.0`). The runtime validator is in [`src/resource-evidence.js`](../src/resource-evidence.js).

Every event carries `schema_version`, `event_type`, `event_id`, `review_execution_id`, `review_id`,
`occurred_at`, `recorded_at`, `source`, `quality` and an event-specific `measurements` object.
Accounting conventions are intentionally close to the Drupal Core Lab resource event schema:
metadata-only source, explicit `null`, separate `source.confidence`, and `accounting.counted`.
FASTER does not copy that ledger or its issue/task model.

Event types currently emitted or imported:

- `github-request`, `cache`, `inventory`, `retrieval`, `evidence-processing`
- `webmcp-invocation`
- `prompt-generated`, `prompt-downloaded`
- `export`
- `ai-usage`
- `codecarbon-measurement`

## Deterministic review measurement

### GitHub retrieval

`src/github.js` records, per HTTP request:

- request type (`repository`, `commit`, `tree`, `blob`, `issues`, `pulls`);
- status and success;
- wall-clock request duration;
- response `Content-Length` when exposed by the browser, and decoded JSON size separately;
- cache hit/miss for immutable trees and blobs;
- retry count and rate-limit responses;
- inventory counts (discovered/retrieved/skipped) and issue/PR retrieval counts;
- export format and serialized size when a download is generated.

Conditional requests and HTTP 304 are not used: the current cache is an in-memory map keyed by an
immutable SHA, so there is no revalidation request to record.

Actual network transfer is not always observable. When `Content-Length` is hidden by CORS, the field
is `null`; the decoded-size field is not a substitute for transferred bytes. GitHub request counts
are **not** converted into electricity estimates. Mutable issue/PR responses are never cached merely
to improve cache statistics.

### Evidence processing

`findEvidence` records documents, document bytes (UTF-8), rules, questions, candidate passages,
duplicates removed, negation/normative/contradiction hints, source categories and processing
duration. These are lightweight counters plus `performance.now()` wall-clock time. Browser wall-clock
time is **not CPU time** and is labelled as such.

Evidence quality is separate from resource consumption. Retrieving fewer passages is not an
improvement if useful evidence is lost. The archived precision/recall baseline remains the quality
reference until a human-confirmed successor exists.

### WebMCP

Every existing read-only tool is wrapped once in `src/webmcp.js`. The wrapper records tool name,
optional question ID, duration, input/output byte sizes, returned evidence count, success, truncation
and repeated invocation against unchanged review state. It does not record raw inputs or outputs.

WebMCP telemetry is **not** provider telemetry. FASTER cannot observe the model, cached context,
reasoning tokens, output tokens, provider retries or inference energy from a browser tool call. Those
fields remain unavailable unless a provider/client usage record is imported. Response bytes are not
converted into a claimed token count.

### Prompt metadata

`buildAIPrompt` returns the prompt plus its structured data. `createPromptEvent` records prompt ID,
format version, execution/review binding, question IDs, evidence count, UTF-8 bytes, truncation and a
SHA-256 content hash. The prompt text is not stored in the resource ledger.

Generating or downloading a prompt is not evidence that inference occurred. Provider request
completion is represented by an imported `ai-usage` event, not by prompt metadata.

## AI usage import

`src/resource-evidence.js` normalizes:

- Anthropic-shaped usage (`input_tokens` + cache creation/read + output);
- OpenAI-shaped usage (`prompt_tokens`, cached details, `completion_tokens`, reasoning details);
- a generic canonical token object.

Normalization preserves cache creation and cache read separately. Reasoning is stored separately and
is never added to output again. Provider-specific raw numeric usage is retained in `provider_usage`
for audit, without prompt or response content.

Aggregation:

- request-level records are counted;
- a session summary for a session that also has request records is **not** counted;
- duplicate event IDs are skipped;
- conflicting events with the same ID are rejected;
- a missing token category makes the total for that category `null`, not zero;
- coverage reports how many records have each category.

## CLEER estimation

CLEER is **session-level**. The current CLEER dashboard data publishes per-session energy and carbon
means/standard deviations for six fixed workloads and 51 models. It does not publish per-token
intensities or the token counts behind a session. The CLEER schema explicitly treats a per-token
field as a defect.

Therefore:

- a CLEER session estimate is produced only for a session-scoped usage record with an explicit
  workload;
- request-level token records are reported as unsupported for CLEER;
- FASTER does not divide session energy by an assumed token count;
- lower/upper bounds are not invented;
- the published standard deviation is preserved and is not described as a confidence interval;
- no additional PUE is applied to CLEER facility energy;
- the dataset is imported locally and **not redistributed** because it is CC BY-NC 4.0.

See [`CLEER.md`](CLEER.md). A separate, explicitly labelled `token-intensity` dataset interface is
provided for methods that do publish per-token coefficients (for example a licensed EcoLogits export
or provider disclosure). The synthetic fixture in `data/resource/examples/` is not a real estimate.

A local factor dataset can be imported in the resource panel or by CLI. The dataset itself is not
uploaded, not committed and not stored in the review; the estimate records its metadata, method,
coverage and limitations. If no compatible dataset is imported, energy remains unavailable.

## Local measurement (CodeCarbon)

CodeCarbon import is optional and has no Python dependency at FASTER runtime. It converts source
units to Wh and gCO2e while preserving source values and units, records tracking mode/boundary and
treats an undetected GPU as `null`, not measured zero. See [`CODECARBON.md`](CODECARBON.md).

CodeCarbon cannot measure a deployed Cloudflare Worker. Local measurements are not evidence of
remote inference energy.

## Energy and carbon are separate

Energy is the primary recorded quantity. Operational emissions require a grid-intensity assumption:

```text
gCO2e = kWh × gCO2e/kWh
```

FASTER keeps local computing energy, remote accelerator inference energy, other data-centre energy,
facility overhead, CI, operational emissions, embodied emissions and training-related emissions
separate. It does not apply the reviewer's local grid mix to proprietary remote inference, and it
does not add CLEER and EcoLogits estimates for the same workload.

## Uncertainty and coverage

- Means and published standard deviations are preserved.
- No lower/upper bound is invented.
- A partial estimate is labelled partial and reports the number of counted requests/records covered.
- A partial estimate is not presented as the review total.
- Correlated uncertainty within one model's coefficient is handled by summing tokens first, then
  applying the coefficient dispersion; across models/categories the calculation assumes independence.
  This is a documented assumption, not a confidence interval.

## Functional units

| Functional unit | Resource metric |
| --- | --- |
| Repository discovered | Wh per discovery |
| Document processed | Wh per document |
| Question evaluated | Wh per question |
| Relevant evidence passage found | Wh per relevant passage |
| AI proposal generated | Wh per proposal |
| AI proposal validated | Wh per validated proposal |
| Human-verified review decision | Wh per verified decision |
| Completed review | Wh per completed review |

The primary research metric is **resources per human-verified review decision**. A justified
`needs-investigation` answer is a legitimate verified outcome. An AI proposal is never counted as a
verified decision merely because it passed schema validation.

Human review time is optional Start/Finish wall-clock session time. It is not a pure task-time
estimate, not effort, and not energy. The comparison builder keeps it `unavailable` when the review
does not contain a timing record.

Absolute resource consumption must accompany any normalized metric. Failed attempts, rejected
proposals and retries belong to the resources associated with completing a review.

## Privacy boundary

Resource metadata never includes:

- raw prompts or model responses;
- reviewer identity;
- credentials or API tokens;
- local usernames or filesystem paths;
- machine identifiers;
- repository document text;
- CodeCarbon project names or coordinates.

Hardware/OS fields from CodeCarbon are retained for measurement quality; exports are explicit and
sanitized through an allowlist. Imported telemetry is treated as untrusted data and never changes a
review decision.

The sanitized resource-evidence export includes repository and commit, FASTER version/revision,
review/execution IDs, review method, reporting period, verified outcomes, functional units,
methodology/dataset metadata, coverage, limitations and allowlisted events. It is designed to be
consumable by a portfolio tool such as Tune My Repos without exposing the review's prompts,
responses or reviewer identity.

## Monitoring overhead

The collector is bounded (default 400 events), has no polling, timers, persistent service or network
call, and records its own collector/snapshot overhead and event-buffer size. When the buffer is full,
summary counters remain complete and event-level evidence is marked partial.

Run the local overhead benchmark:

```zsh
npm run resource:overhead
```

It compares the deterministic evidence engine with and without telemetry on a synthetic corpus. The
result is wall-clock time, not CPU time or energy. On 2026-11-25 the development Mac reported a
median of roughly 1.4–1.7 ms on the synthetic corpus, with a telemetry difference of roughly
0.1–0.3 ms (about 10–17% of that very short run) and one telemetry event of about 0.8 KB. This is a
local observation, not a general overhead claim; rerun it on the target machine.

## Current limitations and blockers

- A controlled offline-fixture browser benchmark and a batched command benchmark exist (see
  [`BROWSER-BENCHMARK.md`](BROWSER-BENCHMARK.md)); they measure wall-clock workflow time, not energy.
- No controlled AI experiment has been run.
- CLEER cannot supply per-request energy; provider telemetry or a licensed token-intensity dataset is
  required for the prompt-vs-WebMCP comparison.
- The evaluation labels are AI-assisted and need independent human confirmation.
- Browser wall-clock timing is not CPU accounting.
- CodeCarbon short runs may be shorter than its sampling interval; batched measurement is required.
- CodeCarbon cannot attribute browser process descendants reliably in every environment.
- No Cloudflare/remote MCP infrastructure exists.
- No water-consumption estimate is produced.

## Reproduction

```zsh
npm run check
npm run evaluate
npm run resource:overhead
node scripts/import-cleer-factors.mjs --input /path/to/CLEER/data/v1/models.json --meta /path/to/CLEER/data/v1/meta.json
node scripts/estimate-resources.mjs --review review.json --usage resource-ai.json --dataset factors.json
```

The 0.3.0 baseline is archived in [`evaluations/archive/0.3.0/`](../evaluations/archive/0.3.0/).
