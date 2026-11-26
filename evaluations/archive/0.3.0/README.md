# Archived FASTER 0.3.0 evaluation baseline

This directory preserves the quality baseline recorded before resource accounting was introduced.
It is historical evidence and must not be silently replaced by later experiments.

| Field | Value |
| --- | --- |
| FASTER revision | `b51b477f2682b0fd889614ea9bf39bed185fc963` (v0.3.0) |
| Recorded | 2026-11-25 |
| Runtime | Node v22.20.0, macOS (Apple Silicon) |
| Commands | `npm run check`, `npm run evaluate` |
| Target | `django/django` at `c67d872765e05ebd009fadf7de8d834b01bae9e4` |
| Pack | `general` 0.2.0 (experimental) |
| Tests | 43/43 passing |
| Precision | 70.0% (14 relevant found, 6 false positives) |
| Recall | 73.7% (14 of 19 relevant labels found) |
| AI proposals | 0 |

`baseline.json` contains the machine-readable record and fixture checksums. `evaluate.txt` is the
unmodified output of the reproduction command.

## Reproduction

```zsh
git checkout b51b477f2682b0fd889614ea9bf39bed185fc963
npm run check
npm run evaluate
```

## What this baseline does not measure

FASTER 0.3.0 had no resource telemetry. GitHub request counts, browser processing time, WebMCP
invocations, AI token categories, remote inference energy and local CodeCarbon measurements are all
recorded as `unavailable` in this archive. Do not infer them from wall-clock time, request counts or
prompt bytes.

The labels remain AI-assisted and need independent human confirmation before strong comparative
claims are published.
