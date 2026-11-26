# Resource evidence data

This directory contains schemas, a factor manifest and clearly labelled **synthetic** examples. It
does not contain CLEER coefficients, EcoLogits data, CodeCarbon measurements or any real model
energy estimate.

| Path | Purpose |
| --- | --- |
| `schema.json` | Documented shape of a normalized FASTER resource event (v1.0.0). |
| `factor-manifest.json` | Which factor datasets exist, what they license, and whether they are bundled. |
| `examples/synthetic-token-intensity.json` | Fabricated per-token coefficients for tests only. |
| `examples/synthetic-ai-usage.json` | Provider-shaped usage records; no inference occurred. |
| `examples/synthetic-codecarbon-emissions.csv` | CodeCarbon 3.x-shaped CSV for importer tests. |

## Rules

- Missing values are `null`; zero is a real zero. Do not fill missing measurements with zero.
- Do not redistribute CC BY-NC 4.0 CLEER data in this repository. Import a user-supplied copy locally.
- Do not derive per-token coefficients by dividing a CLEER session total by token counts. CLEER does
  not publish those token counts or per-token intensities.
- Do not add CLEER and another provider estimate for the same inference workload.
- Synthetic examples must never be presented as an environmental estimate for a real model.
