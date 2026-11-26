# Resource evaluation outputs

This directory holds resource-aware evaluation artefacts. It currently contains the preserved
quality baseline, an explicit empty comparison template and no claimed energy result.

| File | Purpose |
| --- | --- |
| `baseline.json` | The archived 0.3.0 quality baseline with resource fields marked unavailable. |
| `comparison.json` | Generated five-mode comparison; unmeasured values are `null`. |
| `comparison.md` | Accessible Markdown view, using `unavailable` rather than invented values. |
| `modes/deterministic-fixture.json` | Partial deterministic mode record derived from the browser benchmark. |
| `browser-benchmark.json` | Controlled offline-fixture browser workflow benchmark (2026-11-25; machine-specific). |
| `command-benchmark.json` | Batch wall-clock benchmark of `npm run evaluate` (2026-11-25). |

The benchmark files are wall-clock observations from one macOS arm64 machine and Chrome 157. They
are not energy, CPU-time or remote-inference measurements. Rerun the scripts on the target machine
rather than treating these values as portable.

## Status

No complete controlled comparison between manual, deterministic, prompt-based, WebMCP-assisted and
local-AI review has been run. The generated comparison contains only a partial deterministic fixture
record (workflow counters and timings). Quality labels, energy and the other four modes remain
`unavailable`; empty cells are not zero.

Regenerate:

```zsh
node scripts/mode-from-benchmark.mjs --output evaluations/resources/modes/deterministic-fixture.json
node scripts/build-comparison.mjs
```

The browser and command benchmarks are **wall-clock process/workflow observations**, not energy
measurements. See [`docs/BROWSER-BENCHMARK.md`](../../docs/BROWSER-BENCHMARK.md).

## How to add a real result

1. Preserve this baseline; create a new versioned file rather than overwriting it.
2. Bind every imported AI usage and CodeCarbon record to its `review_execution_id`.
3. Record the repository revision, pack version, question IDs, model version and reasoning settings.
4. Include failed attempts, rejected proposals and retries.
5. Report absolute and per-verified-decision values, with measurement coverage and limitations.
6. Do not publish strong comparative claims until labels have independent human confirmation.

See [`docs/RESOURCE-EVALUATION.md`](../../docs/RESOURCE-EVALUATION.md).
