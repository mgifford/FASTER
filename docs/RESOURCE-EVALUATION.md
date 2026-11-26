# Resource-aware evaluation

This document records what can be evaluated now, what remains unknown, and how to extend the
existing evidence harness without silently replacing the historical baseline.

## Preserved 0.3.0 baseline

The quality baseline was archived **before** resource instrumentation changed the harness:

| Metric | Recorded 0.3.0 result |
| --- | ---: |
| Automated tests | 43 |
| Passing tests | 43 |
| Labelled passages | 25 |
| Relevant passages | 19 |
| Candidate passages | 20 |
| Relevant passages found | 14 |
| Relevant passages missed | 5 |
| False positives | 6 |
| Precision | 70.0% |
| Recall | 73.7% |
| AI proposals | 0 |

Target: `django/django` at `c67d872765e05ebd009fadf7de8d834b01bae9e4`, `general` pack 0.2.0.
FASTER revision: `b51b477f2682b0fd889614ea9bf39bed185fc963`.

Files:

- [`evaluations/archive/0.3.0/baseline.json`](../evaluations/archive/0.3.0/baseline.json)
- [`evaluations/archive/0.3.0/evaluate.txt`](../evaluations/archive/0.3.0/evaluate.txt)
- [`evaluations/archive/0.3.0/check.txt`](../evaluations/archive/0.3.0/check.txt)
- [`evaluations/resources/baseline.json`](../evaluations/resources/baseline.json)

The labels are AI-assisted and require independent human confirmation. The fixture predates later
evidence-discovery improvements. It does not establish general review accuracy or conformance
coverage.

## Current quality evaluation

The existing deterministic harness is unchanged:

```zsh
npm run evaluate
```

It compares saved review evidence with labelled passages and reports precision, recall, missed
relevant passages, false positives and AI-proposal validity. It makes no model or network call.

## Resource evidence available now

| Resource signal | Source | Status |
| --- | --- | --- |
| GitHub API requests, status, retries, cache hits | `src/github.js` + telemetry | Measured counters |
| Documents, bytes, candidates, duplicate removals, processing duration | `findEvidence` | Measured counters and wall-clock time |
| WebMCP invocations, repeated reads, result sizes, failures | `src/webmcp.js` | Measured counters; not provider telemetry |
| Prompt size/hash/truncation | `createPromptEvent` | Measured metadata; not inference evidence |
| Provider token categories | imported AI usage | Provider/client reported; coverage varies |
| CLEER session energy | imported CLEER dataset | Estimated for session-scoped records only |
| Token-intensity energy | imported factor dataset | Estimated; synthetic fixture only in-repo |
| Local CodeCarbon energy/emissions | imported CSV | Optional estimate; hardware coverage varies |
| Browser workflow wall-clock | `scripts/browser-benchmark.mjs` | Measured on synthetic fixtures; not energy |
| Deterministic command wall-clock | `scripts/command-benchmark.mjs` | Measured; not energy |

No real AI provider usage, CLEER request-level energy or CodeCarbon measurement is committed as a
result. The baseline therefore records those fields as `unavailable`.

## Phase 3 controlled benchmark status

The offline-fixture browser benchmark and the batched command benchmark are implemented. On
2026-11-25 the recorded browser run produced 20 questions, 44 rendered evidence candidates,
9 GitHub requests, 5 cache misses and no console errors; warm step medians ranged from about 31 ms
(export) to 146 ms (analysis), with cold browser launch reported separately and varying from
0.37–1.41 s. The command benchmark recorded a 132.0 ms median for `npm run evaluate`. These are
wall-clock observations, not energy or CPU time. See [`BROWSER-BENCHMARK.md`](BROWSER-BENCHMARK.md) and
[`evaluations/resources/`](../evaluations/resources/).

A CodeCarbon measurement of the browser workflow remains optional and has not been committed as a
result. The browser process/descendant boundary must be documented if it is measured.

## Phase 4 comparison status

The five-mode comparison builder and the resource-aware evaluation metrics are implemented. A
generated comparison now exists at [`evaluations/resources/comparison.json`](../evaluations/resources/comparison.json)
and [`comparison.md`](../evaluations/resources/comparison.md). It contains one partial mode record:
the deterministic FASTER workflow on the synthetic browser fixture. Its wall-clock steps, GitHub
request count and candidate count are populated; quality precision/recall are `unavailable` because
the fixture has no labels, human-verified decisions are 0 (a measured zero from the synthetic run),
and all energy values are `unavailable`.

