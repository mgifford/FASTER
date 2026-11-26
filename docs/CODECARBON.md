# Optional local measurement with CodeCarbon

CodeCarbon is an **optional development and benchmark tool**. FASTER does not depend on Python,
CodeCarbon or a running measurement service. The browser application and `npm run check` work without
it.

## Tested version and source

- CodeCarbon tested surface: **3.3.3** (current PyPI release when this was implemented).
- CSV/CLI shapes were checked against the upstream 3.3.3 source (`codecarbon/cli/main.py`,
  `codecarbon/cli/monitor.py`, `codecarbon/output_methods/emissions_data.py`).
- The importer is tested against a synthetic 3.3.3-format CSV and was validated on 2026-11-25
  against a real CodeCarbon 3.3.3 CSV from a short Apple M2 smoke run. The run confirmed the
  `process`/descendant boundary, GPU count 0, CPU/RAM estimation methods and the kWh/kgCO2e source
  units. It was a smoke test, not a benchmark; the noisy measurement is not committed.
- A real CodeCarbon run is optional and is not executed in CI.
- CodeCarbon output format can change between releases. Record the version from the CSV before
  comparing measurements.

## macOS with zsh: isolated setup

```zsh
python3 -m venv ~/.venvs/codecarbon
source ~/.venvs/codecarbon/bin/activate
python -m pip install --upgrade pip
python -m pip install codecarbon==3.3.3
codecarbon --version
codecarbon detect
```

`codecarbon detect` prints detected RAM, CPU count/model and GPU count/model without starting a
measurement. Keep the virtual environment outside the repository.

To leave it:

```zsh
deactivate
```

## What `--no-api` does

`codecarbon monitor --no-api -- <command>` disables CodeCarbon's external API reporting. It does not
require an experiment ID. It writes a local CSV only.

Do not add `--api` or an API token to repository commands. Do not commit `.codecarbon.config`,
`CODECARBON_API_KEY`, `emissions.csv` or other measurement output. `.tmp/` is gitignored.

CodeCarbon may consult local carbon-intensity data for the selected country/region. Review its
documentation and your configuration if that is a concern; FASTER's importer does not make a network
call.

## Basic runs

The FASTER test suite is very short (well under a second). A single run may be shorter than
CodeCarbon's normal sampling interval and is **not** a reliable benchmark.

```zsh
mkdir -p .tmp/codecarbon

codecarbon monitor --no-api \
  --output-dir .tmp/codecarbon \
  --output-file emissions-check.csv \
  -- npm run check
```

```zsh
codecarbon monitor --no-api \
  --output-dir .tmp/codecarbon \
  --output-file emissions-evaluate.csv \
  -- npm run evaluate
```

Useful options verified against 3.3.3:

| Option | Use |
| --- | --- |
| `--no-api` | Disable external reporting |
| `--output-dir` | Directory for the CSV; it must exist |
| `--output-file` | CSV filename |
| `--measure-power-secs` | Sampling interval in seconds (default 10) |
| `--tracking-mode process` | Track the launched process and its children |
| `--tracking-mode machine` | Track the whole host |
| `--offline --country-iso-code CAN` | Offline emissions tracker; requires a country code |
| `--force-mode-cpu-load` | Force CPU load-based estimation |
| `--force-mode-constant` | Estimate CPU as a constant fraction of TDP |

## Batched measurement

Calibrate the repetition count against the workload duration, sampling interval and overhead. The
count below is illustrative, not a required benchmark:

```zsh
codecarbon monitor --no-api \
  --measure-power-secs 1 \
  --output-dir .tmp/codecarbon \
  --output-file emissions-batched.csv \
  -- zsh -c '
    for i in {1..20}; do
      npm run evaluate > /dev/null || exit 1
    done
  '
```

Start with a small count and compare stability across repeated batches. Do not run large mandatory
benchmarks in CI.

## Browser and command benchmarks

