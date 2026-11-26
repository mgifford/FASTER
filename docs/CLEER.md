# CLEER import and estimation

FASTER uses [CLEER](https://github.com/sustainableaigroup/CLEER) as an **imported, versioned energy
dataset**, not as a bundled dependency and not as a claim of compatibility or endorsement.

## What CLEER publishes

Inspected at the CLEER repository on 2026-11-25:

| Field | Observed |
| --- | --- |
| Data schema | `1.1.0` |
| Data release | `2026-09-29` |
| Payload generated | `2026-10-30` |
| Models | 51 (35 closed, 16 open) |
| Workloads | `chat.light`, `chat.typical`, `chat.heavy`, `agentic.light`, `agentic.typical`, `agentic.heavy` |
| Unit | One session |
| Energy boundary | Total facility energy for the session, including accelerator, host, idle and cooling components |
| Uncertainty | Mean and published standard deviation; `sd` is `null` for open/TPU models |
| Checksum | `6235ead80bab89a5472874f1679839e5a833ae06719c440ad5aea1ff58a33f70` (matches `data/v1/meta.json`) |
| Methodology | `CLEER-Text-0926` |
| Data license | CC BY-NC 4.0; commercial use needs separate permission |
| Software license | Apache-2.0 |
| Methodology license | CC BY 4.0 |

The CLEER data schema explicitly says **per-token energy intensities are not published** and that any
field resembling a per-token intensity is a defect. The token counts behind each workload are also
not published.

## What FASTER implements

`src/cleer-estimator.js`:

- validates the imported CLEER schema shape, model names, workload results, energy/carbon means and
  standard deviations, and component sums;
- computes and compares a SHA-256 checksum when raw text and an expected checksum are supplied;
- preserves dataset metadata: schema version, data-updated date, methodology, scenario, license and
  checksum;
- matches models as `exact`, `documented_alias`, `explicit_proxy`, `ambiguous`, `unsupported` or
  `unknown`;
- estimates a **session** only when the usage record is session-scoped and names a CLEER workload;
- refuses request-level token usage with an explicit unsupported result instead of inventing a
  conversion;
- preserves the published mean and standard deviation, leaves lower/upper bounds `null`, and does
  not describe the standard deviation as a confidence interval;
- never applies additional PUE to CLEER facility energy;
- never adds a CLEER estimate to an EcoLogits or token-intensity estimate for the same workload.

## Why request-level CLEER estimation is blocked

The research question compares prompt-based and WebMCP-assisted review. Those workflows produce
individual AI requests with token counts. CLEER reports one energy figure per fixed session
workload. There is no licensed, published mapping from one request's token categories to a CLEER
session figure.

FASTER therefore reports:

- request-level CLEER energy: **unsupported**;
- session-level CLEER energy: **estimated** only when the imported record is explicitly a session and
  names a workload;
- request-level energy from a separate `token-intensity` dataset: **estimated** only when that
  dataset supplies model-specific coefficients, units, source, version, license and boundary.

This is a methodological blocker, not a bug to work around by dividing a session total by guessed
tokens.

## Using a real CLEER dataset locally

CLEER data is CC BY-NC 4.0 and is **not** redistributed in this repository. Download it yourself:

```zsh
mkdir -p .tmp/cleer
curl -L -o .tmp/cleer/models.json \
  https://raw.githubusercontent.com/sustainableaigroup/CLEER/main/data/v1/models.json
curl -L -o .tmp/cleer/meta.json \
  https://raw.githubusercontent.com/sustainableaigroup/CLEER/main/data/v1/meta.json
```

Validate it without uploading or copying it into the repository:

```zsh
npm run import:cleer -- \
  --input .tmp/cleer/models.json \
  --meta .tmp/cleer/meta.json \
  --match "Claude Fable 5"
```

The command prints the schema, release date, methodology, model count, checksum, license and match
state. It does **not** create an estimate from request-level data.

The `.tmp/` directory is gitignored. Do not commit the dataset, a copied excerpt or derived
coefficients.

## Estimating a session

`estimateCleerSession` is a library function. A session-scoped record must include a workload, for
example `chat.light`. The result contains:

```json
{
  "status": "estimated",
  "method": "cleer-session-v1",
  "boundary": "cleer-dashboard-session-facility",
  "energy_wh": {
    "mean": 0.0,
    "standard_deviation": 0.0,
    "lower": null,
    "upper": null,
    "basis": "estimated",
    "components": {}
  },
  "tokens": {
    "basis": "unavailable",
    "note": "CLEER does not publish the token counts behind a workload or per-token intensities."
  }
}
```

The numbers above are placeholders; the function returns the dataset's published values. FASTER does
not add a fabricated example to this document.

## Synthetic fixture

[`data/resource/examples/synthetic-cleer-models.json`](../data/resource/examples/synthetic-cleer-models.json)
is shaped like a CLEER dataset but contains **fabricated** model names and values. It exists only to
test validation, model matching, component sums and uncertainty handling. It is not CLEER data and
must never be used as an environmental estimate.

## Token-intensity datasets

Some methodologies publish per-token energy intensities. FASTER accepts a separate
`token-intensity` JSON shape:

```json
{
  "schemaVersion": "1.0.0",
  "kind": "token-intensity",
  "methodology": {
    "name": "…",
    "version": "…",
    "source_url": "…",
    "license": "…",
    "boundary": "…"
  },
  "units": "Wh per token",
  "models": [{
    "id": "…",
    "aliases": [],
    "factors": {
      "uncached_input_wh_per_token": 0,
      "cache_read_wh_per_token": 0,
      "cache_creation_wh_per_token": null,
      "output_wh_per_token": 0
    },
    "uncertainty_sd": {}
  }]
}
```

The synthetic fixture in `data/resource/examples/synthetic-token-intensity.json` demonstrates the
shape. FASTER does not ship real coefficients. If a cache-creation factor is unavailable, that
portion is marked unestimated; it is never reclassified as a cache read.

Estimate imported usage against a local dataset:

```zsh
node scripts/estimate-resources.mjs \
  --review review.json \
  --usage resource-ai.json \
  --dataset data/resource/examples/synthetic-token-intensity.json
```

The synthetic dataset produces a labelled synthetic estimate for interface testing. It is not a
real environmental result.

## Citation

When reusing permitted CLEER data, cite:

> Sustainable AI Group, CLEER Dataset, version [VERSION]
> https://github.com/sustainableaigroup/CLEER

See the [CLEER technical report](https://reports.sustainableaigroup.com/CLEER-Tech-Report/) and
[data license](https://github.com/sustainableaigroup/CLEER/blob/main/data/LICENSE).