The other four modes have no record and are displayed as `unavailable`, not zero. The preserved
0.3.0 Django baseline is shown as a separate reference target; its AI-assisted labels are not merged
into the comparison columns.

Optional human review timing is recorded by Start/Finish buttons as wall-clock session time. It is
validated and exported, but it is not a pure task-time estimate and no human review time exists for
the synthetic fixture run.

Rebuild the current comparison:

```zsh
node scripts/mode-from-benchmark.mjs --output evaluations/resources/modes/deterministic-fixture.json
node scripts/build-comparison.mjs
```

Build a mode record from the committed pilot review and its labels:

```zsh
npm run evaluate:resources:example
```

Or from your own files:

```zsh
node scripts/evaluate-resources.mjs --review path/to/review.json \
  --labels path/to/labels.json --mode deterministic-faster \
  --output .tmp/my-mode.json
```

## Functional units and current coverage

The primary research metric is resources per **human-verified review decision**. The current archive
cannot calculate it because no energy measurement exists and the baseline has no verified decisions.

Other candidate units:

- Wh per repository discovery;
- Wh per document processed;
- Wh per question evaluated;
- Wh per relevant passage found;
- Wh per AI proposal generated/validated;
- Wh per completed review.

A justified `needs-investigation` decision counts as a verified outcome. An AI proposal is not a
verified decision. Failed attempts and rejected proposals remain in the resource total.

## Five review modes

The experiment design distinguishes:

| Mode | Description | Current evidence |
| --- | --- | --- |
| A. Manual | Reviewer reads source documents without FASTER | No controlled record |
| B. Deterministic FASTER | Existing evidence discovery, no AI | Partial fixture record: workflow resources measured; quality/energy unavailable |
| C. Prompt-based AI | Bounded prompt exported and proposals imported | Prompt metadata and import path exist; no provider/energy record |
| D. WebMCP-assisted | Browser agent uses read-only tools | Tool telemetry exists; no provider/energy record |
| E. Local AI | Optional local model inference | Not implemented |

No mode is claimed to be more sustainable. A controlled comparison needs the same repository
revision, pack, questions, source scope, evidence availability, completion criteria, human
verification criteria and time limits. Prompt and WebMCP modes should use the same model version and
reasoning settings where possible, with cache conditions recorded.

## What a valid comparison would need

1. Independently human-confirm the evaluation labels.
2. Fix a repository revision, pack version and question set.
3. Run each mode with the same evidence scope.
4. Import actual provider usage records (with cache categories), not estimates from response bytes.
5. Measure local computing separately with CodeCarbon; do not add it to remote inference.
6. Count verified decisions, rejected proposals and human corrections.
7. Report absolute consumption alongside any per-decision value.
8. Label partial energy coverage explicitly and never call it the review total.
9. Repeat enough runs to characterize variance; short single runs are not evidence.
10. Publish the raw normalized records and the analysis method, without raw prompts or reviewer
    identity.

## Generated comparison

The machine-readable comparison is [`evaluations/resources/comparison.json`](../evaluations/resources/comparison.json).
Only the synthetic deterministic fixture has a partial record (workflow counters/timings); quality,
energy and the other four modes are `null`/`unavailable`. The Markdown table in
[`comparison.md`](../evaluations/resources/comparison.md) uses the same states and does not fabricate
values. The preserved Django baseline appears only as a separate reference target.

## Current limitations

- CLEER cannot estimate request-level energy; the central prompt-vs-WebMCP comparison is blocked on
  provider telemetry or a licensed token-intensity dataset.
- Imported tokens are provider/client reported and may omit cache or reasoning categories.
- WebMCP response bytes are not tokens and are never converted into a token count.
- CodeCarbon short runs are unreliable; batched measurement and variance reporting are required.
- Browser process attribution is environment-dependent.
- No remote MCP/Cloudflare service exists, so no infrastructure measurement is possible.
- No water or embodied emissions are estimated.

## Next phase

Phase 4/5 work:

- [x] a controlled browser benchmark with recorded GitHub fixtures;
- [x] batched command wall-clock benchmark (CodeCarbon wrapper documented, not mandatory);
- [x] resource-aware evaluation metrics and human review session timing;
- [x] a generated five-mode comparison with explicit unavailable states;
- [ ] a committed CodeCarbon measurement of the browser workload;
- [ ] a provider-neutral usage import from an actual AI client;
- [ ] a human-confirmed label pass and a quality-bearing deterministic mode record;
- [ ] controlled prompt-vs-WebMCP experiments.

Until then, this repository documents the framework, a partial deterministic workflow record and
the baseline, not an environmental result or a comparative quality claim.