The controlled offline browser workflow and command benchmark are described in
[`BROWSER-BENCHMARK.md`](BROWSER-BENCHMARK.md). To estimate local energy for the browser workflow:

```zsh
mkdir -p .tmp/codecarbon
codecarbon monitor --no-api \
  --measure-power-secs 1 \
  --output-dir .tmp/codecarbon \
  --output-file emissions-browser.csv \
  -- node scripts/browser-benchmark.mjs --runs 1 --warmup 0
```

Playwright launches the browser as a child of Node, so process tracking includes the browser and its
descendants. Report that boundary; it is not a whole-host measurement. A single run may be shorter
than the sampling interval, so repeat sequential runs and compare stability.

```zsh
codecarbon monitor --no-api \
  --output-dir .tmp/codecarbon \
  --output-file emissions-command.csv \
  -- node scripts/command-benchmark.mjs --workload evaluate --runs 20
```

Do not run concurrent trackers into the same output file. Use unique output filenames or wait for one
run to finish.

## Importing the CSV

```zsh
node scripts/import-codecarbon.mjs \
  --review .tmp/review.json \
  --input .tmp/codecarbon/emissions.csv \
  --output .tmp/resource-codecarbon.json
```

Or in the browser: open a review, use **Import CodeCarbon CSV** in the resource panel, and download
the sanitized resource evidence.

## Units and conversion

| CodeCarbon CSV field | Source unit | FASTER field |
| --- | --- | --- |
| `duration` | seconds | `duration_ms` |
| `energy_consumed` | kWh | `measurements.energy.total_wh` (×1000) |
| `cpu_energy`, `gpu_energy`, `ram_energy` | kWh | `*_wh` (×1000) |
| `emissions` | kgCO2e | `measurements.carbon.total_gco2e` (×1000) |
| `cpu_power`, `gpu_power`, `ram_power` | W | `measurements.energy.*_power_w` (preserved) |
| `emissions_rate` | Provider/version-dependent | Not used for aggregation |

Source values and units are retained in `source_units` so a historical record can be recalculated.

## Boundaries and double counting

`--tracking-mode process` tracks the command process and its children; FASTER records the boundary as
`process-and-descendants`. `--tracking-mode machine` records `whole-host`.

Do not add measurements with different boundaries. Do not add overlapping runs. The importer rejects
both cases. One CodeCarbon run cannot measure the same process twice.

## Apple Silicon limitations

The earlier Apple M2 experiment showed:

- CPU tracking used a load-based fallback;
- RAM tracking used an estimation model;
- GPU tracking was unavailable.

FASTER therefore:

- records the CodeCarbon version, OS, CPU model, CPU count, GPU model/count and tracking mode;
- maps an undetected GPU (`gpu_count` 0 or no model) to `gpu_wh: null` and quality `partial`;
- never reports an undetected Apple GPU as measured zero;
- documents that CPU/RAM values are model-based estimates, not direct whole-system electricity
  measurements.

Optional hardware telemetry such as `powermetrics` is not required and is not invoked by FASTER. Do not
add privileged commands to routine benchmarks.

## What CodeCarbon cannot measure here

- Remote proprietary AI inference.
- A deployed Cloudflare Worker.
- The complete browser workload if the measured process does not include the browser and its
  descendants.
- Facility overhead, embodied emissions or training emissions as separate quantities.

Local measurements are local measurements. They are not a remote inference total, and they are not
proof that one review mode is more sustainable.

## Privacy

FASTER's CodeCarbon importer deliberately omits:

- `project_name` (may contain a local path or personal label);
- longitude and latitude;
- local usernames and paths;
- any prompt or review content.

Hardware/OS fields are retained for measurement quality and are visible in the explicit resource
export. Review that export before sharing it.

## Current status

The import foundation and controlled browser/command benchmarks are implemented and tested. A
committed CodeCarbon energy measurement and a comparative CodeCarbon study are **not** implemented
in this phase. See
[`RESOURCE-EVALUATION.md`](RESOURCE-EVALUATION.md) for the experiment design and current gaps.
