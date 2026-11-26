# FASTER handoff — v0.6.0 (2026-11-25)

This is the current handoff for the resource-accounting work. The older
[`HANDOFF_PROMPT.md`](HANDOFF_PROMPT.md) is the original implementation prompt; it is retained for
history and is not the current status.

## Snapshot

| Field | Value |
| --- | --- |
| Product | FASTER — Framework for Accessible, Secure, Traceable, Evidence-based Review |
| Version | 0.6.0 |
| Base revision | `b51b477f2682b0fd889614ea9bf39bed185fc963` (v0.3.0) |
| App revision | `v0.6.0` |
| Release state | v0.6.0 release candidate; app revision is the release tag |
| Runtime for verification | Node v22.20.0, macOS arm64, Chrome 157.0.8103.79 |
| Tests | `npm run check` — **116/116 pass** |
| Preserved quality baseline | 70.0% precision / 73.7% recall, 25 AI-assisted labels, 0 AI proposals |

`data/app-meta.json` records the release tag `v0.6.0`. After committing, tag the same commit and
publish only if the verification run is reproducible.

## What was added

### Resource accounting (Phases 0–2)

- Deterministic `reviewId`, per-execution `reviewExecutionId`, review revision and event IDs.
- Metadata-only telemetry for GitHub requests, cache use, inventory/retrieval, evidence processing,
  WebMCP calls, prompts and exports.
- Provider-neutral AI usage import for Anthropic-shaped, OpenAI-shaped and canonical records.
- Request/session reconciliation so summaries and requests are never added together.
- Missing token, cache and GPU categories remain `null`, never zero.
- Validated CLEER dataset import and a session-level estimator. Request-level CLEER energy is
  explicitly unsupported because CLEER publishes per-session figures only; no per-token coefficients
  are invented.
- A separate synthetic token-intensity interface for methods that publish coefficients.
- Optional CodeCarbon 3.x CSV import with kWh→Wh and kgCO2e→gCO2e conversion, boundary/overlap checks
  and undetected-GPU handling.
- Sanitized resource-evidence export and an accessible resource panel.

### Benchmarks (Phase 3)

- Offline-fixture browser workflow benchmark with cold browser launch and warm-run separation.
- Batched command benchmark.
- Recorded wall-clock observations in `evaluations/resources/`; these are not energy or CPU time.
- Real CodeCarbon 3.3.3 smoke validation on Apple M2; the noisy measurement is not committed.
- Synthetic GitHub fixture and dependency-free static benchmark server.

### Evaluation and comparison (Phase 4)

- Optional Start/Finish human review session timing.
- Verified-decision completeness, human review time, contradiction candidates, proposal
  acceptance/difference/pending counts, invalid citations and AI-assisted vs human-confirmed status.
- Five-mode comparison builder with explicit `unavailable` states.
- Generated comparison with one partial deterministic fixture record; quality, energy and four modes
  remain unavailable.
- Preserved 0.3.0 Django baseline as a separate reference target.

## Verification evidence

```zsh
npm run check
npm run evaluate
npm run resource:overhead
npm run evaluate:resources:example
npm run mode:benchmark -- --output evaluations/resources/modes/deterministic-fixture.json
npm run build:comparison
```

- `npm run check`: 116/116.
- `npm run evaluate`: 70.0% precision / 73.7% recall, unchanged.
- Browser benchmark: 20 questions, 44 rendered evidence candidates, 9 GitHub requests, 5 cache
  misses, 0 console errors; cold launch and warm step times are recorded in
  `evaluations/resources/browser-benchmark.json`.
- Command benchmark: `npm run evaluate`, 10 runs, median 132.0 ms.
- CodeCarbon smoke: real 3.3.3 CSV parsed with `process-and-descendants`, GPU energy `null`, correct
  source units.
- Timing UI smoke: Start/Finish recorded 1.1 s wall-clock with correct live status.

## What is not established

- No human-confirmed quality labels.
- No real AI-provider usage records.
- No prompt-vs-WebMCP comparison.
- No committed CodeCarbon measurement of the controlled browser workload.
- No remote MCP or Cloudflare service.
- No environmental saving, quality advantage or conformance claim.
- No manual screen-reader/AT validation of the new panel.

## Where things live

| Area | File |
| --- | --- |
| Methodology and boundaries | `docs/RESOURCE-METHODOLOGY.md` |
| CLEER limitation and import | `docs/CLEER.md` |
| CodeCarbon macOS/zsh procedure | `docs/CODECARBON.md` |
| Browser and command benchmarks | `docs/BROWSER-BENCHMARK.md` |
| Evaluation and comparison design | `docs/RESOURCE-EVALUATION.md` |
| Five-mode comparison | `evaluations/resources/comparison.md` |
| Partial deterministic mode | `evaluations/resources/modes/deterministic-fixture.json` |
| Preserved baseline | `evaluations/archive/0.3.0/` |
| Open work | `docs/OPEN_ITEMS.md` |

## Release checklist

1. Review the complete diff; run `npm run check`.
2. Commit the v0.6.0 working tree.
3. Tag the verified commit `v0.6.0`.
4. Publish only after CI and a documented verification run.
5. Optionally publish a short release note linking the comparison and known limits.
6. Do not describe the benchmark or resource imports as measured energy savings.

## Rollback

The current work is a set of uncommitted changes until the release commit exists. If the release
commit has been made and must be reverted, revert that commit rather than deleting individual files;
the preserved baseline and benchmark evidence live across the same change set. Do not use an
unreviewed `git clean -fd`.
