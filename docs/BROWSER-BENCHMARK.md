# Controlled browser review benchmark

This benchmark measures the **browser review workflow** rather than only a Node test. It uses
recorded GitHub API-shaped fixtures by default, so repeated runs do not retrieve a live repository.

It is a wall-clock benchmark. It is **not** CPU time, energy, remote inference or a comparative
sustainability result.

## What it measures

1. Open FASTER in a fresh browser context.
2. Select the general review pack.
3. Discover a pinned synthetic repository revision through intercepted GitHub API routes.
4. Load the controlled document inventory.
5. Analyze the four selected documents.
6. Generate candidate evidence for 20 questions.
7. Download the bounded AI evidence prompt.
8. Import a recorded AI proposal fixture.
9. Export the review JSON.
10. Read the review's resource telemetry.

Cold browser startup and the first page load are reported separately from warm runs. Warm runs reuse
the browser binary but use a new context and page.

## Fixture

[`benchmarks/fixtures/github/fixture.json`](../benchmarks/fixtures/github/fixture.json) is synthetic:

| Item | Value |
| --- | --- |
| Repository | `https://github.com/faster-benchmark/fixture` |
| Commit | `1111111111111111111111111111111111111111` |
| Tree | `2222222222222222222222222222222222222222` |
| Files | 6 (4 documents, 2 code files) |
| Discussions | 2 issues, 2 pull requests |
| Bytes | 1,755 UTF-8 bytes |
| Content | Accessibility, security, privacy, i18n, architecture, sustainability and negation cues |

The fixture is not a real repository and no live GitHub request is made in fixture mode.

## Run it

Playwright is optional. It is not a FASTER dependency:

```zsh
npm install --no-save --no-package-lock playwright-core
npm run benchmark:browser -- --runs 3 --warmup 1 --output evaluations/resources/browser-benchmark.json
```

The script prefers the installed Chrome through Playwright's `chrome` channel and falls back to a
bundled Chromium if available. If Playwright is absent, the script exits with setup instructions; the
normal test suite does not require it.

Useful options:

| Option | Purpose |
| --- | --- |
| `--runs 3` | Recorded warm runs (max 20) |
| `--warmup 1` | Warm-up runs (max 5) |
| `--headed` | Show the browser |
| `--live --repo <url>` | Separate optional live-network experiment |
| `--output <file>` | Write the JSON report |
| `--json` | Print the JSON report |

Offline fixture mode is the reproducible default. Live mode is a different experiment: the repository
is mutable, network conditions vary and results are not directly comparable to fixture runs.

## Recorded result (2026-11-25)

Environment: Node v22.20.0, macOS arm64, Chrome 157.0.8103.79, headless, 1280×900.

| Step | Median | Range |
| --- | ---: | ---: |
| Cold browser launch | 1409.4 ms | single; observed 0.37–1.41 s across runs |
| Cold page load | 241.3 ms | single |
| Warm page load | 48.0 ms | 44.8–81.8 ms |
| Discovery | 135.7 ms | 131.1–140.3 ms |
| Analysis | 146.2 ms | 83.0–168.8 ms |
| AI prompt download | 33.9 ms | 31.0–47.1 ms |
| Proposal import | 39.0 ms | 34.3–50.0 ms |
| Review JSON export | 30.7 ms | 29.3–32.8 ms |

Workload output: 20 questions, 44 rendered evidence candidates, 50 discovered candidates, 9 GitHub
API requests, 5 immutable-cache misses, 4 documents retrieved, 2 issues and 2 pull requests. The
prompt was 37,810 bytes; the review JSON was 84,864 bytes. Console errors: 0.

Cold launch is the noisiest number (about 0.37–1.41 s in repeated local runs, depending on machine
load). Do not compare cold launch across machines without repeating it.

These numbers are machine- and browser-specific observations, not an environmental measurement.
The run did not make a model call; the imported proposal is a recorded unapproved fixture.

## CodeCarbon wrapping

To obtain an optional local energy estimate, wrap the whole benchmark process:

```zsh
mkdir -p .tmp/codecarbon
codecarbon monitor --no-api \
  --measure-power-secs 1 \
  --output-dir .tmp/codecarbon \
  --output-file emissions-browser.csv \
  -- node scripts/browser-benchmark.mjs --runs 1 --warmup 0
```

Playwright launches the browser as a child of Node. With CodeCarbon's process tracking, the measured
boundary is the Node process and its descendants, including the browser. Document that boundary; do
not describe it as a whole-host measurement. Repeat sequential runs if a single run is shorter than the
sampling interval; do not run concurrent trackers into the same output file.

The resulting CSV can be imported with [`scripts/import-codecarbon.mjs`](../scripts/import-codecarbon.mjs).
Do not present it as remote inference energy.

## Deterministic command benchmark

```zsh
npm run benchmark:commands -- --workload evaluate --runs 10 --output evaluations/resources/command-benchmark.json
```

Recorded on 2026-11-25: `npm run evaluate`, 10 runs plus 2 warm-ups, median **132.0 ms**, range
**121.8–160.7 ms**, total 1,331.7 ms. Short runs are sensitive to process startup and scheduling.

For an optional local energy estimate:

```zsh
codecarbon monitor --no-api -- node scripts/command-benchmark.mjs --workload evaluate --runs 20
```

## Privacy

- The fixture is synthetic.
- The benchmark does not save prompt text, review content, reviewer identity or local paths in its
  report; it records sizes, counts, IDs and timings.
- Downloaded prompt/review files are removed after reading.
- Live mode contacts GitHub from the browser; fixture mode does not.

## Limitations

- Fixture mode measures a controlled synthetic snapshot, not a real repository sample.
- Headless Chrome and one machine only.
- Wall-clock time includes scheduling noise; ranges are reported alongside medians.
- No human decisions are made; an accepted proposal is not counted as a verified decision.
- No screen reader, axe or assistive-technology test is included.
- CodeCarbon's hardware models and Apple Silicon GPU limitations still apply; see
  [`CODECARBON.md`](CODECARBON.md).
- The benchmark does not measure remote AI inference and makes no model call.
